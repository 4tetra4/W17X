const JOURNAL = "wbbRefreshJournalV2";
const OWNER = "wbbOwnedExtractionTab";
const WAKE = "wbb-refresh-wake";
const WATCH = "wbb-refresh-watch";
const DETAIL_KEY = "airbxbShortlistDetails";
const LIST_KEY = "airbxbShortlisted";
const Recovery = self.WhereRecovery;
const hiddenTabIds = new Set();
let storageChain = Promise.resolve();
let workerBusy = false;
let wakeTimer;

function serialized(task) {
  const result = storageChain.then(task, task);
  storageChain = result.catch(() => {});
  return result;
}

function roomUrl(id, raw) {
  if (!/^listing_\d+$/.test(id)) return null;
  const url = new URL(raw || `https://www.airbnb.com/rooms/${id.slice(8)}`);
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (!AIRBNB_PATTERNS.some(pattern => url.hostname === pattern.slice(10, -2) || url.hostname.endsWith(`.${pattern.slice(10, -2)}`))) return null;
  if (!new RegExp(`^/rooms/${id.slice(8)}(?:/amenities)?/?$`).test(url.pathname)) return null;
  url.pathname = `/rooms/${id.slice(8)}`;
  url.hash = "";
  return url.toString();
}

async function getState() {
  return (await chrome.storage.local.get(JOURNAL))[JOURNAL] || Recovery.session();
}

async function queueProgress() {
  const state = await getState();
  return { progress: Recovery.progress(state), isProcessing: state.jobs.some(job => !Recovery.terminal(job)) };
}

function arm(when = Date.now() + 1000) {
  clearTimeout(wakeTimer);
  const delay = Math.max(100, when - Date.now());
  chrome.alarms.create(WAKE, { when: Date.now() + delay });
  if (delay < 30000) wakeTimer = setTimeout(wakeQueue, delay);
}

async function enqueue(listings, isRefresh, overwriteMode) {
  const accepted = await serialized(async () => {
    const stored = await chrome.storage.local.get([JOURNAL, LIST_KEY, DETAIL_KEY]);
    const ids = new Set(stored[LIST_KEY] || []);
    let state = stored[JOURNAL] || Recovery.session();
    if (!state.jobs.some(job => !Recovery.terminal(job))) state = { ...Recovery.session(), pauseUntil: state.pauseUntil || 0 };
    const accepted = [];
    const all = stored[DETAIL_KEY] || {};
    const rolled = [];
    for (const item of listings || []) {
      if (!item || !ids.has(item.listingId)) continue;
      const id = item.listingId;
      const details = all[id] || {};
      let url;
      try { url = roomUrl(id, item.url || details.url); } catch { continue; }
      if (!url) continue;
      const shifted = rollStalePeriod(url, all, id);
      if (shifted) {
        url = shifted.url;
        if (shifted.saved) rolled.push(id);
      }
      const generation = details.addedAt || "";
      const prior = state.jobs.find(job => job.listingId === id);
      if (prior && prior.url === url && prior.generation === generation) {
        const reopen = isRefresh && prior.state === "cancelled";
        if (Recovery.terminal(prior) && !reopen) continue;
        if (!reopen) {
          if (isRefresh) Object.assign(prior, { isRefresh: true, overwriteMode });
          accepted.push(id);
          continue;
        }
      }
      if (!isRefresh && details.refreshRecovery?.state === "attention") continue;
      if (prior) state.jobs = state.jobs.filter(job => job !== prior);
      state.jobs.push({ listingId: id, url, generation, isRefresh, overwriteMode, visits: 0, state: "queued", notBefore: 0, best: null, token: null });
      accepted.push(id);
    }
    if (isRefresh && accepted.length) state.paused = false;
    if (accepted.length || rolled.length) {
      await chrome.storage.local.set(rolled.length ? { [JOURNAL]: state, [DETAIL_KEY]: all } : { [JOURNAL]: state });
      rolled.forEach(id => notify({ action: "listingDataUpdated", listingId: id }));
      notify({ action: "retrievalProgress", progress: Recovery.progress(state) });
    }
    return accepted;
  });
  if (accepted.length) {
    chrome.alarms.create(WATCH, { periodInMinutes: 1 });
    arm(Date.now() + 100);
  }
  return { success: true, accepted };
}

function rollStalePeriod(url, all, id) {
  const entry = all[id];
  const own = entry ? Model.periodOf(entry) : null;
  const next = Model.rollPeriodForward(own);
  if (next) {
    Model.setPeriod(entry, next);
    delete entry.refreshRecovery;
    return { url: Model.withPeriod(url, next), saved: true };
  }
  const fromUrl = Model.periodFromUrl(url);
  if (!Model.periodIsPast(fromUrl)) return null;
  return { url: Model.withPeriod(url, own || Model.rollPeriodForward(fromUrl)), saved: false };
}

