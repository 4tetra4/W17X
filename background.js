importScripts("common/listingModel.js", "common/historyStore.js", "common/records.js", "common/recovery.js");
const Model = self.WhereModel;
const History = self.WhereHistory;
const MAINTENANCE_ALARM = "wbb-maintenance";
const WELCOME_MAX_VISITS = 3;
const WELCOME_VIEWS_KEY = "airbxbWelcomeViews";
const WELCOME_DISMISSED_KEY = "airbxbWelcomeDismissed";
const OPEN_UNASSIGNED_KEY = "airbxbOpenUnassignedNext";
const SESSION_CHILD_TABS_KEY = "wbbAirbnbChildTabs";
const SESSION_LIVE_TABS_KEY = "wbbAirbnbLiveTabs";

const AIRBNB_PATTERNS = chrome.runtime.getManifest().host_permissions.filter(pattern => pattern.includes("airbnb"));

const DEFAULT_SETTINGS = {
  enabled: true,
  mode: "hide",
  glowColor: "#FF8C00",
  hideSimilarBlocks: true,
  hideSimilarPrice: true,
  hideSimilarTime: false,
  hideSplitStays: true,
  hideHotelBlocks: false,
  hiResImages: false,
  filterLowRating: false,
  minRating: 4.0,
  new2MeEnabled: false,
  new2MeThresholdSec: 180,
  new2MeMode: "tag",
  seenAutoDelete: false,
  seenAutoDeleteDays: 90
};

const DEFAULT_VIEWER_SETTINGS = { rowSize: "medium", imageCount: 1, retainPositionNumber: true, hideUnavailable: false };

const STORAGE_DEFAULTS = {
  airbxbBlocked: () => [],
  airbxbShortlisted: () => [],
  airbxbShortlistDetails: () => ({}),
  airbxbTrips: () => ({ trips: [], propertyTrips: {}, activeTrip: null }),
  airbxbSeenTimes: () => ({}),
  airbxbBlockedMeta: () => ({}),
  airbxbSeenMeta: () => ({}),
  wbbTrackers: () => [],
  wbbTrackerItems: () => [],
  wbbTrackerLogs: () => [],
  wbbTrackerMeta: () => ({ lastCheckedAt: null, badgeCount: 0 })
};

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const notify = message => chrome.runtime.sendMessage(message).catch(() => {});

function isAirbnbUrl(url) {
  if (!url || typeof url !== "string") return false;
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol !== "https:" && protocol !== "http:") return false;
    return /(?:^|\.)airbnb\.[a-z]{2,}(?:\.[a-z]{2,})?$/i.test(hostname);
  } catch (e) {
    return false;
  }
}

const airbnbChildTabs = new Set();
const airbnbLiveTabs = new Set();
let sessionLoaded = false;
let sessionLoadPromise = null;

function persistTabSets() {
  if (!chrome.storage || !chrome.storage.session) return;
  chrome.storage.session.set({
    [SESSION_CHILD_TABS_KEY]: Array.from(airbnbChildTabs),
    [SESSION_LIVE_TABS_KEY]: Array.from(airbnbLiveTabs)
  }).catch(() => {});
}

function ensureTabSetsLoaded() {
  if (sessionLoaded) return Promise.resolve();
  if (sessionLoadPromise) return sessionLoadPromise;
  sessionLoadPromise = (async () => {
    try {
      if (chrome.storage && chrome.storage.session) {
        const data = await chrome.storage.session.get([SESSION_CHILD_TABS_KEY, SESSION_LIVE_TABS_KEY]);
        (data[SESSION_CHILD_TABS_KEY] || []).forEach(id => airbnbChildTabs.add(id));
        (data[SESSION_LIVE_TABS_KEY] || []).forEach(id => airbnbLiveTabs.add(id));
      }
      const tabs = await chrome.tabs.query({});
      tabs.forEach(t => {
        if (t && t.id != null && isAirbnbUrl(t.url || t.pendingUrl)) airbnbLiveTabs.add(t.id);
      });
    } catch (e) {}
    sessionLoaded = true;
    persistTabSets();
  })();
  return sessionLoadPromise;
}

ensureTabSetsLoaded();

