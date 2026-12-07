(() => {
  const TModel = self.WhereTrackerModel;
  const TParser = self.WhereTrackerParser;
  const KEYS = TModel.STORAGE_KEYS;
  const TICK_ALARM = "wbb-tracker-tick";
  const MAX_ITEMS = 800;
  const MAX_LOGS = 300;
  const MAX_SPLIT_DEPTH = 3;

  let trackerBusy = false;
  let stopRequested = false;
  let activeAbort = null;
  let currentProgress = { running: false };
  let trackerLock = Promise.resolve();

  function withTrackerLock(fn) {
    const next = trackerLock.then(fn, fn);
    trackerLock = next.catch(() => {});
    return next;
  }

  async function publishProgress(patch) {
    currentProgress = patch.running === false ? { running: false } : Object.assign({}, currentProgress, patch, { running: true });
    try {
      if (chrome.storage && chrome.storage.session) {
        await chrome.storage.session.set({ [KEYS.PROGRESS]: currentProgress });
      }
    } catch (e) {}
    notify({ action: "wbbTrackerProgress", progress: currentProgress });
  }

  async function syncBadge(count) {
    if (!chrome.action) return;
    const n = Math.max(0, Math.floor(Number(count) || 0));
    const text = n <= 0 ? "" : n > 99 ? "99+" : String(n);
    try {
      await chrome.action.setBadgeBackgroundColor({ color: "#e11d48" });
      if (typeof chrome.action.setBadgeTextColor === "function") {
        await chrome.action.setBadgeTextColor({ color: "#ffffff" });
      }
      await chrome.action.setBadgeText({ text });
    } catch (e) {}
  }

  async function clearTrackerBadge() {
    return withTrackerLock(async () => {
      const stored = await chrome.storage.local.get([KEYS.META]);
      const meta = Object.assign({ lastCheckedAt: null, badgeCount: 0 }, stored[KEYS.META] || {});
      if (meta.badgeCount !== 0) {
        meta.badgeCount = 0;
        await chrome.storage.local.set({ [KEYS.META]: meta });
      }
      await syncBadge(0);
      return { success: true };
    });
  }

  async function isTrackerTabActive() {
    try {
      const trackerUrl = chrome.runtime.getURL("tracker/tracker.html");
      const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      return tabs.some(t => t && typeof t.url === "string" && t.url.startsWith(trackerUrl));
    } catch (e) {
      return false;
    }
  }

  async function appendLog(entry) {
    const stored = await chrome.storage.local.get([KEYS.LOGS]);
    const logs = Array.isArray(stored[KEYS.LOGS]) ? stored[KEYS.LOGS] : [];
    const record = Object.assign(
      {
        id: TModel.uid("log"),
        at: new Date().toISOString(),
        level: "info",
        trackerId: null,
        trackerName: "",
        summary: "",
        pagesScanned: 0,
        propertiesScanned: 0,
        matchedCount: 0,
        newFoundCount: 0,
        subdivisions: 0,
        durationMs: 0,
        details: []
      },
      entry || {}
    );
    logs.unshift(record);
    if (logs.length > MAX_LOGS) logs.length = MAX_LOGS;
    await chrome.storage.local.set({ [KEYS.LOGS]: logs });
    notify({ action: "wbbTrackerLogsUpdated" });
    return record;
  }

  async function cancellablePause(ms) {
    const end = Date.now() + Math.max(0, ms);
    let lastKeepAlive = Date.now();
    while (Date.now() < end) {
      if (stopRequested) throw new Error("Tracking stopped by user.");
      const remaining = end - Date.now();
      await sleep(Math.min(250, remaining));
      if (Date.now() - lastKeepAlive > 8000) {
        lastKeepAlive = Date.now();
        if (chrome.storage && chrome.storage.session) {
          await chrome.storage.session.get(KEYS.PROGRESS).catch(() => {});
        }
      }
    }
  }

  async function fetchSearchHtml(url) {
    if (stopRequested) throw new Error("Tracking stopped by user.");
    const controller = new AbortController();
    activeAbort = controller;
    const timer = setTimeout(() => controller.abort(), 35000);
    try {
      const response = await fetch(url, {
        method: "GET",
        credentials: "omit",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
          "Cache-Control": "no-cache"
        }
      });
      if (response.status === 429 || response.status === 503) {
        return { ok: false, status: response.status, blocked: true, html: "", error: `HTTP ${response.status} rate limit from Airbnb.` };
      }
      if (!response.ok) {
        return { ok: false, status: response.status, blocked: false, html: "", error: `HTTP ${response.status} error fetching search page.` };
      }
      const html = await response.text();
      return { ok: true, status: response.status, blocked: false, html, error: "" };
    } catch (err) {
      if (stopRequested) throw new Error("Tracking stopped by user.");
      const msg = err && err.name === "AbortError" ? "Request timed out after 35 seconds." : err && err.message ? err.message : "Network error.";
      return { ok: false, status: 0, blocked: false, html: "", error: msg };
    } finally {
      clearTimeout(timer);
      if (activeAbort === controller) activeAbort = null;
    }
  }

  async function syncShortlistPrices(updates) {
    if (!Array.isArray(updates) || updates.length === 0) return 0;
    let updatedCount = 0;
    await serialized(async () => {
      const stored = await chrome.storage.local.get(["airbxbShortlisted", "airbxbShortlistDetails"]);
      const shortlisted = new Set(Array.isArray(stored.airbxbShortlisted) ? stored.airbxbShortlisted : []);
      if (shortlisted.size === 0) return;
      const all = stored.airbxbShortlistDetails || {};
      const touched = [];
      for (const upd of updates) {
        if (!upd || !shortlisted.has(upd.listingId) || !upd.totalFormatted) continue;
        const existing = all[upd.listingId];
        if (!existing) continue;
        const copy = Model.normalize(Object.assign({}, existing));
        const hasManualPrice = !!(copy.manualOverrides && copy.manualOverrides.price);
        let changed = false;
        if (!hasManualPrice && Model.validPeriod(upd.period)) {
          if (Model.recordPrice(copy, upd.totalFormatted, upd.period)) {
            Model.clearRemoved(copy);
            changed = true;
          }
        }
        const item = upd.item;
        if (item) {
          if (!copy.position && item.position && !(copy.manualOverrides && copy.manualOverrides.position)) {
            copy.position = item.position;
            changed = true;
          }
          if (copy.rating == null && item.rating != null && !(copy.manualOverrides && copy.manualOverrides.rating)) {
            copy.rating = item.rating;
            if (copy.reviewCount == null && item.reviewCount != null) copy.reviewCount = item.reviewCount;
            changed = true;
          }
          if ((!Array.isArray(copy.images) || copy.images.length === 0) && Array.isArray(item.images) && item.images.length > 0 && !copy.customImage) {
            copy.images = item.images.slice();
            copy.imageUrl = item.images[0];
            changed = true;
          }
        }
        if (changed) {
          all[upd.listingId] = copy;
          touched.push(upd.listingId);
        }
      }
      if (touched.length > 0) {
        updatedCount = touched.length;
        await chrome.storage.local.set({ airbxbShortlistDetails: all });
        touched.forEach(id => notify({ action: "listingDataUpdated", listingId: id }));
      }
    });
    return updatedCount;
  }

  function matchListingArea(item, tracker, preferredAreaIds) {
    const areas = Array.isArray(tracker.areas) ? tracker.areas : [];
    if (areas.length === 0) {
      return { matched: true, areaName: tracker.name || "Search area" };
    }
    if (item.lat == null || item.lng == null) {
      const fallback = areas.find(a => preferredAreaIds && preferredAreaIds.includes(a.id)) || areas[0];
      return { matched: true, areaName: fallback ? fallback.name : "Search area" };
    }
    const ordered =
      Array.isArray(preferredAreaIds) && preferredAreaIds.length > 0
        ? [
            ...areas.filter(a => preferredAreaIds.includes(a.id)),
            ...areas.filter(a => !preferredAreaIds.includes(a.id))
          ]
        : areas;
    for (const area of ordered) {
      if (TModel.pointInArea(item.lat, item.lng, area)) {
        return { matched: true, areaName: area.name };
      }
    }
    return { matched: false, areaName: "" };
  }

  function formatDisplayPrice(item, tracker) {
    if (tracker.priceMode === "night") {
      return item.nightlyFormatted || item.totalFormatted || "";
    }
    return item.totalFormatted || item.nightlyFormatted || "";
  }

  function notifyNewProperties(summaryList, totalFound) {
    if (totalFound <= 0) return;
    const title = totalFound === 1 ? "1 new Airbnb match found" : `${totalFound} new Airbnb matches found`;
    const body = summaryList.slice(0, 3).join(" · ");

    if (chrome.notifications && typeof chrome.notifications.create === "function") {
      try {
        chrome.notifications.create(`wbb-trk-${Date.now()}`, {
          type: "basic",
          iconUrl: chrome.runtime.getURL("icons/icon128.png"),
          title: `WhereB&B: ${title}`,
          message: body || "Open the Background Tracker to review the properties.",
          priority: 1
        });
      } catch (e) {}
    }

    chrome.tabs
      .query({ url: AIRBNB_PATTERNS })
      .then(tabs => {
        tabs.forEach(tab => {
          if (!tab || tab.id == null || hiddenTabIds.has(tab.id)) return;
          chrome.tabs
            .sendMessage(tab.id, {
              action: "wbbTrackerFoundToast",
              count: totalFound,
              title,
              body
            })
            .catch(() => {});
        });
      })
      .catch(() => {});
  }

  async function scanSingleTracker(rawTracker, context) {
    const tracker = TModel.normalizeTracker(rawTracker);
    const isTest = !!(context && context.testOnly);
    const nights = TModel.nightsBetween(tracker.checkin, tracker.checkout);
    const hasDates = !!(tracker.checkin && tracker.checkout);
    const period = hasDates ? { checkin: tracker.checkin, checkout: tracker.checkout } : null;

    const storedInit = await chrome.storage.local.get(["airbxbBlocked", "airbxbShortlisted"]);
    const blockedSet = new Set(Array.isArray(storedInit.airbxbBlocked) ? storedInit.airbxbBlocked : []);
    const shortlistedSet = new Set(Array.isArray(storedInit.airbxbShortlisted) ? storedInit.airbxbShortlisted : []);

    const queue = isTest ? TModel.buildQueryPlan(tracker).slice(0, 1) : TModel.buildQueryPlan(tracker);
    const maxPages = isTest ? 1 : tracker.maxPages || 15;
    const areaMap = new Map((tracker.areas || []).map(a => [a.id, a]));
    const learnedLeaves = new Map();
    const subdividedRoots = new Set();

    const matchedById = new Map();
    const shortlistUpdates = [];
    const stepDetails = [];
    let pagesScanned = 0;
    let propertiesScanned = 0;
    let subdivisions = 0;
    let errorCount = 0;
    let abortedByError = false;
    let firstRequestDone = !!(context && context.hadPriorRequests);
    const startedMs = Date.now();

    let boxPosition = 0;
    while (queue.length > 0) {
      if (stopRequested) throw new Error("Tracking stopped by user.");
      const qBox = queue.shift();
      boxPosition++;
      const totalBoxesEstimate = boxPosition + queue.length;
      const areaObj = qBox.areaId ? areaMap.get(qBox.areaId) : null;
      const canSplit = !isTest && tracker.autoSplitCrowded !== false && !!qBox.bounds && qBox.depth < MAX_SPLIT_DEPTH;

      let pageCursors = [];
      let nextCursor = null;
      let splitTriggered = false;
      let pagesForBox = 0;
      let lastPageCount = 0;

      for (let pageIdx = 0; pageIdx < maxPages; pageIdx++) {
        if (stopRequested) throw new Error("Tracking stopped by user.");
        if (pageIdx > 0) {
          const hasCursor = (pageIdx < pageCursors.length && !!pageCursors[pageIdx]) || !!nextCursor;
          if (!hasCursor && lastPageCount < 15) break;
        }

        if (firstRequestDone) {
          const delayMs = TModel.randomPauseMs(tracker);
          await publishProgress({
            trackerId: tracker.id,
            trackerName: tracker.name,
            trackerIndex: context.trackerIndex || 1,
            trackerTotal: context.trackerTotal || 1,
            areaLabel: qBox.label,
            areaIndex: boxPosition,
            areaTotal: totalBoxesEstimate,
            page: pageIdx + 1,
            maxPages,
            phase: "pausing",
            pauseMs: delayMs,
            pagesScanned,
            propertiesScanned,
            matchedCount: matchedById.size
          });
          await cancellablePause(delayMs);
        }
        firstRequestDone = true;

        const cursor = pageIdx > 0 ? pageCursors[pageIdx] || nextCursor || null : null;
        const pageUrl = TModel.buildSearchPageUrl(tracker, qBox, pageIdx, cursor);

        await publishProgress({
          trackerId: tracker.id,
          trackerName: tracker.name,
          trackerIndex: context.trackerIndex || 1,
          trackerTotal: context.trackerTotal || 1,
          areaLabel: qBox.label,
          areaIndex: boxPosition,
          areaTotal: totalBoxesEstimate,
          page: pageIdx + 1,
          maxPages,
          phase: "fetching",
          pauseMs: 0,
          pagesScanned,
          propertiesScanned,
          matchedCount: matchedById.size
        });

        const httpRes = await fetchSearchHtml(pageUrl);
        pagesScanned++;
        pagesForBox++;

        if (!httpRes.ok) {
          errorCount++;
          abortedByError = true;
          stepDetails.push(`${qBox.label} page ${pageIdx + 1}: ${httpRes.error}`);
          break;
        }

        const parsed = TParser.parseSearchHtml(httpRes.html, { nights });
        if (!parsed.ok) {
          errorCount++;
          abortedByError = true;
          stepDetails.push(`${qBox.label} page ${pageIdx + 1}: ${parsed.error}`);
          break;
        }

        if (pageIdx === 0 && parsed.pageCursors && parsed.pageCursors.length > 0) {
          pageCursors = parsed.pageCursors;
        }
        nextCursor = parsed.nextPageCursor || null;

        const pageItems = parsed.listings || [];
        lastPageCount = pageItems.length;
        propertiesScanned += pageItems.length;

        for (const item of pageItems) {
          if (shortlistedSet.has(item.listingId) && period && item.totalFormatted) {
            shortlistUpdates.push({
              listingId: item.listingId,
              totalFormatted: item.totalFormatted,
              period,
              item
            });
          }
          if (blockedSet.has(item.listingId)) continue;
          const areaMatch = matchListingArea(item, tracker, qBox.areaIds);
          if (!areaMatch.matched) continue;
          if (!TModel.matchesRoomType(item, tracker.roomTypes)) continue;
          if (!TModel.matchesPropertyType(item, tracker.propertyTypes)) continue;
          if (!TModel.matchesPriceRange(item, tracker)) continue;

          if (!matchedById.has(item.listingId)) {
            matchedById.set(item.listingId, Object.assign({}, item, { areaName: areaMatch.areaName }));
          }
        }

        stepDetails.push(
          `${qBox.label} page ${pageIdx + 1}: ${pageItems.length} scanned${parsed.pageTitle ? ` (${parsed.pageTitle})` : ""}`
        );

        if (parsed.emptyExactMatches || pageItems.length === 0) {
          break;
        }

        const capLimit = maxPages * 18;
        if (pageIdx === 0 && canSplit && parsed.reportedCount != null && parsed.reportedCount > capLimit) {
          const subBoxes = TModel.subdivideBounds(qBox.bounds, areaObj);
          if (subBoxes.length > 1) {
            subdivisions++;
            splitTriggered = true;
            if (qBox.areaId) subdividedRoots.add(qBox.areaId);
            stepDetails.push(
              `${qBox.label} reported ${parsed.reportedCount} results (above ${capLimit} limit). Subdividing into ${subBoxes.length} sub-areas.`
            );
            const children = subBoxes.map((b, idx) => ({
              id: `${qBox.id}_q${idx + 1}`,
              label: `${qBox.label} [sub ${idx + 1}/${subBoxes.length}]`,
              areaId: qBox.areaId,
              areaIds: qBox.areaIds,
              bounds: b,
              depth: qBox.depth + 1
            }));
            queue.unshift(...children);
            break;
          }
        }

        if (pageCursors.length > 0 && pageIdx + 1 >= pageCursors.length && !nextCursor) {
          break;
        }
      }

      if (!splitTriggered && canSplit && pagesForBox >= maxPages && (lastPageCount >= 15 || nextCursor)) {
        const subBoxes = TModel.subdivideBounds(qBox.bounds, areaObj);
        if (subBoxes.length > 1) {
          subdivisions++;
          splitTriggered = true;
          if (qBox.areaId) subdividedRoots.add(qBox.areaId);
          stepDetails.push(
            `${qBox.label} reached the ${maxPages}-page cap. Subdividing into ${subBoxes.length} sub-areas to capture remaining properties.`
          );
          const children = subBoxes.map((b, idx) => ({
            id: `${qBox.id}_q${idx + 1}`,
            label: `${qBox.label} [sub ${idx + 1}/${subBoxes.length}]`,
            areaId: qBox.areaId,
            areaIds: qBox.areaIds,
            bounds: b,
            depth: qBox.depth + 1
          }));
          queue.unshift(...children);
        }
      }

      if (!splitTriggered && qBox.areaId && (qBox.depth > 0 || qBox.fromLearned)) {
        if (!learnedLeaves.has(qBox.areaId)) learnedLeaves.set(qBox.areaId, []);
        learnedLeaves.get(qBox.areaId).push(qBox.bounds);
      }

      if (abortedByError && errorCount >= 3) {
        stepDetails.push("Stopped remaining sub-areas after repeated request errors.");
        break;
      }
    }

    const shortlistSynced = await syncShortlistPrices(shortlistUpdates);
    if (shortlistSynced > 0) {
      stepDetails.push(`Updated price tracker history for ${shortlistSynced} shortlisted ${shortlistSynced === 1 ? "property" : "properties"}.`);
    }

    if (isTest) {
      const sample = Array.from(matchedById.values()).slice(0, 12).map(it => ({
        listingId: it.listingId,
        title: it.title,
        subtitle: it.subtitle,
        areaName: it.areaName,
        rating: it.rating,
        reviewCount: it.reviewCount,
        isNewListing: it.isNewListing,
        price: formatDisplayPrice(it, tracker),
        url: TModel.buildRoomUrl(tracker.origin, it.rawId, tracker),
        imageUrl: it.imageUrl
      }));
      const durationMs = Date.now() - startedMs;
      await appendLog({
        level: errorCount > 0 ? "error" : "info",
        trackerId: tracker.id,
        trackerName: tracker.name,
        summary: `Test check: ${matchedById.size} matching ${matchedById.size === 1 ? "property" : "properties"} on page 1 (${propertiesScanned} scanned).`,
        pagesScanned,
        propertiesScanned,
        matchedCount: matchedById.size,
        newFoundCount: 0,
        subdivisions,
        durationMs,
        details: stepDetails
      });
      return {
        testOnly: true,
        ok: errorCount === 0,
        pagesScanned,
        propertiesScanned,
        matchedCount: matchedById.size,
        shortlistSynced,
        sample,
        details: stepDetails,
        hadRequests: firstRequestDone
      };
    }

    const nowIso = new Date().toISOString();
    const wasBaseline = !tracker.baselineDone;
    const known = Object.assign({}, tracker.known || {});
    const newAlerts = [];

    for (const [listingId, item] of matchedById.entries()) {
      const effPrice = TModel.effectivePriceOf(item, tracker);
      const dispFormatted = formatDisplayPrice(item, tracker);
      const prev = known[listingId];

      if (wasBaseline) {
        known[listingId] = {
          firstSeenAt: nowIso,
          lastSeenAt: nowIso,
          currentlyAvailable: true,
          firstPrice: effPrice,
          lastPrice: effPrice,
          alertedPrice: effPrice,
          formattedPrice: dispFormatted,
          alertedFormatted: dispFormatted
        };
        continue;
      }

      if (!prev) {
        let kind = null;
        let reason = "";
        if (item.isNewListing) {
          if (tracker.watchNew) {
            kind = "new";
            reason = "Newly listed property";
          } else if (tracker.watchAvailable && hasDates) {
            kind = "cancellation";
            reason = "Became available (cancellation or price change)";
          }
        } else if (hasDates) {
          if (tracker.watchAvailable) {
            kind = "cancellation";
            reason = "Became available (cancellation or price change)";
          } else if (tracker.watchNew) {
            kind = "new";
            reason = "Newly matched property";
          }
        } else if (tracker.watchNew) {
          kind = "new";
          reason = "Newly listed property";
        }

        known[listingId] = {
          firstSeenAt: nowIso,
          lastSeenAt: nowIso,
          currentlyAvailable: true,
          firstPrice: effPrice,
          lastPrice: effPrice,
          alertedPrice: effPrice,
          formattedPrice: dispFormatted,
          alertedFormatted: dispFormatted
        };

        if (kind) {
          newAlerts.push({ item, kind, reason, dropPercent: null, previousFormatted: null });
        }
      } else if (prev.currentlyAvailable === false) {
        known[listingId] = Object.assign({}, prev, {
          lastSeenAt: nowIso,
          currentlyAvailable: true,
          lastPrice: effPrice != null ? effPrice : prev.lastPrice,
          alertedPrice: effPrice != null ? effPrice : prev.alertedPrice,
          formattedPrice: dispFormatted || prev.formattedPrice,
          alertedFormatted: dispFormatted || prev.alertedFormatted
        });
        if (tracker.watchAvailable) {
          newAlerts.push({
            item,
            kind: "cancellation",
            reason: "Became available (cancellation or price change)",
            dropPercent: null,
            previousFormatted: prev.formattedPrice || null
          });
        }
      } else {
        const refPrice = prev.alertedPrice || prev.firstPrice || prev.lastPrice;
        const refFormatted = prev.alertedFormatted || prev.formattedPrice || "";
        let alertedPrice = prev.alertedPrice || refPrice;
        let alertedFormatted = prev.alertedFormatted || refFormatted;

        if (tracker.watchPriceDrop && refPrice > 0 && effPrice != null && effPrice > 0 && effPrice < refPrice) {
          const dropPct = ((refPrice - effPrice) / refPrice) * 100;
          if (dropPct >= (tracker.priceDropPercent || 15)) {
            const roundedDrop = Math.round(dropPct);
            alertedPrice = effPrice;
            alertedFormatted = dispFormatted;
            newAlerts.push({
              item,
              kind: "price_drop",
              reason: `Price dropped ${roundedDrop}%${refFormatted ? ` (from ${refFormatted} to ${dispFormatted})` : ""}`,
              dropPercent: roundedDrop,
              previousFormatted: refFormatted || null
            });
          }
        }

        known[listingId] = Object.assign({}, prev, {
          lastSeenAt: nowIso,
          currentlyAvailable: true,
          lastPrice: effPrice != null ? effPrice : prev.lastPrice,
          formattedPrice: dispFormatted || prev.formattedPrice,
          alertedPrice,
          alertedFormatted
        });
      }
    }

    if (!abortedByError && !wasBaseline) {
      for (const id of Object.keys(known)) {
        if (!matchedById.has(id) && known[id]) {
          known[id] = Object.assign({}, known[id], { currentlyAvailable: false });
        }
      }
    }

    const updatedAreas = (tracker.areas || []).map(area => {
      if (subdividedRoots.has(area.id) && learnedLeaves.has(area.id)) {
        const leaves = learnedLeaves.get(area.id);
        if (leaves.length > 1) return Object.assign({}, area, { learnedSubBoxes: leaves });
      }
      return area;
    });

    const durationMs = Date.now() - startedMs;
    const savedResult = await withTrackerLock(async () => {
      const stored = await chrome.storage.local.get([KEYS.TRACKERS, KEYS.ITEMS, KEYS.META, "airbxbBlocked"]);
      const latestBlocked = new Set(Array.isArray(stored.airbxbBlocked) ? stored.airbxbBlocked : []);
      const trackers = Array.isArray(stored[KEYS.TRACKERS]) ? stored[KEYS.TRACKERS] : [];
      const items = Array.isArray(stored[KEYS.ITEMS]) ? stored[KEYS.ITEMS] : [];
      const meta = Object.assign({ lastCheckedAt: null, badgeCount: 0 }, stored[KEYS.META] || {});

      const idx = trackers.findIndex(t => t && t.id === tracker.id);
      if (idx !== -1) {
        const current = TModel.normalizeTracker(trackers[idx]);
        current.known = known;
        current.areas = updatedAreas;
        current.baselineDone = current.baselineDone || !abortedByError || matchedById.size > 0;
        current.lastCheckedAt = nowIso;
        current.lastStatus = errorCount > 0 ? (matchedById.size > 0 ? "partial" : "error") : "ok";
        current.lastError = errorCount > 0 ? stepDetails.find(d => d.includes("HTTP") || d.includes("error") || d.includes("verification") || d.includes("timed out")) || "Check encountered errors." : "";
        current.lastStats = {
          pagesScanned,
          propertiesScanned,
          matchedCount: matchedById.size,
          newFoundCount: newAlerts.length,
          subdivisions,
          durationMs
        };
        trackers[idx] = current;
      }

      let addedCount = 0;
      for (const alert of newAlerts) {
        const it = alert.item;
        if (latestBlocked.has(it.listingId)) continue;
        const itemKey = `${tracker.id}_${it.listingId}_${alert.kind}`;
        const existingIdx = items.findIndex(x => x && x.id === itemKey);
        const record = {
          id: itemKey,
          trackerId: tracker.id,
          trackerName: tracker.name,
          listingId: it.listingId,
          rawId: it.rawId,
          kind: alert.kind,
          reason: alert.reason,
          dropPercent: alert.dropPercent,
          previousFormatted: alert.previousFormatted,
          areaName: it.areaName || tracker.name,
          title: it.title,
          subtitle: it.subtitle,
          metaLine: it.metaLine,
          url: TModel.buildRoomUrl(tracker.origin, it.rawId, tracker),
          images: it.images,
          imageUrl: it.imageUrl,
          rating: it.rating,
          reviewCount: it.reviewCount,
          isNewListing: it.isNewListing,
          totalPrice: it.totalPrice,
          totalFormatted: it.totalFormatted,
          nightlyPrice: it.nightlyPrice,
          nightlyFormatted: it.nightlyFormatted,
          currency: it.currency || tracker.currency || "",
          priceMode: tracker.priceMode,
          checkin: tracker.checkin,
          checkout: tracker.checkout,
          nights,
          position: it.position,
          foundAt: nowIso,
          unread: true,
          dismissed: false
        };
        if (existingIdx !== -1) {
          items.splice(existingIdx, 1);
        }
        items.unshift(record);
        addedCount++;
      }

      if (items.length > MAX_ITEMS) items.length = MAX_ITEMS;
      meta.lastCheckedAt = nowIso;

      const trackerPageVisible = await isTrackerTabActive();
      if (addedCount > 0 && !trackerPageVisible) {
        meta.badgeCount = (Number(meta.badgeCount) || 0) + addedCount;
      } else if (trackerPageVisible) {
        meta.badgeCount = 0;
      }

      await chrome.storage.local.set({
        [KEYS.TRACKERS]: trackers,
        [KEYS.ITEMS]: items,
        [KEYS.META]: meta
      });
      await syncBadge(meta.badgeCount);
      return { addedCount, notifyAllowed: tracker.desktopNotify !== false };
    });

    const summaryText = wasBaseline
      ? `Initial baseline recorded with ${matchedById.size} matching ${matchedById.size === 1 ? "property" : "properties"} (${pagesScanned} ${pagesScanned === 1 ? "page" : "pages"}, ${propertiesScanned} scanned).`
      : savedResult.addedCount > 0
      ? `Found ${savedResult.addedCount} new ${savedResult.addedCount === 1 ? "alert" : "alerts"} across ${matchedById.size} matching properties (${pagesScanned} ${pagesScanned === 1 ? "page" : "pages"}).`
      : errorCount > 0
      ? `Check finished with ${errorCount} ${errorCount === 1 ? "error" : "errors"} (${pagesScanned} ${pagesScanned === 1 ? "page" : "pages"} scanned).`
      : `No new changes across ${matchedById.size} matching ${matchedById.size === 1 ? "property" : "properties"} (${pagesScanned} ${pagesScanned === 1 ? "page" : "pages"}).`;

    await appendLog({
      level: errorCount > 0 ? "error" : savedResult.addedCount > 0 ? "success" : "info",
      trackerId: tracker.id,
      trackerName: tracker.name,
      summary: summaryText,
      pagesScanned,
      propertiesScanned,
      matchedCount: matchedById.size,
      newFoundCount: savedResult.addedCount,
      subdivisions,
      durationMs,
      details: stepDetails
    });

    notify({ action: "wbbTrackerStateUpdated" });

    return {
      ok: errorCount === 0,
      wasBaseline,
      addedCount: savedResult.addedCount,
      notifyAllowed: savedResult.notifyAllowed,
      trackerName: tracker.name,
      pagesScanned,
      propertiesScanned,
      matchedCount: matchedById.size,
      hadRequests: firstRequestDone
    };
  }

  async function runTrackers(options) {
    const opts = options || {};
    if (trackerBusy) {
      return { success: false, busy: true, error: "A background check is already running." };
    }
    trackerBusy = true;
    stopRequested = false;
    try {
      if (opts.testTracker) {
        const res = await scanSingleTracker(opts.testTracker, { testOnly: true, trackerIndex: 1, trackerTotal: 1 });
        return Object.assign({ success: true }, res);
      }

      const stored = await chrome.storage.local.get([KEYS.TRACKERS]);
      const allTrackers = (Array.isArray(stored[KEYS.TRACKERS]) ? stored[KEYS.TRACKERS] : []).map(TModel.normalizeTracker);
      let targets = [];
      if (opts.trackerIds && Array.isArray(opts.trackerIds) && opts.trackerIds.length > 0) {
        const idSet = new Set(opts.trackerIds);
        targets = allTrackers.filter(t => idSet.has(t.id));
      } else if (opts.manualAll) {
        targets = allTrackers.filter(t => t.enabled);
        if (targets.length === 0) targets = allTrackers;
      } else {
        const now = Date.now();
        targets = allTrackers.filter(t => TModel.isTrackerDue(t, now));
      }

      if (targets.length === 0) {
        return { success: true, ran: 0, addedTotal: 0 };
      }

      let addedTotal = 0;
      const notifySummaries = [];
      let hadPriorRequests = false;

      for (let i = 0; i < targets.length; i++) {
        if (stopRequested) break;
        const result = await scanSingleTracker(targets[i], {
          trackerIndex: i + 1,
          trackerTotal: targets.length,
          hadPriorRequests
        });
        hadPriorRequests = hadPriorRequests || result.hadRequests;
        if (result.addedCount > 0) {
          addedTotal += result.addedCount;
          if (result.notifyAllowed) {
            notifySummaries.push(`${targets[i].name}: ${result.addedCount} new`);
          }
        }
      }

      if (notifySummaries.length > 0) {
        notifyNewProperties(notifySummaries, addedTotal);
      }

      return { success: true, ran: targets.length, addedTotal };
    } catch (err) {
      const msg = err && err.message ? err.message : "Background check stopped.";
      await appendLog({
        level: msg.includes("stopped by user") ? "warn" : "error",
        summary: msg
      }).catch(() => {});
      return { success: false, error: msg };
    } finally {
      trackerBusy = false;
      stopRequested = false;
      activeAbort = null;
      await publishProgress({ running: false });
    }
  }

  function stopTrackers() {
    if (!trackerBusy) return { success: true, wasRunning: false };
    stopRequested = true;
    if (activeAbort) {
      try {
        activeAbort.abort();
      } catch (e) {}
    }
    return { success: true, wasRunning: true };
  }

  async function saveTracker(rawTracker) {
    return withTrackerLock(async () => {
      const normalized = TModel.normalizeTracker(rawTracker);
      const stored = await chrome.storage.local.get([KEYS.TRACKERS]);
      const list = Array.isArray(stored[KEYS.TRACKERS]) ? stored[KEYS.TRACKERS] : [];
      const idx = list.findIndex(t => t && t.id === normalized.id);
      if (idx !== -1) {
        const prev = TModel.normalizeTracker(list[idx]);
        normalized.known = rawTracker.resetBaseline ? {} : prev.known;
        normalized.baselineDone = rawTracker.resetBaseline ? false : prev.baselineDone;
        normalized.lastCheckedAt = prev.lastCheckedAt;
        normalized.lastStatus = prev.lastStatus;
        normalized.lastError = prev.lastError;
        normalized.lastStats = prev.lastStats;
        normalized.createdAt = prev.createdAt || normalized.createdAt;
        const prevSig = JSON.stringify({
          areas: prev.areas.map(a => ({ type: a.type, bounds: a.bounds, points: a.points })),
          roomTypes: prev.roomTypes,
          propertyTypes: prev.propertyTypes
        });
        const nextSig = JSON.stringify({
          areas: normalized.areas.map(a => ({ type: a.type, bounds: a.bounds, points: a.points })),
          roomTypes: normalized.roomTypes,
          propertyTypes: normalized.propertyTypes
        });
        if (prevSig !== nextSig) {
          normalized.areas = normalized.areas.map(a => Object.assign({}, a, { learnedSubBoxes: [] }));
        }
        list[idx] = normalized;
      } else {
        list.unshift(normalized);
      }
      await chrome.storage.local.set({ [KEYS.TRACKERS]: list });
      notify({ action: "wbbTrackerStateUpdated" });
      return { success: true, tracker: normalized };
    });
  }

  async function deleteTracker(trackerId) {
    return withTrackerLock(async () => {
      const stored = await chrome.storage.local.get([KEYS.TRACKERS, KEYS.ITEMS]);
      const list = (Array.isArray(stored[KEYS.TRACKERS]) ? stored[KEYS.TRACKERS] : []).filter(t => t && t.id !== trackerId);
      const items = (Array.isArray(stored[KEYS.ITEMS]) ? stored[KEYS.ITEMS] : []).filter(i => i && i.trackerId !== trackerId);
      await chrome.storage.local.set({ [KEYS.TRACKERS]: list, [KEYS.ITEMS]: items });
      notify({ action: "wbbTrackerStateUpdated" });
      return { success: true };
    });
  }

  async function resetTracker(trackerId) {
    return withTrackerLock(async () => {
      const stored = await chrome.storage.local.get([KEYS.TRACKERS, KEYS.ITEMS]);
      const list = Array.isArray(stored[KEYS.TRACKERS]) ? stored[KEYS.TRACKERS] : [];
      const idx = list.findIndex(t => t && t.id === trackerId);
      if (idx !== -1) {
        const copy = TModel.normalizeTracker(list[idx]);
        copy.known = {};
        copy.baselineDone = false;
        copy.lastCheckedAt = null;
        copy.lastStatus = "idle";
        copy.lastError = "";
        copy.lastStats = null;
        copy.areas = copy.areas.map(a => Object.assign({}, a, { learnedSubBoxes: [] }));
        list[idx] = copy;
      }
      const items = (Array.isArray(stored[KEYS.ITEMS]) ? stored[KEYS.ITEMS] : []).filter(i => i && i.trackerId !== trackerId);
      await chrome.storage.local.set({ [KEYS.TRACKERS]: list, [KEYS.ITEMS]: items });
      notify({ action: "wbbTrackerStateUpdated" });
      return { success: true };
    });
  }

  async function toggleTrackerEnabled(trackerId, enabled) {
    return withTrackerLock(async () => {
      const stored = await chrome.storage.local.get([KEYS.TRACKERS]);
      const list = Array.isArray(stored[KEYS.TRACKERS]) ? stored[KEYS.TRACKERS] : [];
      const idx = list.findIndex(t => t && t.id === trackerId);
      if (idx !== -1) {
        list[idx] = Object.assign({}, list[idx], { enabled: !!enabled });
        await chrome.storage.local.set({ [KEYS.TRACKERS]: list });
        notify({ action: "wbbTrackerStateUpdated" });
      }
      return { success: true };
    });
  }

  async function mutateTrackerItems(action, payload) {
    return withTrackerLock(async () => {
      const stored = await chrome.storage.local.get([KEYS.ITEMS]);
      let items = Array.isArray(stored[KEYS.ITEMS]) ? stored[KEYS.ITEMS] : [];
      if (action === "markRead" && payload && payload.itemId) {
        items = items.map(it => (it && it.id === payload.itemId ? Object.assign({}, it, { unread: false }) : it));
      } else if (action === "markAllRead") {
        const filterTracker = payload && payload.trackerId;
        items = items.map(it => {
          if (!it) return it;
          if (filterTracker && filterTracker !== "all" && it.trackerId !== filterTracker) return it;
          return Object.assign({}, it, { unread: false });
        });
      } else if (action === "dismiss" && payload && payload.itemId) {
        items = items.filter(it => it && it.id !== payload.itemId);
      } else if (action === "removeListing" && payload && payload.listingId) {
        items = items.filter(it => it && it.listingId !== payload.listingId);
      }
      await chrome.storage.local.set({ [KEYS.ITEMS]: items });
      notify({ action: "wbbTrackerStateUpdated" });
      return { success: true };
    });
  }

  async function clearTrackerLogs() {
    await chrome.storage.local.set({ [KEYS.LOGS]: [] });
    notify({ action: "wbbTrackerLogsUpdated" });
    return { success: true };
  }

  function scheduleTrackerAlarm() {
    if (!chrome.alarms) return;
    chrome.alarms.get(TICK_ALARM, existing => {
      if (!existing) {
        chrome.alarms.create(TICK_ALARM, { delayInMinutes: 2, periodInMinutes: 5 });
      }
    });
  }

  async function restoreBadgeAndCheckStartup() {
    try {
      const stored = await chrome.storage.local.get([KEYS.META]);
      const meta = stored[KEYS.META] || {};
      await syncBadge(meta.badgeCount || 0);
    } catch (e) {}
    scheduleTrackerAlarm();
    setTimeout(() => {
      if (!trackerBusy) runTrackers({}).catch(() => {});
    }, 6000);
  }

  if (chrome.alarms) {
    chrome.alarms.onAlarm.addListener(alarm => {
      if (alarm && alarm.name === TICK_ALARM && !trackerBusy) {
        runTrackers({}).catch(() => {});
      }
    });
  }

  if (chrome.notifications && chrome.notifications.onClicked) {
    chrome.notifications.onClicked.addListener(notifId => {
      if (!String(notifId || "").startsWith("wbb-trk-")) return;
      chrome.notifications.clear(notifId);
      const url = chrome.runtime.getURL("tracker/tracker.html");
      chrome.tabs
        .query({ url: `${url}*` })
        .then(tabs => {
          if (tabs && tabs.length > 0 && tabs[0].id != null) {
            chrome.tabs.update(tabs[0].id, { active: true });
            if (tabs[0].windowId != null && chrome.windows) {
              chrome.windows.update(tabs[0].windowId, { focused: true }).catch(() => {});
            }
          } else {
            chrome.tabs.create({ url });
          }
        })
        .catch(() => chrome.tabs.create({ url }));
    });
  }

  if (chrome.tabs) {
    const trackerPrefix = chrome.runtime.getURL("tracker/tracker.html");
    chrome.tabs.onActivated.addListener(activeInfo => {
      if (!activeInfo || activeInfo.tabId == null) return;
      chrome.tabs
        .get(activeInfo.tabId)
        .then(tab => {
          if (tab && typeof tab.url === "string" && tab.url.startsWith(trackerPrefix)) {
            clearTrackerBadge().catch(() => {});
          }
        })
        .catch(() => {});
    });
    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      const u = changeInfo.url || (tab && tab.url) || "";
      if (tab && tab.active && typeof u === "string" && u.startsWith(trackerPrefix)) {
        clearTrackerBadge().catch(() => {});
      }
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.airbxbBlocked) return;
    const blocked = new Set(Array.isArray(changes.airbxbBlocked.newValue) ? changes.airbxbBlocked.newValue : []);
    if (blocked.size === 0) return;
    withTrackerLock(async () => {
      const stored = await chrome.storage.local.get([KEYS.ITEMS]);
      const items = Array.isArray(stored[KEYS.ITEMS]) ? stored[KEYS.ITEMS] : [];
      const filtered = items.filter(it => it && !blocked.has(it.listingId));
      if (filtered.length !== items.length) {
        await chrome.storage.local.set({ [KEYS.ITEMS]: filtered });
        notify({ action: "wbbTrackerStateUpdated" });
      }
    }).catch(() => {});
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message.action !== "string" || !message.action.startsWith("wbbTracker")) {
      return false;
    }
    switch (message.action) {
      case "wbbTrackerPageOpened":
        clearTrackerBadge().then(sendResponse).catch(e => sendResponse({ success: false, error: e.message }));
        return true;
      case "wbbTrackerGetProgress":
        sendResponse({ success: true, progress: currentProgress });
        return false;
      case "wbbTrackerSave":
        saveTracker(message.tracker).then(sendResponse).catch(e => sendResponse({ success: false, error: e.message }));
        return true;
      case "wbbTrackerDelete":
        deleteTracker(message.trackerId).then(sendResponse).catch(e => sendResponse({ success: false, error: e.message }));
        return true;
      case "wbbTrackerReset":
        resetTracker(message.trackerId).then(sendResponse).catch(e => sendResponse({ success: false, error: e.message }));
        return true;
      case "wbbTrackerToggle":
        toggleTrackerEnabled(message.trackerId, message.enabled).then(sendResponse).catch(e => sendResponse({ success: false, error: e.message }));
        return true;
      case "wbbTrackerRun":
        runTrackers({
          trackerIds: message.trackerIds || (message.trackerId ? [message.trackerId] : null),
          manualAll: !!message.manualAll
        })
          .then(sendResponse)
          .catch(e => sendResponse({ success: false, error: e.message }));
        return true;
      case "wbbTrackerTest":
        runTrackers({ testTracker: message.tracker })
          .then(sendResponse)
          .catch(e => sendResponse({ success: false, error: e.message }));
        return true;
      case "wbbTrackerStop":
        sendResponse(stopTrackers());
        return false;
      case "wbbTrackerItemsAction":
        mutateTrackerItems(message.subAction, message)
          .then(sendResponse)
          .catch(e => sendResponse({ success: false, error: e.message }));
        return true;
      case "wbbTrackerClearLogs":
        clearTrackerLogs().then(sendResponse).catch(e => sendResponse({ success: false, error: e.message }));
        return true;
      case "wbbTrackerOpenPage": {
        const url = chrome.runtime.getURL("tracker/tracker.html");
        chrome.tabs
          .query({ url: `${url}*` })
          .then(tabs => {
            if (tabs && tabs.length > 0 && tabs[0].id != null) {
              return chrome.tabs.update(tabs[0].id, { active: true });
            }
            return chrome.tabs.create({ url });
          })
          .then(() => sendResponse({ success: true }))
          .catch(() => sendResponse({ success: false }));
        return true;
      }
      default:
        return false;
    }
  });

  restoreBadgeAndCheckStartup();
})();