async function setRetrievalPaused(paused, fresh) {
  const outcome = await serialized(async () => {
    const stored = await chrome.storage.local.get([JOURNAL, DETAIL_KEY]);
    const state = stored[JOURNAL];
    const open = () => !!state && state.jobs.some(job => !Recovery.terminal(job));
    if (!state || (paused && !open())) return { pending: false, owner: null };
    let owner = null;
    if (paused) {
      state.paused = true;
      const active = state.jobs.find(job => job.state === "running");
      if (active) {
        Recovery.release(active);
        owner = (await chrome.storage.session.get(OWNER))[OWNER] || null;
      }
    } else {
      if (fresh && state.paused) {
        const all = stored[DETAIL_KEY] || {};
        for (const job of state.jobs) {
          const saved = all[job.listingId];
          if (!Recovery.terminal(job) && job.isRefresh && saved && !saved.needsRefresh && hasCompleteDetails(saved)) {
            job.state = "cancelled";
            job.best = null;
          }
        }
      }
      state.paused = false;
    }
    await chrome.storage.local.set({ [JOURNAL]: state });
    const progress = Recovery.progress(state);
    notify({ action: "retrievalProgress", progress });
    if (!open() && state.jobs.length) notify({ action: "retrievalQueueEmpty", progress });
    return { pending: open(), owner };
  });
  if (paused) {
    clearTimeout(wakeTimer);
    await chrome.alarms.clear(WAKE);
    await chrome.alarms.clear(WATCH);
    if (outcome.owner) await closeOwned(outcome.owner).catch(() => {});
  } else if (outcome.pending) {
    chrome.alarms.create(WATCH, { periodInMinutes: 1 });
    arm(Date.now() + 100);
  }
  return { success: true, ...(await queueProgress()) };
}

async function finishVisit(job, result, error) {
  return serialized(async () => {
    const stored = await chrome.storage.local.get([JOURNAL, LIST_KEY, DETAIL_KEY]);
    const state = stored[JOURNAL];
    const current = state?.jobs.find(item => item.token === job.token && item.state === "running");
    if (!current) return;
    const all = stored[DETAIL_KEY] || {};
    const existing = all[job.listingId] || { url: job.url };
    if (!(stored[LIST_KEY] || []).includes(job.listingId) || (existing.addedAt || "") !== job.generation || (existing.url && !Model.samePeriod(Model.periodOf(existing), Model.periodFromUrl(job.url)))) {
      current.state = "cancelled";
      current.best = null;
      await chrome.storage.local.set({ [JOURNAL]: state });
      return;
    }
    existing.url ||= job.url;
    const fresh = result?.details || null;
    if (fresh && !fresh.isRemoved && !Model.samePeriod(Model.periodFromUrl(job.url), Model.periodOf(fresh))) {
      fresh.price = null;
      fresh.isUnavailable = false;
      fresh.cancellation = null;
      fresh.priceIssue = null;
    }
    const best = combineDetails(current.best, fresh);
    current.best = best;
    const absent = Recovery.missing(best, job.url);
    const complete = !!(fresh && !fresh.transientError && !error && !absent.length);
    const at = new Date().toISOString();
    let next = existing;
    const base = job.phase === "readd" && complete ? { ...fresh, ...existing, positionAttempts: 0, amenityAttempts: 0, extractedFromPage: false } : existing;
    if (best && hasAnyUsefulDetails(best)) {
      if (best.isRemoved) {
        next = { ...existing };
        Model.markRemoved(next);
      } else {
        next = mergeExtraction(Model.normalize({ ...base }), best, {
          isRefresh: complete && current.isRefresh && job.phase !== "readd",
          overwriteMode: complete && job.phase !== "readd" ? current.overwriteMode : "no",
          nowIso: at, partial: !complete
        });
      }
    }
    if (result?.retryAt) state.pauseUntil = Math.max(state.pauseUntil || 0, result.retryAt);
    if (complete) {
      current.state = "complete";
      current.error = "";
      next.needsRefresh = false;
      next.lastRetrievedAt = at;
      current.best = null;
    } else {
      Recovery.fail(current, error?.message || result?.reason || `Still missing ${absent.join(", ") || "verified details"}`, Date.now(), result?.blocked);
      next.needsRefresh = true;
      if (current.state === "attention") current.best = null;
    }
    next.refreshRecovery = { sessionId: state.id, state: current.state, phase: job.phase, retries: Math.min(5, Math.max(0, job.visits - 1)), missing: absent, reason: current.error || "", at };
    if (complete && job.phase === "readd") {
      delete all[job.listingId];
      next.rebuiltAt = at;
    }
    all[job.listingId] = next;
    current.generation = next.addedAt || "";
    state.auditedAt = null;
    await chrome.storage.local.set({ [JOURNAL]: state, [DETAIL_KEY]: all });
    notify({ action: "listingDataUpdated", listingId: job.listingId });
    notify({ action: "retrievalProgress", progress: Recovery.progress(state) });
  });
}