if (chrome.tabs) {
  chrome.tabs.onCreated.addListener(tab => {
    if (!tab || tab.id == null || tab.openerTabId == null) return;
    const openerId = tab.openerTabId;
    if (airbnbLiveTabs.has(openerId)) {
      airbnbChildTabs.add(tab.id);
      persistTabSets();
      return;
    }
    chrome.tabs.get(openerId).then(opener => {
      if (opener && isAirbnbUrl(opener.url || opener.pendingUrl)) {
        airbnbLiveTabs.add(openerId);
        airbnbChildTabs.add(tab.id);
        persistTabSets();
      }
    }).catch(() => {});
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    const url = changeInfo.url || (tab && tab.url);
    if (!url || !/^https?:/i.test(url)) return;
    if (isAirbnbUrl(url)) {
      if (!airbnbLiveTabs.has(tabId)) {
        airbnbLiveTabs.add(tabId);
        persistTabSets();
      }
    } else if (airbnbLiveTabs.has(tabId) || airbnbChildTabs.has(tabId)) {
      airbnbLiveTabs.delete(tabId);
      airbnbChildTabs.delete(tabId);
      persistTabSets();
    }
  });

  chrome.tabs.onRemoved.addListener(tabId => {
    if (airbnbLiveTabs.delete(tabId) || airbnbChildTabs.delete(tabId)) {
      persistTabSets();
    }
  });
}

let welcomeChain = Promise.resolve();

function checkWelcomeVisit(sender, message) {
  const task = async () => {
    await ensureTabSetsLoaded();
    const tab = sender && sender.tab;
    const tabId = tab && tab.id != null ? tab.id : null;
    if (tabId != null && hiddenTabIds.has(tabId)) return { show: false };

    const data = await chrome.storage.local.get([
      "airbxbShowWelcome",
      "airbxbWelcomeSeen",
      WELCOME_VIEWS_KEY,
      WELCOME_DISMISSED_KEY
    ]);
    if (data[WELCOME_DISMISSED_KEY] || data.airbxbWelcomeSeen) return { show: false };
    const views = Math.max(0, Number(data[WELCOME_VIEWS_KEY]) || 0);
    if (views >= WELCOME_MAX_VISITS) return { show: false };
    if (data.airbxbShowWelcome === false && data[WELCOME_VIEWS_KEY] === undefined) return { show: false };

    const isChildFromAirbnb = tabId != null && airbnbChildTabs.has(tabId);
    let openerIsAirbnb = false;
    if (!isChildFromAirbnb && tab && tab.openerTabId != null) {
      if (airbnbLiveTabs.has(tab.openerTabId)) {
        openerIsAirbnb = true;
      } else {
        try {
          const opener = await chrome.tabs.get(tab.openerTabId);
          openerIsAirbnb = !!(opener && isAirbnbUrl(opener.url || opener.pendingUrl));
        } catch (e) {}
      }
      if (openerIsAirbnb && tabId != null) {
        airbnbChildTabs.add(tabId);
        persistTabSets();
      }
    }

    if (tabId != null) airbnbLiveTabs.add(tabId);

    if (message && message.internalNav) {
      if (tabId != null) {
        airbnbChildTabs.add(tabId);
        persistTabSets();
      }
      return { show: false };
    }
    if (isChildFromAirbnb || openerIsAirbnb) return { show: false };

    const nextViews = views + 1;
    await chrome.storage.local.set({
      [WELCOME_VIEWS_KEY]: nextViews,
      airbxbShowWelcome: nextViews < WELCOME_MAX_VISITS
    });
    if (tabId != null) {
      airbnbChildTabs.add(tabId);
      persistTabSets();
    }
    return { show: true, visit: nextViews, maxVisits: WELCOME_MAX_VISITS };
  };
  const run = welcomeChain.then(task, task);
  welcomeChain = run.catch(() => {});
  return run;
}

