(function () {
  "use strict";

  const IS_EXTENSION = typeof chrome !== "undefined" && !!chrome.runtime && !!chrome.runtime.id;

  if (!IS_EXTENSION) {
    const listeners = [];
    const readLocal = key => {
      try {
        const raw = localStorage.getItem(key);
        return raw === null ? undefined : JSON.parse(raw);
      } catch (e) {
        return undefined;
      }
    };
    globalThis.chrome = {
      storage: {
        local: {
          get: (keys, cb) => {
            const list = Array.isArray(keys) ? keys : typeof keys === "string" ? [keys] : Object.keys(keys || {});
            const out = {};
            list.forEach(k => {
              const val = readLocal(k);
              if (val !== undefined) out[k] = val;
            });
            if (cb) cb(out);
            return Promise.resolve(out);
          },
          set: (obj, cb) => {
            const changes = {};
            Object.entries(obj || {}).forEach(([k, v]) => {
              try {
                localStorage.setItem(k, JSON.stringify(v));
                changes[k] = { newValue: v };
              } catch (e) {}
            });
            listeners.forEach(fn => fn(changes, "local"));
            if (cb) cb();
            return Promise.resolve();
          }
        },
        session: {
          get: () => Promise.resolve({}),
          set: () => Promise.resolve()
        },
        onChanged: {
          addListener: fn => listeners.push(fn)
        }
      },
      tabs: {
        create: ({ url }) => window.open(url, "_blank"),
        query: () => Promise.resolve([])
      },
      runtime: {
        getURL: p => `/extension/${p}`,
        sendMessage: async msg => {
          if (!msg || !msg.action) return { success: true };
          if (msg.action === "wbbTrackerGetProgress") return { success: true, progress: { running: false } };
          if (msg.action === "wbbTrackerSave") {
            const cur = readLocal("wbbTrackers") || [];
            const idx = cur.findIndex(x => x && x.id === msg.tracker.id);
            if (idx !== -1) cur[idx] = msg.tracker;
            else cur.unshift(msg.tracker);
            await globalThis.chrome.storage.local.set({ wbbTrackers: cur });
            return { success: true, tracker: msg.tracker };
          }
          if (msg.action === "wbbTrackerDelete") {
            const cur = (readLocal("wbbTrackers") || []).filter(x => x && x.id !== msg.trackerId);
            const items = (readLocal("wbbTrackerItems") || []).filter(x => x && x.trackerId !== msg.trackerId);
            await globalThis.chrome.storage.local.set({ wbbTrackers: cur, wbbTrackerItems: items });
            return { success: true };
          }
          if (msg.action === "wbbTrackerToggle") {
            const cur = (readLocal("wbbTrackers") || []).map(x => (x && x.id === msg.trackerId ? Object.assign({}, x, { enabled: msg.enabled }) : x));
            await globalThis.chrome.storage.local.set({ wbbTrackers: cur });
            return { success: true };
          }
          if (msg.action === "wbbTrackerReset") {
            const cur = (readLocal("wbbTrackers") || []).map(x =>
              x && x.id === msg.trackerId ? Object.assign({}, x, { known: {}, baselineDone: false, lastCheckedAt: null }) : x
            );
            const items = (readLocal("wbbTrackerItems") || []).filter(x => x && x.trackerId !== msg.trackerId);
            await globalThis.chrome.storage.local.set({ wbbTrackers: cur, wbbTrackerItems: items });
            return { success: true };
          }
          if (msg.action === "wbbTrackerItemsAction") {
            let items = readLocal("wbbTrackerItems") || [];
            if (msg.subAction === "markRead") items = items.map(i => (i.id === msg.itemId ? Object.assign({}, i, { unread: false }) : i));
            if (msg.subAction === "markAllRead") items = items.map(i => Object.assign({}, i, { unread: false }));
            if (msg.subAction === "dismiss") items = items.filter(i => i.id !== msg.itemId);
            if (msg.subAction === "removeListing") items = items.filter(i => i.listingId !== msg.listingId);
            await globalThis.chrome.storage.local.set({ wbbTrackerItems: items });
            return { success: true };
          }
          if (msg.action === "wbbTrackerClearLogs") {
            await globalThis.chrome.storage.local.set({ wbbTrackerLogs: [] });
            return { success: true };
          }
          if (msg.action === "commitListingChanges") {
            const ids = new Set(readLocal("airbxbShortlisted") || []);
            (msg.removeIds || []).forEach(id => ids.delete(id));
            (msg.addIds || []).forEach(id => ids.add(id));
            const details = readLocal("airbxbShortlistDetails") || {};
            (msg.edits || []).forEach(e => {
              if (e.path && e.path.length === 1) details[e.path[0]] = e.value;
            });
            await globalThis.chrome.storage.local.set({ airbxbShortlisted: Array.from(ids), airbxbShortlistDetails: details });
            return { success: true, ids: Array.from(ids) };
          }
          if (msg.action === "wbbTrackerRun" || msg.action === "wbbTrackerTest") {
            return {
              success: false,
              error: "Direct Airbnb background fetching requires loading the extension in Chrome."
            };
          }
          return { success: true };
        },
        onMessage: { addListener: () => {} }
      }
    };
  }

  const TModel = window.WhereTrackerModel;
  const Model = window.WhereModel;
  const History = window.WhereHistory;
  const DatePicker = window.WhereDatePicker;
  const MapKit = window.WhereMapKit;
  const MapAttrib = window.WhereMapAttribution;
  const KEYS = TModel.STORAGE_KEYS;

  if (window.maplibregl && typeof window.maplibregl.setWorkerUrl === "function") {
    const workerUrl =
      IS_EXTENSION && typeof chrome.runtime.getURL === "function"
        ? chrome.runtime.getURL("lib/maplibre-gl-csp-worker.js")
        : "../lib/maplibre-gl-csp-worker.js";
    window.maplibregl.setWorkerUrl(workerUrl);
  }

  const $ = id => document.getElementById(id);
  const esc = s =>
    String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let trackers = [];
  let items = [];
  let logs = [];
  let meta = { lastCheckedAt: null, badgeCount: 0 };
  let progress = { running: false };
  let blockedSet = new Set();
  let shortlistedSet = new Set();
  let shortlistDetails = {};
  let viewerSettings = {};
  let glowColor = "#ff8c00";

  let activeStatusTab = "all";
  let activeTrackerFilter = "all";
  let unreadOnly = false;
  let sortMode = "newest";
  let logFilterLevel = "all";
  const carouselIndex = new Map();

  let editingTrackerId = null;
  let editorExtraParams = [];
  let editorOrigin = "https://www.airbnb.com";
  let editorSearchPath = "/s/homes";
  let editorUrlBounds = null;
  let editorCheckin = "";
  let editorCheckout = "";
  let editorGuests = { adults: 2, children: 0, infants: 0, pets: 0 };
  let editorRoomTypes = [];
  let editorPropTypes = [];
  let editorPriceMode = "total";
  let editorAreas = [];

  let mapInstance = null;
  let mapReady = false;
  let mapAttribControl = null;
  let drawTool = "pan";
  let dragState = null;
  let placeSearchTimer = null;

  function applyAccentColor(color) {
    glowColor = color || "#ff8c00";
    document.documentElement.style.setProperty("--trk-accent", glowColor);
  }

  function clearExtensionBadgeNow() {
    chrome.runtime.sendMessage({ action: "wbbTrackerPageOpened" }).catch(() => {});
  }

  function populateCurrencyOptions() {
    const sel = $("fCurrency");
    if (!sel) return;
    sel.innerHTML = TModel.CURRENCY_OPTIONS.map(opt => `<option value="${esc(opt.code)}">${esc(opt.label)}</option>`).join("");
  }

  function showConfirm(title, message, confirmLabel, danger, onConfirm) {
    const modal = $("confirmModal");
    $("confirmTitle").textContent = title || "Confirm action";
    $("confirmMessage").textContent = message || "Are you sure?";
    const acceptBtn = $("acceptConfirmBtn");
    acceptBtn.textContent = confirmLabel || "Confirm";
    acceptBtn.className = danger ? "trk-btn trk-btn-danger-outline" : "trk-btn trk-btn-primary";
    modal.hidden = false;

    const cleanup = () => {
      modal.hidden = true;
      acceptBtn.onclick = null;
      $("cancelConfirmBtn").onclick = null;
      $("closeConfirmBtn").onclick = null;
    };

    acceptBtn.onclick = () => {
      cleanup();
      if (onConfirm) onConfirm();
    };
    $("cancelConfirmBtn").onclick = cleanup;
    $("closeConfirmBtn").onclick = cleanup;
  }

  function renderHeaderAndProgress() {
    const lastEl = $("lastCheckValue");
    let latest = meta && meta.lastCheckedAt ? Date.parse(meta.lastCheckedAt) : 0;
    for (const t of trackers) {
      const ms = t && t.lastCheckedAt ? Date.parse(t.lastCheckedAt) : 0;
      if (ms > latest) latest = ms;
    }
    if (lastEl) {
      lastEl.textContent = latest > 0 ? TModel.formatRelativeTime(latest) : "Never";
      $("lastCheckPill").title =
        latest > 0 ? `Last background check: ${new Date(latest).toLocaleString()}` : "No background checks have run yet";
    }

    const recentErr = logs.length > 0 && logs[0] && logs[0].level === "error";
    const errDot = $("logErrorDot");
    if (errDot) errDot.hidden = !recentErr;

    const banner = $("progressBanner");
    const checkAllBtn = $("checkAllBtn");
    const checkAllLabel = $("checkAllBtnLabel");
    if (progress && progress.running) {
      banner.hidden = false;
      const trkPart =
        progress.trackerTotal > 1
          ? `${progress.trackerName || "Tracker"} (${progress.trackerIndex || 1} of ${progress.trackerTotal})`
          : progress.trackerName || "Tracker";
      $("progTrackerName").textContent = `Tracker: ${trkPart}`;
      const areaPart =
        progress.areaTotal > 1
          ? `Area: ${progress.areaLabel || "Search area"} (${progress.areaIndex || 1} of ${progress.areaTotal})`
          : `Area: ${progress.areaLabel || "Search area"}`;
      $("progAreaLabel").textContent = areaPart;
      $("progPageLabel").textContent = `Page ${progress.page || 1} of ${progress.maxPages || 15}`;
      if (progress.phase === "pausing") {
        const sec = ((Number(progress.pauseMs) || 3000) / 1000).toFixed(1);
        $("progPhaseLabel").textContent = `Pausing ${sec}s before requesting the next page...`;
      } else {
        $("progPhaseLabel").textContent = "Fetching search HTML and parsing embedded listing JSON...";
      }
      const pages = Number(progress.pagesScanned) || 0;
      const scanned = Number(progress.propertiesScanned) || 0;
      const matched = Number(progress.matchedCount) || 0;
      $("progMetrics").textContent = `${pages} ${pages === 1 ? "page" : "pages"} · ${scanned} scanned · ${matched} matched`;
      if (checkAllBtn) checkAllBtn.disabled = true;
      if (checkAllLabel) checkAllLabel.textContent = "Checking...";
    } else {
      banner.hidden = true;
      if (checkAllBtn) checkAllBtn.disabled = trackers.length === 0;
      if (checkAllLabel) checkAllLabel.textContent = "Check all";
    }
  }

  function formatWatchPill(t) {
    const parts = [];
    if (t.watchNew) parts.push("New");
    if (t.watchAvailable) parts.push("Cancellations");
    if (t.watchPriceDrop) parts.push(`Price drops (-${t.priceDropPercent || 15}%)`);
    return parts.length ? parts.join(" + ") : "Paused alerts";
  }

  function formatPricePill(t) {
    if (t.priceMin == null && t.priceMax == null) {
      return t.priceMode === "night" ? "Any price / night" : "Any total price";
    }
    const cur = t.currency || "";
    const minPart = t.priceMin != null ? t.priceMin.toLocaleString("en-US") : "0";
    const maxPart = t.priceMax != null ? t.priceMax.toLocaleString("en-US") : "max";
    const modeLabel = t.priceMode === "night" ? "/ night" : "total";
    return `${cur ? `${cur} ` : ""}${minPart}-${maxPart} ${modeLabel}`;
  }

  function renderSidebar() {
    $("trackedSearchesCount").textContent = String(trackers.length);
    const filterSel = $("filterTrackerSelect");
    if (filterSel) {
      const prev = filterSel.value || activeTrackerFilter;
      filterSel.innerHTML =
        `<option value="all">All trackers</option>` +
        trackers.map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("");
      if ([...filterSel.options].some(o => o.value === prev)) {
        filterSel.value = prev;
      } else {
        activeTrackerFilter = "all";
        filterSel.value = "all";
      }
    }

    const listEl = $("trackerList");
    if (trackers.length === 0) {
      listEl.innerHTML = `
        <div class="trk-empty-sidebar">
            <p style="margin:0 0 10px;">No tracked searches yet. Add an Airbnb search URL or draw custom neighbourhood areas on the map.</p>
            <button type="button" class="trk-btn trk-btn-primary trk-btn-small" id="emptySidebarNewBtn">+ New tracker</button>
        </div>
      `;
      const btn = $("emptySidebarNewBtn");
      if (btn) btn.addEventListener("click", () => openEditor(null));
      return;
    }

    listEl.innerHTML = trackers
      .map(raw => {
        const t = TModel.normalizeTracker(raw);
        const areaCount = t.areas.length;
        const areaTag = areaCount === 0 ? "URL area" : `${areaCount} ${areaCount === 1 ? "area" : "areas"}`;
        const stayTag = TModel.formatStaySummary(t.checkin, t.checkout);
        const guestTag = TModel.formatGuestsSummary(t);
        const priceTag = formatPricePill(t);
        const watchTag = formatWatchPill(t);
        const freqTag = TModel.formatInterval(t);
        const windowTag = t.windowEnabled ? `${t.windowStart}-${t.windowEnd}` : "Any hour";
        const queries = TModel.buildQueryPlan(t).length;
        const trackedCount = Object.keys(t.known || {}).length;
        const lastStr = t.lastCheckedAt ? TModel.formatRelativeTime(t.lastCheckedAt) : "Never";
        const busy = !!(progress && progress.running);

        return `
          <div class="trk-search-card${t.enabled ? "" : " is-paused"}" data-tracker-id="${esc(t.id)}">
              <div class="trk-search-top">
                  <span class="trk-search-name" title="${esc(t.name)}">${esc(t.name)}</span>
                  <label class="trk-switch" title="${t.enabled ? "Pause automatic checks" : "Enable automatic checks"}">
                      <input type="checkbox" class="js-toggle-tracker" data-id="${esc(t.id)}" ${t.enabled ? "checked" : ""}>
                      <span class="trk-switch-slider"></span>
                  </label>
              </div>
              <div class="trk-tags-wrap">
                  <span class="trk-tag">${esc(areaTag)}</span>
                  <span class="trk-tag">${esc(stayTag)}</span>
                  <span class="trk-tag">${esc(guestTag)}</span>
                  <span class="trk-tag">${esc(priceTag)}</span>
                  <span class="trk-tag">${esc(watchTag)}</span>
                  <span class="trk-tag">${esc(freqTag)}</span>
                  <span class="trk-tag">${esc(windowTag)}</span>
                  <span class="trk-tag">Direct Fetch</span>
                  <span class="trk-tag trk-tag-green">${queries} ${queries === 1 ? "req/check" : "reqs/check"}</span>
              </div>
              <div class="trk-search-meta">
                  <span>Last: <strong>${esc(lastStr)}</strong></span>
                  <span>${trackedCount.toLocaleString("en-US")} tracked</span>
              </div>
              ${t.lastStatus === "error" && t.lastError ? `<div class="trk-search-error">${esc(t.lastError)}</div>` : ""}
              <div class="trk-card-actions">
                  <button type="button" class="trk-card-btn trk-card-btn-primary js-check-one" data-id="${esc(t.id)}" ${busy ? "disabled" : ""}>Check now</button>
                  <button type="button" class="trk-card-btn js-edit-one" data-id="${esc(t.id)}">Edit</button>
                  <button type="button" class="trk-card-btn js-test-one" data-id="${esc(t.id)}" ${busy ? "disabled" : ""}>Test</button>
                  <button type="button" class="trk-card-btn js-reset-one" data-id="${esc(t.id)}" ${busy ? "disabled" : ""}>Reset</button>
                  <button type="button" class="trk-card-btn trk-card-btn-danger js-delete-one" data-id="${esc(t.id)}">Delete</button>
              </div>
          </div>
        `;
      })
      .join("");
  }

  function visibleBaseItems() {
    return items.filter(it => {
      if (!it || it.dismissed) return false;
      if (blockedSet.has(it.listingId)) return false;
      if (activeTrackerFilter !== "all" && it.trackerId !== activeTrackerFilter) return false;
      if (unreadOnly && !it.unread) return false;
      return true;
    });
  }

  function sortItemsList(list) {
    const arr = list.slice();
    const numPrice = it => {
      const p = it.priceMode === "night" ? it.nightlyPrice ?? it.totalPrice : it.totalPrice ?? it.nightlyPrice;
      return p != null && isFinite(p) ? p : null;
    };
    arr.sort((a, b) => {
      if (sortMode === "price_asc") {
        const pa = numPrice(a);
        const pb = numPrice(b);
        if (pa == null && pb == null) return 0;
        if (pa == null) return 1;
        if (pb == null) return -1;
        return pa - pb;
      }
      if (sortMode === "price_desc") {
        const pa = numPrice(a);
        const pb = numPrice(b);
        if (pa == null && pb == null) return 0;
        if (pa == null) return 1;
        if (pb == null) return -1;
        return pb - pa;
      }
      if (sortMode === "rating_desc") {
        const ra = a.rating != null ? a.rating : -1;
        const rb = b.rating != null ? b.rating : -1;
        if (rb !== ra) return rb - ra;
        return (b.reviewCount || 0) - (a.reviewCount || 0);
      }
      if (sortMode === "drop_desc") {
        return (b.dropPercent || 0) - (a.dropPercent || 0);
      }
      return (Date.parse(b.foundAt) || 0) - (Date.parse(a.foundAt) || 0);
    });
    return arr;
  }

  function statusPillInfo(it) {
    if (it.kind === "new") {
      return { cls: "is-new", label: "New property" };
    }
    if (it.kind === "price_drop") {
      return {
        cls: "is-price-drop",
        label: it.dropPercent ? `Price drop -${it.dropPercent}%` : "Price drop"
      };
    }
    return { cls: "is-cancellation", label: "Cancellation" };
  }

  function ratingLabelOf(it) {
    if (it.isNewListing && !it.rating) return "★ New";
    if (it.rating != null && isFinite(it.rating)) {
      const r = Number(it.rating).toFixed(2);
      return it.reviewCount != null ? `★ ${r} (${it.reviewCount})` : `★ ${r}`;
    }
    return "";
  }

  function priceMarkupOf(it) {
    const stayText = it.checkin && it.checkout ? TModel.formatStaySummary(it.checkin, it.checkout) : "";
    if (it.priceMode === "night") {
      const main = it.nightlyFormatted || it.totalFormatted || "Check price";
      const extra = [];
      if (it.nightlyFormatted) extra.push("per night");
      if (it.totalFormatted && it.nightlyFormatted && it.totalFormatted !== it.nightlyFormatted) {
        extra.push(`${it.totalFormatted} total`);
      }
      if (stayText) extra.push(stayText);
      return `<strong>${esc(main)}</strong>${extra.length ? ` <span>${esc(extra.join(" · "))}</span>` : ""}`;
    }
    const main = it.totalFormatted || it.nightlyFormatted || "Check price";
    const extra = [];
    if (stayText) extra.push(stayText);
    else if (it.nightlyFormatted && main === it.nightlyFormatted) extra.push("per night");
    return `<strong>${esc(main)}</strong>${extra.length ? ` <span>${esc(extra.join(" · "))}</span>` : ""}`;
  }

  function renderFeed() {
    const base = visibleBaseItems();
    const counts = {
      all: base.length,
      new: base.filter(i => i.kind === "new").length,
      cancellation: base.filter(i => i.kind === "cancellation").length,
      price_drop: base.filter(i => i.kind === "price_drop").length
    };
    $("countAll").textContent = String(counts.all);
    $("countNew").textContent = String(counts.new);
    $("countCancellation").textContent = String(counts.cancellation);
    $("countPriceDrop").textContent = String(counts.price_drop);

    const filtered = activeStatusTab === "all" ? base : base.filter(i => i.kind === activeStatusTab);
    const sorted = sortItemsList(filtered);
    const grid = $("propertyGrid");

    if (sorted.length === 0) {
      const hasTrackers = trackers.length > 0;
      const anyChecked = trackers.some(t => !!t.lastCheckedAt);
      grid.innerHTML = `
        <div class="trk-empty-state">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#a1a1aa" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
                <polyline points="9 22 9 12 15 12 15 22"></polyline>
            </svg>
            <h3>${!hasTrackers ? "Start tracking an Airbnb search" : !anyChecked ? "Ready for your first baseline check" : "No matching alerts in this view"}</h3>
            <p>${
              !hasTrackers
                ? "Click New tracker in the top right, paste an Airbnb search URL or draw multiple neighbourhoods on the map, and WhereB&B will monitor them in the background."
                : !anyChecked
                ? "Run Check now to record the initial set of available properties. Any newly listed properties, cancellations, or price drops found in later checks will appear here as tiles."
                : "New listings, cancellations, and price drops that match your filters will appear here automatically."
            }</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = sorted
      .map(it => {
        const pics = Array.isArray(it.images) && it.images.length > 0 ? it.images : it.imageUrl ? [it.imageUrl] : [];
        const curIdx = pics.length > 0 ? (carouselIndex.get(it.id) || 0) % pics.length : 0;
        const activeImg = pics[curIdx] || "";
        const pill = statusPillInfo(it);
        const isShortlisted = shortlistedSet.has(it.listingId);
        const ratingStr = ratingLabelOf(it);
        const subParts = [it.areaName, it.subtitle].filter(Boolean);
        const subText = subParts.join(" / ");

        const dotsHtml =
          pics.length > 1
            ? `<div class="trk-carousel-dots">${pics
                .map((_, idx) => `<span class="trk-carousel-dot${idx === curIdx ? " active" : ""}"></span>`)
                .join("")}</div>`
            : "";

        const navHtml =
          pics.length > 1
            ? `
              <button type="button" class="trk-carousel-nav trk-carousel-prev js-pic-nav" data-id="${esc(it.id)}" data-dir="-1" aria-label="Previous photo">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
              </button>
              <button type="button" class="trk-carousel-nav trk-carousel-next js-pic-nav" data-id="${esc(it.id)}" data-dir="1" aria-label="Next photo">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
              </button>
            `
            : "";

        const shortlistIcon = isShortlisted
          ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
          : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`;

        return `
          <article class="trk-tile${isShortlisted ? " is-shortlisted" : ""}" data-item-id="${esc(it.id)}" data-listing-id="${esc(it.listingId)}">
              <div class="trk-tile-media">
                  <div class="trk-status-pill ${pill.cls}">
                      <span class="trk-status-dot"></span>
                      <span>${esc(pill.label)}</span>
                  </div>
                  <div class="trk-tile-actions">
                      <button type="button" class="trk-circle-btn js-shortlist-item${isShortlisted ? " is-shortlisted" : ""}" data-id="${esc(it.id)}" title="${isShortlisted ? "Shortlisted in WhereB&B (click to remove)" : "Add to WhereB&B shortlist"}">
                          ${shortlistIcon}
                      </button>
                      <button type="button" class="trk-circle-btn js-block-item" data-id="${esc(it.id)}" title="Hide and block this property on Airbnb and in the tracker">
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path>
                              <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path>
                              <line x1="1" y1="1" x2="23" y2="23"></line>
                          </svg>
                      </button>
                      <button type="button" class="trk-circle-btn js-dismiss-item" data-id="${esc(it.id)}" title="Dismiss from list">
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round">
                              <line x1="6" y1="6" x2="18" y2="18"></line>
                              <line x1="18" y1="6" x2="6" y2="18"></line>
                          </svg>
                      </button>
                  </div>
                  ${navHtml}
                  ${dotsHtml}
                  <a class="trk-tile-link-img js-open-listing" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer" data-id="${esc(it.id)}">
                      ${
                        activeImg
                          ? `<img class="trk-tile-img" src="${esc(activeImg)}" alt="${esc(it.title)}" loading="lazy">`
                          : `<div class="trk-tile-placeholder">No photo available</div>`
                      }
                  </a>
              </div>
              <a class="trk-tile-body js-open-listing" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer" data-id="${esc(it.id)}">
                  <div class="trk-tile-row1">
                      <div class="trk-tile-title-wrap">
                          ${it.unread ? '<span class="trk-unread-dot" title="Unread"></span>' : ""}
                          <span class="trk-tile-title" title="${esc(it.title)}">${esc(it.title)}</span>
                      </div>
                      ${ratingStr ? `<span class="trk-tile-rating">${esc(ratingStr)}</span>` : ""}
                  </div>
                  ${subText ? `<div class="trk-tile-sub" title="${esc(subText)}">${esc(subText)}</div>` : ""}
                  <div class="trk-tile-reason" title="${esc(it.reason || "")}">${esc(it.reason || "")}</div>
                  <div class="trk-tile-price-row">${priceMarkupOf(it)}</div>
              </a>
          </article>
        `;
      })
      .join("");
  }

  async function handleToggleShortlist(item) {
    if (!item) return;
    const id = item.listingId;
    if (shortlistedSet.has(id)) {
      shortlistedSet.delete(id);
      renderFeed();
      await chrome.runtime.sendMessage({ action: "commitListingChanges", removeIds: [id] });
      return;
    }

    const prev = shortlistDetails[id] || null;
    const period = item.checkin && item.checkout ? { checkin: item.checkin, checkout: item.checkout } : null;
    const record = Object.assign({}, prev || {}, {
      addedAt: new Date().toISOString(),
      url: item.url,
      title: item.subtitle || item.title || "",
      bookingPeriod: period,
      images: Array.isArray(item.images) && item.images.length ? item.images.slice() : prev && prev.images ? prev.images : [],
      imageUrl: item.imageUrl || (prev && prev.imageUrl) || null,
      rating: item.rating != null ? item.rating : prev ? prev.rating : null,
      reviewCount: item.reviewCount != null ? item.reviewCount : prev ? prev.reviewCount : null,
      position: item.position || (prev && prev.position) || undefined,
      needsRefresh: true,
      priceTracker: prev && prev.priceTracker ? prev.priceTracker : null,
      price: null,
      priceAmount: null,
      priceStatus: "pending"
    });
    if (!record.position) delete record.position;
    Model.normalize(record);
    if (item.totalFormatted) {
      Model.recordPrice(record, item.totalFormatted, period, { force: true });
    }

    shortlistedSet.add(id);
    shortlistDetails[id] = record;
    renderFeed();

    await chrome.runtime.sendMessage({
      action: "commitListingChanges",
      addIds: [id],
      edits: [{ path: [id], value: record }]
    });

    if (viewerSettings && viewerSettings.autoRetrieve && item.url) {
      chrome.runtime.sendMessage({ action: "openHiddenTabForExtraction", listingId: id, url: item.url }).catch(() => {});
    }
  }

  async function handleBlockListing(item) {
    if (!item) return;
    const id = item.listingId;
    const stored = await chrome.storage.local.get(["airbxbBlocked", "airbxbBlockedMeta"]);
    const bList = new Set(Array.isArray(stored.airbxbBlocked) ? stored.airbxbBlocked : []);
    const bMeta = Object.assign({}, stored.airbxbBlockedMeta || {});
    bList.add(id);
    const period = item.checkin && item.checkout ? { checkin: item.checkin, checkout: item.checkout } : null;
    bMeta[id] = History ? History.hiddenEntry(Date.now(), period, "tracker") : { at: Date.now() };
    blockedSet = bList;
    await chrome.storage.local.set({
      airbxbBlocked: Array.from(bList),
      airbxbBlockedMeta: bMeta
    });
    await chrome.runtime.sendMessage({
      action: "wbbTrackerItemsAction",
      subAction: "removeListing",
      listingId: id
    });
    renderFeed();
  }

  function renderLogs() {
    const container = $("logsList");
    if (!container) return;
    const filtered = logFilterLevel === "all" ? logs : logs.filter(l => l && l.level === logFilterLevel);
    if (filtered.length === 0) {
      container.innerHTML = `<div class="trk-empty-inline">No log entries recorded yet.</div>`;
      return;
    }
    container.innerHTML = filtered
      .map(l => {
        const badgeLabel = l.level === "success" ? "Found" : l.level === "error" ? "Error" : l.level === "warn" ? "Stopped" : "Run";
        const when = l.at ? new Date(l.at).toLocaleString() : "";
        const stats = [];
        if (l.pagesScanned) stats.push(`${l.pagesScanned} ${l.pagesScanned === 1 ? "page" : "pages"}`);
        if (l.propertiesScanned) stats.push(`${l.propertiesScanned} scanned`);
        if (l.matchedCount != null && l.pagesScanned) stats.push(`${l.matchedCount} matched`);
        if (l.newFoundCount > 0) stats.push(`${l.newFoundCount} new`);
        if (l.subdivisions > 0) stats.push(`${l.subdivisions} area ${l.subdivisions === 1 ? "split" : "splits"}`);
        if (l.durationMs > 0) stats.push(`${(l.durationMs / 1000).toFixed(1)}s`);

        const detailsHtml =
          Array.isArray(l.details) && l.details.length > 0
            ? `<details class="trk-log-details">
                   <summary>Page details (${l.details.length})</summary>
                   <ul>${l.details.map(d => `<li>${esc(d)}</li>`).join("")}</ul>
               </details>`
            : "";

        return `
          <div class="trk-log-entry">
              <div class="trk-log-top">
                  <div class="trk-log-badges">
                      <span class="trk-log-badge is-${esc(l.level || "info")}">${esc(badgeLabel)}</span>
                      ${l.trackerName ? `<strong>${esc(l.trackerName)}</strong>` : ""}
                  </div>
                  <span class="trk-log-time">${esc(when)}</span>
              </div>
              <div class="trk-log-summary">${esc(l.summary || "")}</div>
              ${stats.length ? `<div class="trk-log-stats">${stats.map(s => `<span class="trk-tag">${esc(s)}</span>`).join("")}</div>` : ""}
              ${detailsHtml}
          </div>
        `;
      })
      .join("");
  }

  function renderLabResult(res, label) {
    const out = $("labTestOutput");
    if (!out) return;
    if (!res || !res.success) {
      out.innerHTML = `<div class="trk-search-error" style="margin:0;">${esc((res && res.error) || "Test request failed.")}</div>`;
      return;
    }
    const sample = Array.isArray(res.sample) ? res.sample : [];
    const details = Array.isArray(res.details) ? res.details : [];
    out.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px;">
          <strong>${esc(label || "Diagnostic check")}</strong>
          <span class="trk-tag">${res.pagesScanned || 1} page</span>
          <span class="trk-tag">${res.propertiesScanned || 0} raw listings</span>
          <span class="trk-tag trk-tag-green">${res.matchedCount || 0} exact matches</span>
          ${res.shortlistSynced ? `<span class="trk-tag">${res.shortlistSynced} shortlist prices updated</span>` : ""}
      </div>
      ${details.length ? `<div style="font-size:12px;color:#52525b;margin-bottom:10px;">${details.map(esc).join("<br>")}</div>` : ""}
      ${
        sample.length > 0
          ? `<div class="trk-lab-sample-grid">
              ${sample
                .map(
                  s => `
                  <a class="trk-lab-card" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">
                      <div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(s.title)}</div>
                      <div style="color:#71717a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(s.subtitle || s.areaName || "")}</div>
                      <div style="display:flex;justify-content:space-between;margin-top:auto;padding-top:4px;">
                          <strong>${esc(s.price || "Check price")}</strong>
                          <span>${s.isNewListing && !s.rating ? "★ New" : s.rating ? `★ ${Number(s.rating).toFixed(2)}` : ""}</span>
                      </div>
                  </a>
                `
                )
                .join("")}
            </div>`
          : `<div class="trk-empty-inline">0 matching properties returned on page 1.</div>`
      }
    `;
  }

  function syncDatesLabel() {
    const lbl = $("fDatesLabel");
    const clr = $("fDatesClearBtn");
    if (editorCheckin && editorCheckout) {
      lbl.textContent = TModel.formatStaySummary(editorCheckin, editorCheckout);
      clr.hidden = false;
    } else {
      lbl.textContent = "Add dates";
      clr.hidden = true;
    }
    const watchAvail = $("fWatchAvailable").checked;
    $("datesNeededCallout").hidden = !watchAvail || !!(editorCheckin && editorCheckout);
  }

  function syncGuestValues() {
    $("valAdults").textContent = String(editorGuests.adults);
    $("valChildren").textContent = String(editorGuests.children);
    $("valInfants").textContent = String(editorGuests.infants);
    $("valPets").textContent = String(editorGuests.pets);
  }

  function syncChipGroups() {
    document.querySelectorAll("#roomTypeChips .trk-chip").forEach(btn => {
      const val = btn.dataset.room;
      btn.classList.toggle("active", val === "any" ? editorRoomTypes.length === 0 : editorRoomTypes.includes(val));
    });
    document.querySelectorAll("#propTypeChips .trk-chip").forEach(btn => {
      const val = btn.dataset.prop;
      btn.classList.toggle("active", val === "any" ? editorPropTypes.length === 0 : editorPropTypes.includes(val));
    });
    document.querySelectorAll("#priceModeToggle button").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.pmode === editorPriceMode);
    });
  }

  function setImportStatus(text, isError) {
    const el = $("importStatusNote");
    if (!text) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.hidden = false;
    el.textContent = text;
    el.classList.toggle("is-error", !!isError);
  }

  function ensureEditorMap() {
    if (mapInstance) {
      setTimeout(() => {
        mapInstance.resize();
        syncMapAreasSource();
      }, 60);
      return;
    }
    const container = $("editorMap");
    if (!container || !window.maplibregl) return;
    const styleUrl = "https://tiles.openfreemap.org/styles/liberty";
    mapInstance = MapKit
      ? MapKit.createMap(
          {
            container,
            center: [-9.1393, 38.7223],
            zoom: 11.4,
            attributionControl: false,
            dragRotate: false,
            pitchWithRotate: false
          },
          styleUrl
        )
      : new window.maplibregl.Map({
          container,
          style: styleUrl,
          center: [-9.1393, 38.7223],
          zoom: 11.4,
          attributionControl: false
        });

    if (MapAttrib) {
      mapAttribControl = MapAttrib.create();
      mapAttribControl.update(["openfreemap", "osm"]);
      $("mapStage").appendChild(mapAttribControl.el);
    }

    mapInstance.on("load", () => {
      mapReady = true;
      installMapAreaLayers();
      syncMapAreasSource();
      fitMapToEditorAreas();
    });
  }

  function installMapAreaLayers() {
    if (!mapInstance || !mapReady) return;
    if (!mapInstance.getSource("wbb-trk-areas")) {
      mapInstance.addSource("wbb-trk-areas", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] }
      });
    }
    if (!mapInstance.getLayer("wbb-trk-areas-fill")) {
      mapInstance.addLayer({
        id: "wbb-trk-areas-fill",
        type: "fill",
        source: "wbb-trk-areas",
        filter: ["==", ["get", "kind"], "area"],
        paint: {
          "fill-color": ["get", "color"],
          "fill-opacity": 0.22
        }
      });
    }
    if (!mapInstance.getLayer("wbb-trk-areas-line")) {
      mapInstance.addLayer({
        id: "wbb-trk-areas-line",
        type: "line",
        source: "wbb-trk-areas",
        filter: ["==", ["get", "kind"], "area"],
        paint: {
          "line-color": ["get", "color"],
          "line-width": 2.4
        }
      });
    }
    if (!mapInstance.getLayer("wbb-trk-sub-line")) {
      mapInstance.addLayer({
        id: "wbb-trk-sub-line",
        type: "line",
        source: "wbb-trk-areas",
        filter: ["==", ["get", "kind"], "sub"],
        paint: {
          "line-color": ["get", "color"],
          "line-width": 1.2,
          "line-dasharray": [3, 3],
          "line-opacity": 0.7
        }
      });
    }
  }

  function syncMapAreasSource() {
    renderAreaChipsAndSummary();
    if (!mapInstance || !mapReady) return;
    installMapAreaLayers();
    const src = mapInstance.getSource("wbb-trk-areas");
    if (!src) return;
    const features = [];
    for (const area of editorAreas) {
      if (!Array.isArray(area.points) || area.points.length < 3) continue;
      const ring = area.points.slice();
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) {
        ring.push([first[0], first[1]]);
      }
      features.push({
        type: "Feature",
        properties: { id: area.id, color: area.color, kind: "area" },
        geometry: { type: "Polygon", coordinates: [ring] }
      });
      if (Array.isArray(area.learnedSubBoxes) && area.learnedSubBoxes.length > 1) {
        area.learnedSubBoxes.forEach(sub => {
          features.push({
            type: "Feature",
            properties: { id: area.id, color: area.color, kind: "sub" },
            geometry: { type: "Polygon", coordinates: [TModel.boundsToRing(sub)] }
          });
        });
      }
    }
    src.setData({ type: "FeatureCollection", features });
  }

  function fitMapToBounds(bounds) {
    if (!mapInstance || !bounds) return;
    try {
      mapInstance.fitBounds(
        [
          [bounds.swLng, bounds.swLat],
          [bounds.neLng, bounds.neLat]
        ],
        { padding: 48, duration: 550, maxZoom: 14.5 }
      );
    } catch (e) {}
  }

  function fitMapToEditorAreas() {
    if (!mapInstance) return;
    if (editorAreas.length > 0) {
      let swLat = Infinity;
      let neLat = -Infinity;
      let swLng = Infinity;
      let neLng = -Infinity;
      editorAreas.forEach(a => {
        if (!a.bounds) return;
        if (a.bounds.swLat < swLat) swLat = a.bounds.swLat;
        if (a.bounds.neLat > neLat) neLat = a.bounds.neLat;
        if (a.bounds.swLng < swLng) swLng = a.bounds.swLng;
        if (a.bounds.neLng > neLng) neLng = a.bounds.neLng;
      });
      const union = TModel.normalizeBounds({ neLat, neLng, swLat, swLng });
      if (union) fitMapToBounds(union);
    } else if (editorUrlBounds) {
      fitMapToBounds(editorUrlBounds);
    }
  }

  function setDrawTool(mode) {
    drawTool = mode;
    document.querySelectorAll(".trk-draw-tools .trk-tool-btn").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.tool === mode);
    });
    const stage = $("mapStage");
    const hint = $("mapDrawHint");
    const isDrawingMode = mode === "rectangle" || mode === "freeform";
    stage.classList.toggle("is-drawing", isDrawingMode);
    if (isDrawingMode) {
      const nextColor = TModel.AREA_COLORS[editorAreas.length % TModel.AREA_COLORS.length];
      const pathEl = $("drawPreviewPath");
      pathEl.style.stroke = nextColor;
      pathEl.style.fill = `${nextColor}2e`;
      hint.hidden = false;
      hint.textContent =
        mode === "freeform"
          ? "Hold the mouse button and draw around a neighbourhood"
          : "Click and drag to draw a rectangular search area";
    } else {
      hint.hidden = true;
      $("drawPreviewPath").setAttribute("d", "");
    }
  }

  function simplifyRing(points, maxVerts) {
    if (points.length <= maxVerts) return points;
    const step = Math.ceil(points.length / maxVerts);
    const out = [];
    for (let i = 0; i < points.length; i += step) {
      out.push(points[i]);
    }
    return out;
  }

  function renderAreaChipsAndSummary() {
    const summaryEl = $("areasQuerySummary");
    const chipsEl = $("areasChipsList");
    const draft = collectDraftTracker();
    const queries = TModel.buildQueryPlan(draft);

    if (editorAreas.length === 0) {
      summaryEl.textContent = editorUrlBounds
        ? "Using map area imported from URL (1 query per check). Draw on the map to customize."
        : "No map areas drawn yet. Draw one or more freeform or rectangle areas, or track using the search URL.";
      chipsEl.innerHTML = "";
      return;
    }

    const aCount = editorAreas.length;
    const qCount = queries.length;
    summaryEl.textContent = `${aCount} ${aCount === 1 ? "area" : "areas"}, ${qCount} query ${qCount === 1 ? "box" : "boxes"}. ${qCount} ${qCount === 1 ? "query" : "queries"} per check.`;

    chipsEl.innerHTML = editorAreas
      .map(
        a => `
        <div class="trk-area-chip" data-area-id="${esc(a.id)}">
            <span class="trk-area-swatch" style="background:${esc(a.color)};"></span>
            <input type="text" class="trk-area-name-input js-area-name" data-id="${esc(a.id)}" value="${esc(a.name)}" aria-label="Area name">
            <span class="trk-area-meta">${a.type === "freeform" ? "Freeform" : "Rectangle"}, ${esc(TModel.formatAreaKm2(a.areaKm2))}</span>
            <button type="button" class="trk-area-icon-btn js-focus-area" data-id="${esc(a.id)}" title="Zoom to area">&#8982;</button>
            <button type="button" class="trk-area-icon-btn js-delete-area" data-id="${esc(a.id)}" title="Remove area">&times;</button>
        </div>
      `
      )
      .join("");
  }

  async function geocodePlaces(query) {
    const q = String(query || "").trim();
    if (q.length < 2) return [];
    try {
      const res = await fetch(`https://photon.komoot.io/api/?limit=5&q=${encodeURIComponent(q)}`);
      if (res.ok) {
        const json = await res.json();
        const feats = Array.isArray(json.features) ? json.features : [];
        if (feats.length > 0) {
          return feats
            .map(f => {
              const p = f.properties || {};
              const coords = f.geometry && f.geometry.coordinates;
              if (!Array.isArray(coords) || coords.length < 2) return null;
              const label = [p.name, p.city || p.county || p.state, p.country].filter(Boolean).join(", ");
              const ext = Array.isArray(p.extent) && p.extent.length === 4 ? p.extent : null;
              return {
                label: label || q,
                lng: Number(coords[0]),
                lat: Number(coords[1]),
                bounds: ext
                  ? TModel.normalizeBounds({ swLng: ext[0], neLat: ext[1], neLng: ext[2], swLat: ext[3] })
                  : null
              };
            })
            .filter(Boolean);
        }
      }
    } catch (e) {}

    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`, {
        headers: { Accept: "application/json" }
      });
      if (res.ok) {
        const list = await res.json();
        return (Array.isArray(list) ? list : []).map(item => {
          const bb = Array.isArray(item.boundingbox) && item.boundingbox.length === 4 ? item.boundingbox.map(Number) : null;
          return {
            label: item.display_name,
            lat: Number(item.lat),
            lng: Number(item.lon),
            bounds: bb ? TModel.normalizeBounds({ swLat: bb[0], neLat: bb[1], swLng: bb[2], neLng: bb[3] }) : null
          };
        });
      }
    } catch (e) {}
    return [];
  }

  function applyImportedUrl(rawUrl) {
    const info = TModel.parseAirbnbSearchUrl(rawUrl);
    $("fSourceUrl").value = info.sourceUrl;
    if (!$("fName").value.trim() && info.name) {
      $("fName").value = info.name;
    }
    editorOrigin = info.origin;
    editorSearchPath = info.searchPath;
    editorExtraParams = info.extraParams;
    editorUrlBounds = info.bounds;

    if (info.checkin && info.checkout) {
      editorCheckin = info.checkin;
      editorCheckout = info.checkout;
    }
    editorGuests = {
      adults: info.adults,
      children: info.children,
      infants: info.infants,
      pets: info.pets
    };
    editorRoomTypes = info.roomTypes;
    editorPropTypes = info.propertyTypes;
    editorPriceMode = info.priceMode;
    $("fPriceMin").value = info.priceMin != null ? String(info.priceMin) : "";
    $("fPriceMax").value = info.priceMax != null ? String(info.priceMax) : "";

    if (info.currency && [...$("fCurrency").options].some(o => o.value === info.currency)) {
      $("fCurrency").value = info.currency;
    }

    if (info.bounds && editorAreas.length === 0) {
      const importedArea = TModel.normalizeArea(
        {
          name: info.name ? `${info.name} map area` : "Imported area",
          type: "rectangle",
          bounds: info.bounds,
          color: TModel.AREA_COLORS[0]
        },
        0
      );
      if (importedArea) editorAreas.push(importedArea);
    }

    syncDatesLabel();
    syncGuestValues();
    syncChipGroups();
    syncMapAreasSource();

    if (info.bounds) {
      fitMapToBounds(info.bounds);
    } else if (info.name) {
      geocodePlaces(info.name).then(places => {
        if (!places.length || !mapInstance) return;
        if (places[0].bounds) fitMapToBounds(places[0].bounds);
        else mapInstance.flyTo({ center: [places[0].lng, places[0].lat], zoom: 12 });
      });
    }

    setImportStatus("Imported search filters, guests, dates, and location from URL.", false);
  }

  function collectDraftTracker() {
    const nameInput = $("fName").value.trim();
    const rawUrl = $("fSourceUrl").value.trim();
    if (rawUrl && editorSearchPath === "/s/homes" && editorExtraParams.length === 0) {
      try {
        const parsed = TModel.parseAirbnbSearchUrl(rawUrl);
        editorOrigin = parsed.origin;
        editorSearchPath = parsed.searchPath;
        editorExtraParams = parsed.extraParams;
        if (!editorUrlBounds && parsed.bounds) editorUrlBounds = parsed.bounds;
      } catch (e) {}
    }
    const inferredName =
      nameInput ||
      (editorAreas[0] && editorAreas[0].name) ||
      (rawUrl ? "Tracked Airbnb search" : "");

    return TModel.normalizeTracker({
      id: editingTrackerId || TModel.uid("trk"),
      name: inferredName || "Tracked search",
      enabled: true,
      sourceUrl: rawUrl,
      origin: editorOrigin,
      searchPath: editorSearchPath,
      extraParams: editorExtraParams,
      urlBounds: editorUrlBounds,
      watchNew: $("fWatchNew").checked,
      watchAvailable: $("fWatchAvailable").checked,
      watchPriceDrop: $("fWatchPriceDrop").checked,
      priceDropPercent: Number($("fPriceDropPct").value) || 15,
      checkin: editorCheckin,
      checkout: editorCheckout,
      adults: editorGuests.adults,
      children: editorGuests.children,
      infants: editorGuests.infants,
      pets: editorGuests.pets,
      roomTypes: editorRoomTypes.slice(),
      propertyTypes: editorPropTypes.slice(),
      priceMode: editorPriceMode,
      priceMin: $("fPriceMin").value === "" ? null : Number($("fPriceMin").value),
      priceMax: $("fPriceMax").value === "" ? null : Number($("fPriceMax").value),
      currency: $("fCurrency").value,
      intervalDays: Number($("fIntervalDays").value) || 0,
      intervalHours: Number($("fIntervalHours").value) || 0,
      windowEnabled: $("fWindowEnabled").checked,
      windowStart: $("fWindowStart").value || "19:00",
      windowEnd: $("fWindowEnd").value || "23:00",
      pauseMinMs: Number($("fPauseMin").value) || 2500,
      pauseMaxMs: Number($("fPauseMax").value) || 7000,
      areaGrouping: $("fAreaGrouping").value,
      maxPages: Number($("fMaxPages").value) || 15,
      autoSplitCrowded: $("fAutoSplit").checked,
      desktopNotify: $("fDesktopNotify").checked,
      areas: editorAreas.slice()
    });
  }

  function validateEditor() {
    const rawUrl = $("fSourceUrl").value.trim();
    if (rawUrl) {
      try {
        TModel.parseAirbnbSearchUrl(rawUrl);
      } catch (err) {
        return err.message;
      }
    }
    if (!rawUrl && editorAreas.length === 0) {
      return "Draw at least one area on the map or paste an Airbnb search URL.";
    }
    if (!$("fWatchNew").checked && !$("fWatchAvailable").checked && !$("fWatchPriceDrop").checked) {
      return "Select at least one alert condition under What to watch.";
    }
    return "";
  }

  function openEditor(existing) {
    const t = existing ? TModel.normalizeTracker(existing) : TModel.defaultTracker();
    editingTrackerId = existing ? t.id : null;
    $("editorModalTitle").textContent = existing ? "Edit tracking" : "New tracking";
    $("editorErrorMsg").textContent = "";
    $("openTabsPicker").hidden = true;
    setImportStatus("", false);

    $("fName").value = existing ? t.name : "";
    $("fSourceUrl").value = t.sourceUrl || "";
    editorOrigin = t.origin || "https://www.airbnb.com";
    editorSearchPath = t.searchPath || "/s/homes";
    editorExtraParams = Array.isArray(t.extraParams) ? t.extraParams.slice() : [];
    editorUrlBounds = t.urlBounds || null;

    $("fWatchNew").checked = t.watchNew;
    $("fWatchAvailable").checked = t.watchAvailable;
    $("fWatchPriceDrop").checked = t.watchPriceDrop;
    $("fPriceDropPct").value = String(t.priceDropPercent || 15);
    $("priceDropThresholdWrap").hidden = !t.watchPriceDrop;

    editorCheckin = t.checkin || "";
    editorCheckout = t.checkout || "";
    editorGuests = {
      adults: t.adults || 2,
      children: t.children || 0,
      infants: t.infants || 0,
      pets: t.pets || 0
    };
    editorRoomTypes = t.roomTypes.slice();
    editorPropTypes = t.propertyTypes.slice();
    editorPriceMode = t.priceMode || "total";

    $("fPriceMin").value = t.priceMin != null ? String(t.priceMin) : "";
    $("fPriceMax").value = t.priceMax != null ? String(t.priceMax) : "";
    $("fCurrency").value = t.currency || "";

    $("fIntervalDays").value = String(t.intervalDays || 0);
    $("fIntervalHours").value = String(t.intervalHours != null ? t.intervalHours : 6);
    $("fWindowEnabled").checked = !!t.windowEnabled;
    $("fWindowStart").value = t.windowStart || "19:00";
    $("fWindowEnd").value = t.windowEnd || "23:00";
    $("windowInputsWrap").hidden = !t.windowEnabled;

    $("fPauseMin").value = String(t.pauseMinMs || 2500);
    $("fPauseMax").value = String(t.pauseMaxMs || 7000);
    $("fAreaGrouping").value = t.areaGrouping || "auto";
    $("fMaxPages").value = String(t.maxPages || 15);
    $("fAutoSplit").checked = t.autoSplitCrowded !== false;
    $("fDesktopNotify").checked = t.desktopNotify !== false;

    editorAreas = t.areas.map((a, i) => TModel.normalizeArea(a, i)).filter(Boolean);

    syncDatesLabel();
    syncGuestValues();
    syncChipGroups();
    $("editorModal").hidden = false;
    $("editorFormScroll").scrollTop = 0;
    setDrawTool(editorAreas.length === 0 ? "freeform" : "pan");
    ensureEditorMap();
    syncMapAreasSource();
    setTimeout(() => fitMapToEditorAreas(), 120);
  }

  function closeEditor() {
    if (DatePicker && DatePicker.isOpen()) DatePicker.close();
    $("editorModal").hidden = true;
    dragState = null;
  }

  async function saveEditor(andRunNow) {
    const err = validateEditor();
    if (err) {
      $("editorErrorMsg").textContent = err;
      return;
    }
    $("editorErrorMsg").textContent = "";
    const draft = collectDraftTracker();
    if (!$("fName").value.trim()) {
      if (editorAreas.length > 0 && editorAreas[0].name && !editorAreas[0].name.startsWith("Freeform ")) {
        draft.name = editorAreas[0].name;
      } else if (draft.sourceUrl) {
        try {
          const parsed = TModel.parseAirbnbSearchUrl(draft.sourceUrl);
          if (parsed.name) draft.name = parsed.name;
        } catch (e) {}
      }
    }
    const resp = await chrome.runtime.sendMessage({ action: "wbbTrackerSave", tracker: draft });
    if (!resp || !resp.success) {
      $("editorErrorMsg").textContent = (resp && resp.error) || "Could not save tracker.";
      return;
    }
    closeEditor();
    await reloadState();
    if (andRunNow && resp.tracker) {
      runCheckFor([resp.tracker.id]);
    }
  }

  async function runCheckFor(trackerIds, manualAll) {
    const resp = await chrome.runtime.sendMessage({
      action: "wbbTrackerRun",
      trackerIds: trackerIds || null,
      manualAll: !!manualAll
    });
    if (resp && !resp.success && resp.error && !IS_EXTENSION) {
      showConfirm("Extension runtime required", resp.error, "OK", false, null);
    }
    await reloadState();
  }

  function setupMapDrawingEvents() {
    const overlay = $("drawOverlay");
    const pathEl = $("drawPreviewPath");

    const localPoint = ev => {
      const rect = overlay.getBoundingClientRect();
      return [ev.clientX - rect.left, ev.clientY - rect.top];
    };

    overlay.addEventListener("pointerdown", ev => {
      if (ev.button !== 0) return;
      if (drawTool !== "rectangle" && drawTool !== "freeform") return;
      if (!mapInstance) return;
      overlay.setPointerCapture(ev.pointerId);
      const pt = localPoint(ev);
      dragState = {
        pointerId: ev.pointerId,
        tool: drawTool,
        pixels: [pt]
      };
      pathEl.setAttribute("d", "");
    });

    overlay.addEventListener("pointermove", ev => {
      if (!dragState || ev.pointerId !== dragState.pointerId) return;
      const pt = localPoint(ev);
      if (dragState.tool === "rectangle") {
        const [x0, y0] = dragState.pixels[0];
        const [x1, y1] = pt;
        dragState.pixels[1] = pt;
        pathEl.setAttribute("d", `M ${x0} ${y0} L ${x1} ${y0} L ${x1} ${y1} L ${x0} ${y1} Z`);
      } else {
        const last = dragState.pixels[dragState.pixels.length - 1];
        const dist = Math.hypot(pt[0] - last[0], pt[1] - last[1]);
        if (dist >= 4) {
          dragState.pixels.push(pt);
          const d = dragState.pixels.map((p, i) => `${i === 0 ? "M" : "L"} ${p[0]} ${p[1]}`).join(" ") + " Z";
          pathEl.setAttribute("d", d);
        }
      }
    });

    const finishDrag = ev => {
      if (!dragState || ev.pointerId !== dragState.pointerId) return;
      const current = dragState;
      dragState = null;
      pathEl.setAttribute("d", "");
      if (!mapInstance) return;

      const idx = editorAreas.length;
      const color = TModel.AREA_COLORS[idx % TModel.AREA_COLORS.length];

      if (current.tool === "rectangle" && current.pixels.length >= 2) {
        const [p0, p1] = current.pixels;
        if (Math.abs(p1[0] - p0[0]) < 8 || Math.abs(p1[1] - p0[1]) < 8) return;
        const ll0 = mapInstance.unproject(p0);
        const ll1 = mapInstance.unproject(p1);
        const bounds = TModel.normalizeBounds({
          swLat: Math.min(ll0.lat, ll1.lat),
          neLat: Math.max(ll0.lat, ll1.lat),
          swLng: Math.min(ll0.lng, ll1.lng),
          neLng: Math.max(ll0.lng, ll1.lng)
        });
        const area = TModel.normalizeArea(
          {
            name: `Area ${idx + 1}`,
            type: "rectangle",
            color,
            bounds
          },
          idx
        );
        if (area) {
          editorAreas.push(area);
          syncMapAreasSource();
          setDrawTool(drawTool);
        }
      } else if (current.tool === "freeform" && current.pixels.length >= 4) {
        const rawRing = current.pixels.map(px => {
          const ll = mapInstance.unproject(px);
          return [Number(ll.lng.toFixed(6)), Number(ll.lat.toFixed(6))];
        });
        const simplified = simplifyRing(rawRing, 90);
        const area = TModel.normalizeArea(
          {
            name: `Freeform ${idx + 1}`,
            type: "freeform",
            color,
            points: simplified
          },
          idx
        );
        if (area && area.areaKm2 > 0.005) {
          editorAreas.push(area);
          syncMapAreasSource();
          setDrawTool(drawTool);
        }
      }
    };

    overlay.addEventListener("pointerup", finishDrag);
    overlay.addEventListener("pointercancel", () => {
      dragState = null;
      pathEl.setAttribute("d", "");
    });

    overlay.addEventListener(
      "wheel",
      ev => {
        if (!mapInstance) return;
        ev.preventDefault();
        const rect = overlay.getBoundingClientRect();
        const around = mapInstance.unproject([ev.clientX - rect.left, ev.clientY - rect.top]);
        const nextZoom = mapInstance.getZoom() + (ev.deltaY < 0 ? 0.65 : -0.65);
        mapInstance.easeTo({ zoom: nextZoom, around, duration: 120 });
      },
      { passive: false }
    );
  }

  function bindEvents() {
    $("newTrackerBtn").addEventListener("click", () => openEditor(null));
    $("closeEditorBtn").addEventListener("click", closeEditor);
    $("cancelEditorBtn").addEventListener("click", closeEditor);
    $("saveTrackerBtn").addEventListener("click", () => saveEditor(false));
    $("saveAndCheckBtn").addEventListener("click", () => saveEditor(true));

    $("openShortlistBtn").addEventListener("click", () => {
      chrome.tabs.create({ url: chrome.runtime.getURL("shortlist/viewer.html") });
    });

    $("checkAllBtn").addEventListener("click", () => {
      if (progress && progress.running) return;
      runCheckFor(null, true);
    });

    $("stopRunBtn").addEventListener("click", () => {
      chrome.runtime.sendMessage({ action: "wbbTrackerStop" }).catch(() => {});
    });

    $("openLabLogsBtn").addEventListener("click", () => {
      renderLogs();
      $("labLogsModal").hidden = false;
    });
    $("closeLabLogsBtn").addEventListener("click", () => {
      $("labLogsModal").hidden = true;
    });

    document.querySelectorAll("#labModalTabs button").forEach(btn => {
      btn.addEventListener("click", () => {
        const tab = btn.dataset.ltab;
        document.querySelectorAll("#labModalTabs button").forEach(b => b.classList.toggle("active", b === btn));
        $("panelLogs").hidden = tab !== "logs";
        $("panelLab").hidden = tab !== "lab";
      });
    });

    document.querySelectorAll("#logLevelFilter .trk-chip").forEach(btn => {
      btn.addEventListener("click", () => {
        logFilterLevel = btn.dataset.level;
        document.querySelectorAll("#logLevelFilter .trk-chip").forEach(b => b.classList.toggle("active", b === btn));
        renderLogs();
      });
    });

    $("clearLogsBtn").addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ action: "wbbTrackerClearLogs" });
      await reloadState();
    });

    $("runLabUrlTestBtn").addEventListener("click", async () => {
      const raw = $("labTestUrlInput").value.trim();
      if (!raw) return;
      let parsed;
      try {
        parsed = TModel.parseAirbnbSearchUrl(raw);
      } catch (err) {
        renderLabResult({ success: false, error: err.message });
        return;
      }
      const tempTracker = TModel.defaultTracker(
        Object.assign({}, parsed, {
          name: parsed.name || "URL Test",
          urlBounds: parsed.bounds
        })
      );
      $("labTestOutput").innerHTML = `<div class="trk-empty-inline">Fetching page 1 directly from Airbnb...</div>`;
      const res = await chrome.runtime.sendMessage({ action: "wbbTrackerTest", tracker: tempTracker });
      renderLabResult(res, tempTracker.name);
      await reloadState();
    });

    $("statusTabs").addEventListener("click", e => {
      const tab = e.target.closest(".trk-status-tab");
      if (!tab) return;
      activeStatusTab = tab.dataset.kind;
      document.querySelectorAll(".trk-status-tab").forEach(b => b.classList.toggle("active", b === tab));
      renderFeed();
    });

    $("filterTrackerSelect").addEventListener("change", e => {
      activeTrackerFilter = e.target.value;
      renderFeed();
    });

    $("unreadOnlyCheck").addEventListener("change", e => {
      unreadOnly = e.target.checked;
      renderFeed();
    });

    $("sortSelect").addEventListener("change", e => {
      sortMode = e.target.value;
      renderFeed();
    });

    $("markAllReadBtn").addEventListener("click", async () => {
      await chrome.runtime.sendMessage({
        action: "wbbTrackerItemsAction",
        subAction: "markAllRead",
        trackerId: activeTrackerFilter
      });
      clearExtensionBadgeNow();
      await reloadState();
    });

    $("trackerList").addEventListener("change", async e => {
      const toggle = e.target.closest(".js-toggle-tracker");
      if (!toggle) return;
      await chrome.runtime.sendMessage({
        action: "wbbTrackerToggle",
        trackerId: toggle.dataset.id,
        enabled: toggle.checked
      });
      await reloadState();
    });

    $("trackerList").addEventListener("click", async e => {
      const checkBtn = e.target.closest(".js-check-one");
      if (checkBtn) {
        runCheckFor([checkBtn.dataset.id], false);
        return;
      }
      const editBtn = e.target.closest(".js-edit-one");
      if (editBtn) {
        const target = trackers.find(t => t && t.id === editBtn.dataset.id);
        if (target) openEditor(target);
        return;
      }
      const testBtn = e.target.closest(".js-test-one");
      if (testBtn) {
        const target = trackers.find(t => t && t.id === testBtn.dataset.id);
        if (!target) return;
        $("labLogsModal").hidden = false;
        document.querySelectorAll("#labModalTabs button").forEach(b => b.classList.toggle("active", b.dataset.ltab === "lab"));
        $("panelLogs").hidden = true;
        $("panelLab").hidden = false;
        $("labTestUrlInput").value = target.sourceUrl || "";
        $("labTestOutput").innerHTML = `<div class="trk-empty-inline">Running page 1 diagnostic fetch for "${esc(target.name)}"...</div>`;
        const res = await chrome.runtime.sendMessage({ action: "wbbTrackerTest", tracker: target });
        renderLabResult(res, target.name);
        await reloadState();
        return;
      }
      const resetBtn = e.target.closest(".js-reset-one");
      if (resetBtn) {
        const target = trackers.find(t => t && t.id === resetBtn.dataset.id);
        if (!target) return;
        showConfirm(
          "Reset tracked baseline",
          `Clear the ${Object.keys(target.known || {}).length} known properties and alerts for "${target.name}"? The next check will record a fresh baseline.`,
          "Reset tracker",
          true,
          async () => {
            await chrome.runtime.sendMessage({ action: "wbbTrackerReset", trackerId: target.id });
            await reloadState();
          }
        );
        return;
      }
      const delBtn = e.target.closest(".js-delete-one");
      if (delBtn) {
        const target = trackers.find(t => t && t.id === delBtn.dataset.id);
        if (!target) return;
        showConfirm(
          "Delete tracker",
          `Delete "${target.name}" and its discovered alerts? Shortlisted properties will not be affected.`,
          "Delete",
          true,
          async () => {
            await chrome.runtime.sendMessage({ action: "wbbTrackerDelete", trackerId: target.id });
            await reloadState();
          }
        );
      }
    });

    $("propertyGrid").addEventListener("click", async e => {
      const navBtn = e.target.closest(".js-pic-nav");
      if (navBtn) {
        e.preventDefault();
        e.stopPropagation();
        const itemId = navBtn.dataset.id;
        const dir = Number(navBtn.dataset.dir) || 1;
        const it = items.find(x => x && x.id === itemId);
        if (!it || !Array.isArray(it.images) || it.images.length < 2) return;
        const cur = carouselIndex.get(itemId) || 0;
        const next = (cur + dir + it.images.length) % it.images.length;
        carouselIndex.set(itemId, next);
        renderFeed();
        return;
      }

      const slBtn = e.target.closest(".js-shortlist-item");
      if (slBtn) {
        e.preventDefault();
        e.stopPropagation();
        const it = items.find(x => x && x.id === slBtn.dataset.id);
        await handleToggleShortlist(it);
        return;
      }

      const blkBtn = e.target.closest(".js-block-item");
      if (blkBtn) {
        e.preventDefault();
        e.stopPropagation();
        const it = items.find(x => x && x.id === blkBtn.dataset.id);
        await handleBlockListing(it);
        return;
      }

      const disBtn = e.target.closest(".js-dismiss-item");
      if (disBtn) {
        e.preventDefault();
        e.stopPropagation();
        await chrome.runtime.sendMessage({
          action: "wbbTrackerItemsAction",
          subAction: "dismiss",
          itemId: disBtn.dataset.id
        });
        await reloadState();
        return;
      }

      const openLink = e.target.closest(".js-open-listing");
      if (openLink) {
        const itemId = openLink.dataset.id;
        chrome.runtime
          .sendMessage({
            action: "wbbTrackerItemsAction",
            subAction: "markRead",
            itemId
          })
          .then(() => reloadState())
          .catch(() => {});
      }
    });

    $("importUrlBtn").addEventListener("click", () => {
      const raw = $("fSourceUrl").value.trim();
      try {
        applyImportedUrl(raw);
      } catch (err) {
        setImportStatus(err.message, true);
      }
    });

    $("useOpenTabBtn").addEventListener("click", async () => {
      const picker = $("openTabsPicker");
      picker.hidden = true;
      picker.innerHTML = "";
      try {
        const allTabs = await chrome.tabs.query({});
        const airbnbTabs = (allTabs || []).filter(t => {
          if (!t || !t.url) return false;
          try {
            const u = new URL(t.url);
            return TModel.isAirbnbHost(u.hostname);
          } catch (e) {
            return false;
          }
        });
        if (airbnbTabs.length === 0) {
          setImportStatus("No open Airbnb tabs were found in your browser.", true);
          return;
        }
        if (airbnbTabs.length === 1) {
          applyImportedUrl(airbnbTabs[0].url);
          return;
        }
        picker.hidden = false;
        picker.innerHTML = airbnbTabs
          .map(
            t =>
              `<button type="button" class="trk-open-tab-item" data-url="${esc(t.url)}">${esc(t.title || t.url)}</button>`
          )
          .join("");
      } catch (err) {
        setImportStatus("Could not query open tabs.", true);
      }
    });

    $("openTabsPicker").addEventListener("click", e => {
      const btn = e.target.closest(".trk-open-tab-item");
      if (!btn) return;
      $("openTabsPicker").hidden = true;
      try {
        applyImportedUrl(btn.dataset.url);
      } catch (err) {
        setImportStatus(err.message, true);
      }
    });

    $("fWatchAvailable").addEventListener("change", syncDatesLabel);
    $("fWatchPriceDrop").addEventListener("change", e => {
      $("priceDropThresholdWrap").hidden = !e.target.checked;
    });
    $("fWindowEnabled").addEventListener("change", e => {
      $("windowInputsWrap").hidden = !e.target.checked;
    });
    $("fAreaGrouping").addEventListener("change", renderAreaChipsAndSummary);

    $("fDatesBtn").addEventListener("click", () => {
      if (!DatePicker) return;
      DatePicker.open({
        anchor: $("fDatesBtn"),
        start: editorCheckin,
        end: editorCheckout,
        title: "Select stay dates",
        subtitle: "Checks exact availability and stay pricing for these dates",
        resetLabel: "Clear dates",
        applyLabel: "Apply dates",
        onApply: (startIso, endIso) => {
          editorCheckin = startIso;
          editorCheckout = endIso;
          syncDatesLabel();
        },
        onReset: () => {
          editorCheckin = "";
          editorCheckout = "";
          syncDatesLabel();
        }
      });
    });

    $("fDatesClearBtn").addEventListener("click", () => {
      editorCheckin = "";
      editorCheckout = "";
      syncDatesLabel();
    });

    document.querySelectorAll(".trk-stepper button").forEach(btn => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.step;
        const delta = Number(btn.dataset.delta) || 0;
        const min = key === "adults" ? 1 : 0;
        const max = key === "adults" ? 16 : key === "children" ? 15 : 5;
        editorGuests[key] = Math.max(min, Math.min(max, (editorGuests[key] || 0) + delta));
        syncGuestValues();
      });
    });

    $("roomTypeChips").addEventListener("click", e => {
      const chip = e.target.closest(".trk-chip");
      if (!chip) return;
      const val = chip.dataset.room;
      if (val === "any") {
        editorRoomTypes = [];
      } else if (editorRoomTypes.includes(val)) {
        editorRoomTypes = editorRoomTypes.filter(x => x !== val);
      } else {
        editorRoomTypes.push(val);
      }
      syncChipGroups();
    });

    $("propTypeChips").addEventListener("click", e => {
      const chip = e.target.closest(".trk-chip");
      if (!chip) return;
      const val = chip.dataset.prop;
      if (val === "any") {
        editorPropTypes = [];
      } else if (editorPropTypes.includes(val)) {
        editorPropTypes = editorPropTypes.filter(x => x !== val);
      } else {
        editorPropTypes.push(val);
      }
      syncChipGroups();
    });

    $("priceModeToggle").addEventListener("click", e => {
      const btn = e.target.closest("button[data-pmode]");
      if (!btn) return;
      editorPriceMode = btn.dataset.pmode;
      syncChipGroups();
    });

    document.querySelectorAll(".trk-draw-tools .trk-tool-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.tool;
        setDrawTool(drawTool === next && next !== "pan" ? "pan" : next);
      });
    });

    $("mapZoomIn").addEventListener("click", () => {
      if (mapInstance) mapInstance.zoomIn();
    });
    $("mapZoomOut").addEventListener("click", () => {
      if (mapInstance) mapInstance.zoomOut();
    });

    $("areasChipsList").addEventListener("input", e => {
      const nameIn = e.target.closest(".js-area-name");
      if (!nameIn) return;
      const area = editorAreas.find(a => a.id === nameIn.dataset.id);
      if (area) area.name = nameIn.value.trim() || "Area";
    });

    $("areasChipsList").addEventListener("click", e => {
      const focusBtn = e.target.closest(".js-focus-area");
      if (focusBtn) {
        const area = editorAreas.find(a => a.id === focusBtn.dataset.id);
        if (area && area.bounds) fitMapToBounds(area.bounds);
        return;
      }
      const delBtn = e.target.closest(".js-delete-area");
      if (delBtn) {
        editorAreas = editorAreas.filter(a => a.id !== delBtn.dataset.id);
        syncMapAreasSource();
      }
    });

    const placeInput = $("mapPlaceInput");
    const placeResults = $("mapPlaceResults");
    placeInput.addEventListener("input", () => {
      clearTimeout(placeSearchTimer);
      const q = placeInput.value.trim();
      if (q.length < 2) {
        placeResults.hidden = true;
        return;
      }
      placeSearchTimer = setTimeout(async () => {
        const itemsFound = await geocodePlaces(q);
        if (itemsFound.length === 0) {
          placeResults.hidden = true;
          return;
        }
        placeResults.hidden = false;
        placeResults.innerHTML = itemsFound
          .map(
            (p, idx) =>
              `<button type="button" class="trk-place-option" data-idx="${idx}">${esc(p.label)}</button>`
          )
          .join("");
        placeResults._items = itemsFound;
      }, 280);
    });

    placeResults.addEventListener("click", e => {
      const btn = e.target.closest(".trk-place-option");
      if (!btn || !placeResults._items) return;
      const chosen = placeResults._items[Number(btn.dataset.idx)];
      placeResults.hidden = true;
      if (!chosen || !mapInstance) return;
      placeInput.value = chosen.label;
      if (!$("fName").value.trim()) {
        $("fName").value = chosen.label.split(",")[0].trim();
      }
      if (chosen.bounds) fitMapToBounds(chosen.bounds);
      else mapInstance.flyTo({ center: [chosen.lng, chosen.lat], zoom: 12.5 });
    });

    document.addEventListener("mousedown", e => {
      if (!placeResults.hidden && !placeResults.contains(e.target) && e.target !== placeInput) {
        placeResults.hidden = true;
      }
    });

    document.addEventListener("keydown", e => {
      if (e.key !== "Escape") return;
      if (DatePicker && DatePicker.isOpen()) return;
      if (!$("confirmModal").hidden) {
        $("confirmModal").hidden = true;
        return;
      }
      if (!$("editorModal").hidden) {
        if (drawTool !== "pan") {
          setDrawTool("pan");
        } else {
          closeEditor();
        }
        return;
      }
      if (!$("labLogsModal").hidden) {
        $("labLogsModal").hidden = true;
      }
    });

    setupMapDrawingEvents();
  }

  async function reloadState() {
    const stored = await chrome.storage.local.get([
      KEYS.TRACKERS,
      KEYS.ITEMS,
      KEYS.LOGS,
      KEYS.META,
      "airbxbBlocked",
      "airbxbShortlisted",
      "airbxbShortlistDetails",
      "airbxbSettings",
      "airbxbViewerSettings"
    ]);
    trackers = (Array.isArray(stored[KEYS.TRACKERS]) ? stored[KEYS.TRACKERS] : []).map(TModel.normalizeTracker);
    items = Array.isArray(stored[KEYS.ITEMS]) ? stored[KEYS.ITEMS] : [];
    logs = Array.isArray(stored[KEYS.LOGS]) ? stored[KEYS.LOGS] : [];
    meta = Object.assign({ lastCheckedAt: null, badgeCount: 0 }, stored[KEYS.META] || {});
    blockedSet = new Set(Array.isArray(stored.airbxbBlocked) ? stored.airbxbBlocked : []);
    shortlistedSet = new Set(Array.isArray(stored.airbxbShortlisted) ? stored.airbxbShortlisted : []);
    shortlistDetails = stored.airbxbShortlistDetails || {};
    viewerSettings = stored.airbxbViewerSettings || {};
    if (stored.airbxbSettings && stored.airbxbSettings.glowColor) {
      applyAccentColor(stored.airbxbSettings.glowColor);
    }

    renderHeaderAndProgress();
    renderSidebar();
    renderFeed();
    if (!$("labLogsModal").hidden) renderLogs();
  }

  async function init() {
    populateCurrencyOptions();
    bindEvents();
    clearExtensionBadgeNow();

    try {
      const progResp = await chrome.runtime.sendMessage({ action: "wbbTrackerGetProgress" });
      if (progResp && progResp.progress) progress = progResp.progress;
    } catch (e) {}

    await reloadState();

    chrome.runtime.onMessage.addListener(msg => {
      if (!msg || !msg.action) return;
      if (msg.action === "wbbTrackerProgress") {
        progress = msg.progress || { running: false };
        renderHeaderAndProgress();
        renderSidebar();
      } else if (msg.action === "wbbTrackerStateUpdated" || msg.action === "wbbTrackerLogsUpdated") {
        reloadState();
      }
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (
        changes[KEYS.TRACKERS] ||
        changes[KEYS.ITEMS] ||
        changes[KEYS.LOGS] ||
        changes[KEYS.META] ||
        changes.airbxbBlocked ||
        changes.airbxbShortlisted ||
        changes.airbxbShortlistDetails ||
        changes.airbxbSettings
      ) {
        reloadState();
      }
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        clearExtensionBadgeNow();
        reloadState();
      }
    });
    window.addEventListener("focus", clearExtensionBadgeNow);

    setInterval(() => {
      renderHeaderAndProgress();
      renderSidebar();
    }, 30000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