async function closeOwned(owner) {
  if (!owner) return;
  const stored = (await chrome.storage.session.get(OWNER))[OWNER];
  if (stored?.token !== owner.token || stored.tabId !== owner.tabId) return;
  const tab = await chrome.tabs.get(owner.tabId).catch(() => null);
  const location = tab?.url || tab?.pendingUrl || "";
  const sameRoom = !owner.listingId || !location.includes("/rooms/") || new URL(location).pathname.match(/^\/rooms\/(\d+)/)?.[1] === owner.listingId.slice(8);
  if (tab && sameRoom && (isAirbnbUrl(location) || location === "about:blank")) await chrome.tabs.remove(owner.tabId).catch(() => {});
  await chrome.storage.session.remove(OWNER);
  hiddenTabIds.delete(owner.tabId);
  airbnbChildTabs.delete(owner.tabId);
}

async function visit(job, resumed) {
  let owner = (await chrome.storage.session.get(OWNER))[OWNER];
  if (owner && owner.token !== job.token) { await closeOwned(owner); owner = null; }
  if (resumed && (!owner || !(await chrome.tabs.get(owner.tabId).catch(() => null)))) throw new Error("Interrupted visit recovered from its checkpoint");
  const deadline = job.startedAt + 90000;
  if (deadline <= Date.now()) { await closeOwned(owner); throw new Error("The previous visit timed out"); }
  if (!owner) {
    const tab = await chrome.tabs.create({ url: "about:blank", active: false });
    owner = { token: job.token, tabId: tab.id, listingId: job.listingId };
    await chrome.storage.session.set({ [OWNER]: owner });
  }
  hiddenTabIds.add(owner.tabId);
  airbnbChildTabs.add(owner.tabId);
  let timer;
  try {
    const tab = await chrome.tabs.get(owner.tabId);
    if (!resumed || tab.url === "about:blank") {
      const target = new URL(job.url);
      if (job.phase !== "readd" && (job.visits === 1 || (job.visits % 2 === 1 && job.best?.images?.length))) target.pathname += "/amenities";
      await chrome.tabs.update(owner.tabId, { url: target.toString(), autoDiscardable: false });
    }
    while (Date.now() < deadline) {
      let ready;
      try { ready = await chrome.tabs.sendMessage(owner.tabId, { action: "wbbExtractorReady" }); } catch {}
      if (ready?.ready) {
        const response = await Promise.race([
          chrome.tabs.sendMessage(owner.tabId, { action: job.phase === "readd" ? "rebuildShortlistEntry" : "extractForHiddenTab", listingId: job.listingId, timeout: job.phase === "initial" ? 18000 : 24000, token: job.token }),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("The property stopped responding")), Math.max(100, deadline - Date.now())); })
        ]);
        if (response?.token !== job.token) throw new Error("Discarded a stale extraction response");
        return response;
      }
      const current = await chrome.tabs.get(owner.tabId);
      if (current.discarded) throw new Error("Chrome discarded the property tab");
      await sleep(650);
    }
    throw new Error("The property did not finish loading");
  } finally {
    clearTimeout(timer);
    await closeOwned(owner);
  }
}

async function auditCompleted() {
  return serialized(async () => {
    const stored = await chrome.storage.local.get([JOURNAL, LIST_KEY, DETAIL_KEY]);
    const state = stored[JOURNAL];
    if (!state || state.auditedAt || state.jobs.some(job => !Recovery.terminal(job))) return;
    const all = stored[DETAIL_KEY] || {};
    for (const job of state.jobs) {
      const saved = all[job.listingId];
      if (job.state !== "complete" || !stored[LIST_KEY]?.includes(job.listingId)) continue;
      if (saved && job.generation !== (saved.addedAt || "")) continue;
      const absent = Recovery.missing(saved, job.url);
      if (!absent.length) continue;
      Recovery.fail(job, `Final check found missing ${absent.join(", ")}`);
      const entry = saved || { url: job.url, addedAt: job.generation };
      entry.needsRefresh = true;
      entry.refreshRecovery = { sessionId: state.id, state: job.state, missing: absent, reason: job.error, retries: Math.min(5, job.visits - 1) };
      all[job.listingId] = entry;
    }
    state.auditedAt = Date.now();
    await chrome.storage.local.set({ [JOURNAL]: state, [DETAIL_KEY]: all });
  });
}