chrome.runtime.onInstalled.addListener(async details => {
  const stored = await chrome.storage.local.get([
    "airbxbSettings",
    "airbxbViewerSettings",
    "airbxbWelcomeSeen",
    WELCOME_VIEWS_KEY,
    WELCOME_DISMISSED_KEY,
    ...Object.keys(STORAGE_DEFAULTS)
  ]);
  const previous = stored.airbxbSettings;
  const settings = Object.assign({}, DEFAULT_SETTINGS, previous);
  if (previous && previous.hideSimilarPrice === undefined && previous.hideSimilarBlocks !== undefined) {
    settings.hideSimilarPrice = !!previous.hideSimilarBlocks;
  }

  const patch = {
    airbxbSettings: settings,
    airbxbViewerSettings: Object.assign({}, DEFAULT_VIEWER_SETTINGS, stored.airbxbViewerSettings)
  };
  if (details && details.reason === "install" && !stored[WELCOME_DISMISSED_KEY] && !stored.airbxbWelcomeSeen) {
    patch.airbxbShowWelcome = true;
    patch[WELCOME_VIEWS_KEY] = 0;
    patch[WELCOME_DISMISSED_KEY] = false;
  } else if (stored[WELCOME_VIEWS_KEY] === undefined && !stored[WELCOME_DISMISSED_KEY] && !stored.airbxbWelcomeSeen) {
    patch[WELCOME_VIEWS_KEY] = 0;
  }
  Object.entries(STORAGE_DEFAULTS).forEach(([key, create]) => {
    if (!stored[key]) patch[key] = create();
  });
  await chrome.storage.local.set(patch);
  await History.migrate().catch(() => {});
  await runMaintenance();
  scheduleMaintenance();

  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "airbxb-use-image",
      title: "Use picture for WhereB&B shortlist",
      contexts: ["image"],
      documentUrlPatterns: AIRBNB_PATTERNS
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "airbxb-use-image" && tab && tab.id) {
    chrome.tabs.sendMessage(tab.id, { action: "setCustomImage", imageUrl: info.srcUrl });
  }
});

importScripts("common/refreshWorker.js");

function hasCompleteDetails(details) {
  return !!details && !details.transientError && !WhereRecovery.missing(details, details.url).length;
}

function hasAnyUsefulDetails(details) {
  if (!details) return false;
  return !!(
    details.isRemoved ||
    details.isUnavailable ||
    details.price ||
    details.rating != null ||
    details.position ||
    (Array.isArray(details.images) && details.images.length > 0) ||
    (Array.isArray(details.amenityCodes) && details.amenityCodes.length > 0) ||
    (Array.isArray(details.amenityNames) && details.amenityNames.length > 0) ||
    (details.beds && Object.values(details.beds).some(n => n > 0))
  );
}

function combineDetails(prev, next) {
  if (!prev) return next;
  if (!next) return prev;
  if (next.isRemoved) return next;
  const merged = Object.assign({}, prev, next);
  const prevImgs = Array.isArray(prev.images) ? prev.images : [];
  const nextImgs = Array.isArray(next.images) ? next.images : [];
  merged.images = nextImgs.length >= prevImgs.length ? nextImgs : prevImgs;
  merged.imageUrl = merged.images[0] || next.imageUrl || prev.imageUrl || null;

  const codeSet = new Set([...(prev.amenityCodes || []), ...(next.amenityCodes || [])]);
  const nameSet = new Set([...(prev.amenityNames || []), ...(next.amenityNames || [])]);
  merged.amenityCodes = Array.from(codeSet);
  merged.amenityNames = Array.from(nameSet).slice(0, Model.MAX_AMENITY_NAMES || 160);
  merged.extractedFromPage = !!(prev.extractedFromPage || next.extractedFromPage);
  merged.selfCheckin = !!(prev.selfCheckin || next.selfCheckin);
  merged.hasNetflix = !!(prev.hasNetflix || next.hasNetflix);

  if (!merged.price && prev.price && !next.isUnavailable) merged.price = prev.price;
  if (merged.price || merged.isUnavailable) merged.priceIssue = null;
  else if (!merged.priceIssue && prev.priceIssue && Model.samePeriod(prev.priceIssue, merged.bookingPeriod || prev.bookingPeriod)) merged.priceIssue = prev.priceIssue;
  if (merged.rating == null && prev.rating != null) merged.rating = prev.rating;
  if (merged.reviewCount == null && prev.reviewCount != null) merged.reviewCount = prev.reviewCount;
  if (!merged.position && prev.position) merged.position = prev.position;
  if ((!merged.beds || !Object.values(merged.beds).some(c => c > 0)) && prev.beds && Object.values(prev.beds).some(c => c > 0)) {
    merged.beds = prev.beds;
  }
  if ((!merged.cancellation || merged.cancellation.status === "unknown") && prev.cancellation && prev.cancellation.status !== "unknown" && !merged.isUnavailable) {
    merged.cancellation = prev.cancellation;
    merged.freeCancellation = prev.freeCancellation;
  }
  merged.transientError = !!(next.transientError && !hasCompleteDetails(merged));
  return merged;
}

function mergeExtraction(existing, details, { isRefresh, overwriteMode, nowIso, partial = false }) {
  const overrides = existing.manualOverrides || {};
  const keepManual = !isRefresh || overwriteMode !== "yes";
  const keepManualPrice = !isRefresh || overwriteMode === "no";

  const merged = Object.assign({}, existing, {
    addedAt: existing.addedAt || nowIso,
    url: existing.url || details.url,
    lastRetrievedAt: partial ? existing.lastRetrievedAt || null : nowIso,
    lastAttemptedAt: nowIso,
    manualOverrides: keepManual ? Object.assign({}, overrides) : {},
    amenityOverrides: keepManual ? Object.assign({}, existing.amenityOverrides || {}) : {}
  });
  Model.clearRemoved(merged);
  if (!keepManualPrice) {
    delete merged.manualPrice;
    delete merged.manualOverrides.price;
  }
  if (!keepManual) delete merged.userBeds;

  const target = Model.periodOf(existing);
  const extractedPeriod = details.bookingPeriod || Model.periodFromUrl(details.url);
  if (!target || Model.samePeriod(target, extractedPeriod)) {
    if (!partial) merged.needsRefresh = false;
    if (details.isUnavailable) {
      Model.markUnavailable(merged);
    } else if (details.price) {
      Model.recordPrice(merged, details.price, extractedPeriod || target, { force: true });
    } else if (!partial && (merged.priceStatus === "pending" || !merged.price)) {
      merged.priceStatus = "unknown";
    }
    if (!details.isUnavailable && !details.price && details.priceIssue && Model.samePeriod(details.priceIssue, extractedPeriod || target)) {
      merged.priceIssue = Object.assign({}, details.priceIssue);
    }
    if (!merged.manualOverrides.freeCancellation) {
      if (details.isUnavailable) {
        merged.cancellation = null;
        merged.freeCancellation = null;
      } else if (details.cancellation && details.cancellation.status && details.cancellation.status !== "unknown") {
        merged.cancellation = details.cancellation;
        merged.freeCancellation = details.freeCancellation;
      }
    }
  }

  if (!(keepManual && overrides.rating)) {
    const rating = Number(details.rating);
    if (details.rating != null && isFinite(rating) && rating > 0 && rating <= 5) merged.rating = rating;
    const reviews = Number(details.reviewCount);
    if (details.reviewCount != null && isFinite(reviews) && reviews >= 0) merged.reviewCount = reviews;
  }

  if (!existing.customImage && Array.isArray(details.images) && details.images.length > 0) {
    const hadImages = Array.isArray(existing.images) ? existing.images : [];
    const nextImages = details.images.length >= hadImages.length || !partial ? details.images : hadImages;
    merged.images = nextImages;
    merged.imageUrl = nextImages[0];
  }

  Model.mergeAmenities(merged, details);

  if (!(keepManual && overrides.beds && existing.beds) && details.beds && Object.values(details.beds).some(count => count > 0)) {
    merged.beds = details.beds;
  }

  if (overrides.position && existing.position && overwriteMode !== "yes") {
    merged.position = existing.position;
    merged.manualOverrides.position = true;
  } else if (details.position) {
    merged.position = details.position;
  }
  merged.positionCheckedAt = nowIso;
  merged.positionAttempts = merged.position ? 0 : (existing.positionAttempts || 0) + 1;

  const missingPhotos = !existing.customImage && (!Array.isArray(merged.images) || merged.images.length === 0) && !merged.imageUrl;
  const missingAmenities = Model.amenitiesPending(merged);
  if (partial || ((missingPhotos || missingAmenities) && !merged.isRemoved)) {
    merged.needsRefresh = true;
  }

  return merged;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.action) {
    case "getWhereIdentity":
      identityReady.then(clientId => sendResponse({ clientId })).catch(() => sendResponse({ clientId: null }));
      return true;
    case "commitListingChanges":
      commitListingChanges(message).then(sendResponse).catch(error => sendResponse({ success: false, error: error.message }));
      return true;
    case "openHiddenTabForExtraction":
      chrome.storage.local.get("airbxbViewerSettings")
        .then(stored => ((stored.airbxbViewerSettings || {}).autoRetrieve ? enqueue([{ listingId: message.listingId, url: message.url }], false, "no") : { success: true, accepted: [] }))
        .then(sendResponse)
        .catch(error => sendResponse({ success: false, error: error.message }));
      return true;
    case "pauseRetrieval":
    case "resumeRetrieval":
      setRetrievalPaused(message.action === "pauseRetrieval", !!message.fresh).then(sendResponse).catch(error => sendResponse({ success: false, error: error.message }));
      return true;
    case "retrieveDataForListings":
      enqueue(message.listings || [{ listingId: message.listingId, url: message.url }], !!message.isRefresh, message.overwriteMode || "no").then(sendResponse).catch(error => sendResponse({ success: false, error: error.message }));
      return true;
    case "listingDetailsExtracted":
      saveExtraction(message.listingId, message.details).then(() => sendResponse({ success: true })).catch(error => sendResponse({ success: false, error: error.message }));
      return true;
    case "injectMapLibre":
      if (sender.tab && sender.tab.id != null) injectMapLibre(sender.tab.id, sender.frameId).catch(() => {});
      break;
    case "getRetrievalProgress":
      queueProgress().then(sendResponse).catch(() => sendResponse({ isProcessing: false }));
      return true;
    case "checkWelcomeVisit":
      checkWelcomeVisit(sender, message)
        .then(result => sendResponse(result))
        .catch(() => sendResponse({ show: false }));
      return true;
    case "dismissWelcomeTour":
      chrome.storage.local.set({
        airbxbShowWelcome: false,
        airbxbWelcomeSeen: true,
        [WELCOME_DISMISSED_KEY]: true
      }).then(() => sendResponse({ success: true })).catch(() => sendResponse({ success: false }));
      return true;
    default:
      return false;
  }
  sendResponse({ success: true });
  return true;
});