async function wakeQueue() {
  if (workerBusy) return;
  workerBusy = true;
  clearTimeout(wakeTimer);
  try {
    const claimed = await serialized(async () => {
      const state = await getState();
      const active = state.jobs.find(job => job.state === "running");
      if (active) return { job: active, resumed: true };
      const job = Recovery.select(state);
      if (!job) return null;
      let all = null;
      if (Model.periodIsPast(Model.periodFromUrl(job.url))) {
        all = (await chrome.storage.local.get(DETAIL_KEY))[DETAIL_KEY] || {};
        const shifted = rollStalePeriod(job.url, all, job.listingId);
        if (shifted) Object.assign(job, { url: shifted.url, visits: 0, best: null });
        if (!shifted || !shifted.saved) all = null;
      }
      Recovery.start(job);
      await chrome.storage.local.set(all ? { [JOURNAL]: state, [DETAIL_KEY]: all } : { [JOURNAL]: state });
      if (all) notify({ action: "listingDataUpdated", listingId: job.listingId });
      notify({ action: "retrievalProgress", progress: Recovery.progress(state) });
      return { job, resumed: false };
    });
    if (claimed) {
      let result, error;
      try { result = await visit(claimed.job, claimed.resumed); } catch (cause) { error = cause; }
      await finishVisit(claimed.job, result, error);
    }
  } finally {
    await auditCompleted().finally(() => { workerBusy = false; });
    const state = await getState();
    const pending = state.jobs.filter(job => !Recovery.terminal(job));
    if (state.paused && pending.length) {
      clearTimeout(wakeTimer);
      await chrome.alarms.clear(WATCH);
      await chrome.alarms.clear(WAKE);
    } else if (pending.length) {
      arm(Math.max(Date.now() + 1200, state.pauseUntil || 0, Math.min(...pending.map(job => job.notBefore))));
    } else {
      await chrome.alarms.clear(WATCH);
      await chrome.alarms.clear(WAKE);
      if (state.jobs.length) notify({ action: "retrievalQueueEmpty", progress: Recovery.progress(state) });
    }
  }
}

async function commitListingChanges(message) {
  return serialized(async () => {
    const stored = await chrome.storage.local.get([DETAIL_KEY, LIST_KEY]);
    const ids = new Set(stored[LIST_KEY] || []);
    const removed = new Set(message.removeIds || []);
    removed.forEach(id => ids.delete(id));
    (message.addIds || []).filter(id => /^listing_\d+$/.test(id)).forEach(id => ids.add(id));
    const order = [...new Set([...(message.order || []), ...ids])].filter(id => ids.has(id));
    const all = self.WhereRecords.apply(stored[DETAIL_KEY] || {}, message.edits, ids, removed);
    for (const id of removed) if (!ids.has(id)) delete all[id];
    const values = { ...message.other };
    if (message.edits?.length || removed.size) values[DETAIL_KEY] = all;
    if (message.order || message.addIds?.length || message.removeIds?.length) values[LIST_KEY] = order;
    await chrome.storage.local.set(values);
    return { success: true, ids: order };
  });
}

async function saveExtraction(listingId, details) {
  if (!details || !hasAnyUsefulDetails(details) || details.transientError) return;
  return serialized(async () => {
    const stored = await chrome.storage.local.get([LIST_KEY, DETAIL_KEY]);
    if (!stored[LIST_KEY]?.includes(listingId)) return;
    const all = stored[DETAIL_KEY] || {};
    const existing = Model.normalize({ ...(all[listingId] || {}) });
    if (details.isRemoved) Model.markRemoved(existing);
    else all[listingId] = mergeExtraction(existing, details, { isRefresh: false, overwriteMode: "no", nowIso: new Date().toISOString(), partial: Recovery.missing(details, existing.url).length > 0 });
    if (details.isRemoved) all[listingId] = existing;
    await chrome.storage.local.set({ [DETAIL_KEY]: all });
    notify({ action: "listingDataUpdated", listingId });
  });
}

chrome.alarms.onAlarm.addListener(alarm => { if ([WAKE, WATCH].includes(alarm.name)) wakeQueue().catch(() => arm(Date.now() + 60000)); });
queueMicrotask(async () => {
  const state = await getState();
  if (state.jobs.some(job => !Recovery.terminal(job)) && !state.paused) {
    chrome.alarms.create(WATCH, { periodInMinutes: 1 });
    wakeQueue().catch(() => arm(Date.now() + 60000));
  } else {
    const owner = (await chrome.storage.session.get(OWNER))[OWNER];
    if (owner) await closeOwned(owner);
  }
});