let workerSourceCache = null;
async function injectMapLibre(tabId, frameId) {
  const target = { tabId, frameIds: [frameId || 0] };
  const [probe] = await chrome.scripting.executeScript({
    target,
    world: "MAIN",
    func: () => {
      if (window.maplibregl) return true;
      window.__wbbStashDefine = window.define;
      window.define = undefined;
      return false;
    }
  });
  if (!probe || !probe.result) {
    await chrome.scripting.executeScript({ target, world: "MAIN", files: ["lib/maplibre-gl-csp.js"] });
  }
  if (!workerSourceCache) workerSourceCache = await (await fetch(chrome.runtime.getURL("lib/maplibre-gl-csp-worker.js"))).text();
  await chrome.scripting.executeScript({
    target,
    world: "MAIN",
    args: [workerSourceCache],
    func: src => {
      if ("__wbbStashDefine" in window) {
        if (window.__wbbStashDefine !== undefined) window.define = window.__wbbStashDefine;
        delete window.__wbbStashDefine;
      }
      try {
        if (window.maplibregl && !window.__wbbWorkerReady) {
          window.maplibregl.setWorkerUrl(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
          window.__wbbWorkerReady = true;
        }
      } catch (e) {}
      window.dispatchEvent(new CustomEvent("wbb-maplibre-ready"));
    }
  });
}

const IDENTIFIED_HOSTS = ["routing.openstreetmap.de", "router.project-osrm.org", "valhalla1.openstreetmap.de", "brouter.de", "nominatim.openstreetmap.org", "photon.komoot.io", "api.transitous.org"];
const CLIENT_KEY = "whereBnbClientId";
const IDENTITY_RULE_ID = 7001;

async function ensureClientIdentity() {
  const stored = await chrome.storage.local.get(CLIENT_KEY);
  let clientId = stored[CLIENT_KEY];
  if (!clientId) {
    clientId = `wbb-${crypto.randomUUID()}`;
    await chrome.storage.local.set({ [CLIENT_KEY]: clientId });
  }
  if (!chrome.declarativeNetRequest) return clientId;
  const userAgent = `WhereBnB/${chrome.runtime.getManifest().version} (https://github.com/4tetra4/W12/issues; extension ${chrome.runtime.id}; installation ${clientId})`;
  const rule = {
    id: IDENTITY_RULE_ID, priority: 1,
    action: { type: "modifyHeaders", requestHeaders: [{ header: "User-Agent", operation: "set", value: userAgent }] },
    condition: { requestDomains: IDENTIFIED_HOSTS, initiatorDomains: [chrome.runtime.id], resourceTypes: ["xmlhttprequest"] }
  };
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [IDENTITY_RULE_ID], addRules: [rule] });
  return clientId;
}

let identityReady = ensureClientIdentity();
identityReady.catch(() => {});
chrome.runtime.onStartup.addListener(() => {
  ensureClientIdentity().catch(() => {});
  runMaintenance();
  scheduleMaintenance();
});

function scheduleMaintenance() {
  if (!chrome.alarms) return;
  chrome.alarms.get(MAINTENANCE_ALARM, alarm => {
    if (!alarm) chrome.alarms.create(MAINTENANCE_ALARM, { delayInMinutes: 5, periodInMinutes: 360 });
  });
}

async function runMaintenance() {
  try {
    await History.pruneSeen();
  } catch (e) {}
}

if (chrome.alarms) {
  chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm && alarm.name === MAINTENANCE_ALARM) runMaintenance();
  });
}

async function flagUnassignedOnNewProperties(addedIds) {
  if (!Array.isArray(addedIds) || addedIds.length === 0) return;
  try {
    const viewerUrl = chrome.runtime.getURL("shortlist/viewer.html");
    const openTabs = await chrome.tabs.query({ url: `${viewerUrl}*` });
    if (openTabs && openTabs.length > 0) return;
    const stored = await chrome.storage.local.get(["airbxbTrips"]);
    const td = stored.airbxbTrips || {};
    const active = td.activeTrip || null;
    const tripList = Array.isArray(td.trips) ? td.trips : [];
    const propTrips = td.propertyTrips || {};
    const onSpecificTrip = !!(active && active !== "unassigned" && tripList.some(t => t && t.id === active));
    if (!onSpecificTrip) return;
    const hasNewUnassigned = addedIds.some(id => !propTrips[id]);
    if (hasNewUnassigned) {
      await chrome.storage.local.set({ [OPEN_UNASSIGNED_KEY]: true });
    }
  } catch (e) {}
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.airbxbSettings) {
    const before = changes.airbxbSettings.oldValue || {};
    const after = changes.airbxbSettings.newValue || {};
    if (History.autoDeleteDays(before) !== History.autoDeleteDays(after)) runMaintenance();
  }
  if (changes.airbxbShortlisted && !changes.airbxbTrips) {
    const prev = new Set(Array.isArray(changes.airbxbShortlisted.oldValue) ? changes.airbxbShortlisted.oldValue : []);
    const next = Array.isArray(changes.airbxbShortlisted.newValue) ? changes.airbxbShortlisted.newValue : [];
    const added = next.filter(id => !prev.has(id));
    if (added.length > 0) flagUnassignedOnNewProperties(added);
  }
});

importScripts(
  "common/themeWorker.js",
  "common/transitWorker.js",
  "common/trackerModel.js",
  "common/trackerParser.js",
  "common/trackerWorker.js"
);

const IDLE_DETECTION_SECONDS = 60;

function broadcastIdleState(state) {
  chrome.tabs.query({ url: AIRBNB_PATTERNS }).then(tabs => {
    tabs.forEach(tab => {
      if (tab.id == null || hiddenTabIds.has(tab.id)) return;
      chrome.tabs.sendMessage(tab.id, { action: "wbbIdleState", state }).catch(() => {});
    });
  }).catch(() => {});
}

if (chrome.idle) {
  try {
    chrome.idle.setDetectionInterval(IDLE_DETECTION_SECONDS);
  } catch (e) {}
  chrome.idle.onStateChanged.addListener(broadcastIdleState);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.action !== "wbbGetIdleState") return;
  if (!chrome.idle) {
    sendResponse({ state: "active" });
    return;
  }
  chrome.idle.queryState(IDLE_DETECTION_SECONDS).then(state => sendResponse({ state })).catch(() => sendResponse({ state: "active" }));
  return true;
});
