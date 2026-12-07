(function () {
  "use strict";

  if (typeof globalThis.chrome === "undefined" || !globalThis.chrome.storage) {
    const listeners = [];
    globalThis.chrome = {
      storage: {
        local: {
          get: (keys, cb) => {
            const res = {};
            const list = Array.isArray(keys) ? keys : [keys];
            list.forEach(k => {
              try {
                const raw = localStorage.getItem(k);
                if (raw !== null) res[k] = JSON.parse(raw);
              } catch (e) {}
            });
            if (cb) cb(res);
            return Promise.resolve(res);
          },
          set: (obj, cb) => {
            const changes = {};
            Object.entries(obj).forEach(([k, v]) => {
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
        onChanged: {
          addListener: fn => listeners.push(fn)
        }
      },
      runtime: {
        lastError: null,
        sendMessage: (msg, cb) => {
          if (cb) cb({ isProcessing: false, progress: { total: 0, completed: 0, currentListingId: null } });
          return Promise.resolve({});
        },
        onMessage: { addListener: () => {} }
      }
    };
  }

  const STORAGE_KEYS = {
    SHORTLISTED: "airbxbShortlisted",
    SHORTLIST_DETAILS: "airbxbShortlistDetails",
    SHORTLIST_COMMENTS: "airbxbShortlistComments",
    COLUMN_CONFIG: "airbxbColumnConfig",
    VIEWER_SETTINGS: "airbxbViewerSettings",
    SETTINGS: "airbxbSettings",
    TRIPS: "airbxbTrips",
    OPEN_UNASSIGNED_NEXT: "airbxbOpenUnassignedNext"
  };

  const BED_TYPES = ["king", "queen", "double", "sofa", "bunk", "single"];

  const DEFAULT_COLUMNS = [
    { id: "grabber", label: "", shortLabel: "", visible: true, sortable: false, filterable: false, width: 40, minWidth: 40, align: "center" },
    { id: "number", label: "#", shortLabel: "#", visible: true, sortable: true, filterable: false, width: 55, minWidth: 55, align: "center" },
    { id: "image", label: "", shortLabel: "", visible: true, sortable: false, filterable: false, width: null, minWidth: 80, align: "left" },
    { id: "price", label: "Price", shortLabel: "Price", visible: true, sortable: true, filterable: true, filterType: "number-range", width: null, minWidth: 90, align: "center" },
    { id: "rating", label: "Rating", shortLabel: "Rating", visible: true, sortable: true, filterable: true, filterType: "number", width: null, minWidth: 85, align: "left" },
    { id: "booking", label: "Booking Period", shortLabel: "Period", visible: true, sortable: false, filterable: false, width: null, minWidth: 120, align: "left" },
    { id: "location", label: "Location", shortLabel: "Map", visible: true, sortable: false, filterable: false, width: 72, minWidth: 64, align: "center" },
    { id: "travel", label: "Travel time", shortLabel: "Travel", visible: true, sortable: true, filterable: false, width: null, minWidth: 120, align: "left" },
    { id: "cancellation", label: "Cancellation", shortLabel: "Cancellation", visible: true, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 100, align: "left" },
    { id: "checkin", label: "Self Check-in", shortLabel: "Self Check-in", visible: true, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "kingbed", label: "King Bed", shortLabel: "King Bed", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "parking", label: "Free Parking", shortLabel: "Parking", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "washer", label: "Washing Machine", shortLabel: "Washer", visible: true, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "netflix", label: "Netflix", shortLabel: "Netflix", visible: true, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "psxbox", label: "PS/Xbox", shortLabel: "Console", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "desk", label: "Desk", shortLabel: "Desk", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "evcharger", label: "EV Charger", shortLabel: "EV", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "aircon", label: "Air Conditioning", shortLabel: "A/C", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "fireplace", label: "Fireplace", shortLabel: "Fireplace", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "pool", label: "Pool", shortLabel: "Pool", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "luggage", label: "Luggage Storage", shortLabel: "Luggage", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "bbq", label: "BBQ/Grill", shortLabel: "BBQ", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "terrace", label: "Terrace", shortLabel: "Terrace", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "garden", label: "Garden", shortLabel: "Garden", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "firepit", label: "Fire Pit", shortLabel: "Fire Pit", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "iron", label: "Iron", shortLabel: "Iron", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "dishwasher", label: "Dishwasher", shortLabel: "Dishwasher", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "attic", label: "Attic", shortLabel: "Attic", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "bikes", label: "Bikes", shortLabel: "Bikes", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "beach", label: "Beach", shortLabel: "Beach", visible: false, sortable: true, filterable: true, filterType: "checkbox", width: null, minWidth: 80, align: "center" },
    { id: "beds", label: "Beds", shortLabel: "Beds", visible: true, sortable: true, filterable: true, filterType: "text", width: null, minWidth: 120, align: "left" },
    { id: "comments", label: "Notes", shortLabel: "Notes", visible: true, sortable: false, filterable: true, filterType: "text", width: null, minWidth: 150, align: "left" },
    { id: "actions", label: "", shortLabel: "", visible: true, sortable: false, filterable: false, width: 130, minWidth: 120, align: "center" }
  ];

  let shortlistedIds = [];
  let shortlistDetails = {};
  let comments = {};
  let columns = [];
  let currentSort = { column: null, direction: null };
  let filters = {};
  let resizing = null;
  let lastResizeAt = 0;
  let activeFilterModal = null;
  let imageCount = 1;
  let rowSize = "medium";
  let retainPositionNumber = true;
  let hideUnavailable = false;
  let autoRetrieve = false;
  let currentRefreshingListingId = null;
  let queuedListingIds = new Set();
  const requestedThisSession = new Set();
  let autoRetrieveTimer = null;
  const removedSnapshots = new Map();
  let trips = [];
  let propertyTrips = {};
  let activeTrip = null;
  let activeBedPopupListingId = null;
  let activeCellOverride = null;
  let activePriceTrackerListingId = null;
  let allOrder = [];
  let layoutSignature = null;
  let layoutMode = "auto";
  let preferredLayout = { size: "medium", count: 1 };
  let tightLayout = false;
  let persistedLayoutKey = "";
  let persistLayoutTimer = null;
  let selectionAnchor = null;
  let pendingRefreshIds = null;
  let stallTimer = null;
  const selection = new Set();
  let dragState = null;
  let retrieveState = "idle";
  let retrieveWidthTimer = null;
  let retrieveOnReturn = false;
  let renderDeferred = false;
  let emptyTripGuideSignature = "";
  const TRIP_PLACEHOLDER = "e.g. New York, Bali, Honeymoon...";
  const ICON_REORDER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4v16"/><polyline points="4.5 7.5 8 4 11.5 7.5"/><path d="M16 20V4"/><polyline points="12.5 16.5 16 20 19.5 16.5"/></svg>';

  const IMAGE_SIZES = { small: 60, medium: 156, large: 310 };
  const IMAGE_GAP = 4;
  const MAX_IMAGES = 5;
  const NOTES_WIDTH = 180;
  const NOTES_TIGHT_WIDTH = 100;
  const FIXED_COLUMNS = ["grabber", "number", "actions"];
  const SIZE_ORDER = ["small", "medium", "large"];
  const SIZE_TITLES = { small: "Compact rows", medium: "Medium rows", large: "Large rows" };
  const POSITION_RETRY_LIMIT = 3;
  const POSITION_RETRY_COOLDOWN_MS = 24 * 3600000;
  const STALL_TIMEOUT_MS = 120000;
  const TEXT_FIELDS = "textarea, input, select, option, [contenteditable='true']";
  const SELECTION_KEEP_ZONES = "#shortlistBody tr[data-listing-id], #selectionBar, .modal-overlay, .wm-overlay, .filter-modal, .bed-popup, .cell-override-popup, .price-tracker-popup, .drp";

  const Model = window.WhereModel;
  const Travel = window.WhereTravel || null;
  const getStore = WhereRecords.get;
  const setStore = WhereRecords.write;

  const cloneDefaults = () => JSON.parse(JSON.stringify(DEFAULT_COLUMNS));
  const plural = (count, word) => `${count} ${count === 1 ? word : word === "property" ? "properties" : `${word}s`}`;

  function reconcileColumns(saved) {
    if (!Array.isArray(saved) || saved.length === 0 || !Object.prototype.hasOwnProperty.call(saved[0], "align")) {
      return { columns: cloneDefaults(), changed: true };
    }
    const defaults = new Map(DEFAULT_COLUMNS.map(col => [col.id, col]));
    let metaChanged = false;
    const result = saved
      .filter(col => col && defaults.has(col.id))
      .map(col => {
        const def = defaults.get(col.id);
        const next = Object.assign({}, col, {
          label: def.label,
          shortLabel: def.shortLabel,
          sortable: !!def.sortable,
          filterable: !!def.filterable
        });
        if (def.filterType) next.filterType = def.filterType;
        else delete next.filterType;
        if (
          col.label !== next.label ||
          col.shortLabel !== next.shortLabel ||
          !!col.sortable !== next.sortable ||
          !!col.filterable !== next.filterable ||
          (col.filterType || undefined) !== (next.filterType || undefined)
        ) {
          metaChanged = true;
        }
        return next;
      });
    const present = new Set(result.map(col => col.id));
    const missing = cloneDefaults().filter(col => !present.has(col.id));
    missing.forEach(col => {
      const anchor = col.id === "location" ? result.findIndex(c => c.id === "booking") + 1 : col.id === "travel" ? result.findIndex(c => c.id === "location") + 1 : result.findIndex(c => c.id === "comments");
      result.splice(anchor > 0 ? anchor : Math.max(0, result.length - 1), 0, col);
    });
    return { columns: result, changed: metaChanged || missing.length > 0 || result.length !== saved.length };
  }

  function applyTripsData(raw) {
    const value = raw || {};
    trips = Array.isArray(value.trips) ? value.trips : [];
    propertyTrips = value.propertyTrips || {};
    const selected = value.activeTrip || null;
    activeTrip = selected === "unassigned" || trips.some(trip => trip.id === selected) ? selected : null;
  }

  const travelContext = () => ({
    trips,
    activeTrip,
    propertyTrips,
    shortlistedIds,
    positionOf: id => parsePositionValue((shortlistDetails[id] || {}).position)
  });

  function onTravelChange(kind) {
    const cells = document.querySelectorAll("#shortlistBody td.col-travel");
    const column = columns.find(col => col.id === "travel");
    const wanted = !!column && column.visible && travelInView();
    if (kind === "places" || wanted !== cells.length > 0 || currentSort.column === "travel") {
      renderTable();
      return;
    }
    cells.forEach(td => {
      td.innerHTML = Travel.cellHtml(td.dataset.listingId);
    });
    fitLayout();
  }

  async function init() {
    const data = await getStore(Object.values(STORAGE_KEYS));

    shortlistedIds = data[STORAGE_KEYS.SHORTLISTED] || [];
    shortlistDetails = normalizeAll(data[STORAGE_KEYS.SHORTLIST_DETAILS] || {});
    comments = data[STORAGE_KEYS.SHORTLIST_COMMENTS] || {};

    const reconciled = reconcileColumns(data[STORAGE_KEYS.COLUMN_CONFIG]);
    columns = reconciled.columns;
    if (reconciled.changed) await setStore({ [STORAGE_KEYS.COLUMN_CONFIG]: columns });

    const viewerSettings = data[STORAGE_KEYS.VIEWER_SETTINGS] || {};
    rowSize = IMAGE_SIZES[viewerSettings.rowSize] ? viewerSettings.rowSize : "medium";
    imageCount = clampImages(viewerSettings.imageCount);
    retainPositionNumber = viewerSettings.retainPositionNumber !== false;
    hideUnavailable = !!viewerSettings.hideUnavailable;
    autoRetrieve = !!viewerSettings.autoRetrieve;
    allOrder = Array.isArray(viewerSettings.allOrder) ? viewerSettings.allOrder : [];
    layoutSignature = viewerSettings.layoutSignature || null;
    layoutMode = viewerSettings.layoutMode === "manual" ? "manual" : "auto";
    preferredLayout = {
      size: IMAGE_SIZES[viewerSettings.preferredSize] ? viewerSettings.preferredSize : rowSize,
      count: clampImages(viewerSettings.preferredCount || imageCount)
    };

    applyTripsData(data[STORAGE_KEYS.TRIPS]);
    if (data[STORAGE_KEYS.OPEN_UNASSIGNED_NEXT]) {
      const wasSpecificTrip = !!(activeTrip && activeTrip !== "unassigned" && trips.some(trip => trip.id === activeTrip));
      const knownTripIds = new Set(trips.map(trip => trip.id));
      const hasUnassigned = shortlistedIds.some(id => !knownTripIds.has(propertyTrips[id]));
      if (wasSpecificTrip && hasUnassigned) {
        activeTrip = "unassigned";
        await setStore({
          [STORAGE_KEYS.TRIPS]: { trips, propertyTrips, activeTrip },
          [STORAGE_KEYS.OPEN_UNASSIGNED_NEXT]: false
        });
      } else {
        await setStore({ [STORAGE_KEYS.OPEN_UNASSIGNED_NEXT]: false });
      }
    }
    if (Travel) await Travel.init({ context: travelContext, onChange: onTravelChange });
    applyViewerSettings();
    setupEventListeners();
    updateTripsDropdown();
    renderTable();

    checkActiveRetrievalAndAutoStart();
  }

  function checkActiveRetrievalAndAutoStart() {
    const begin = response => {
      if (response && response.isProcessing && response.progress && response.progress.total > 0) {
        if (response.progress.currentListingId) requestedThisSession.add(response.progress.currentListingId);
        (response.progress.queue || []).forEach(id => requestedThisSession.add(id));
        updateProgressDisplay(response.progress);
      }
      retrieveMissingData();
    };
    chrome.runtime.sendMessage({ action: "getRetrievalProgress" }, response => {
      if (chrome.runtime.lastError) return;
      if (!(response && response.progress && response.progress.paused)) {
        begin(response);
        return;
      }
      chrome.runtime.sendMessage({ action: "resumeRetrieval", fresh: true }, resumed => {
        begin(chrome.runtime.lastError || !resumed ? response : resumed);
      });
    });
  }

  const userIsOnPage = () => document.visibilityState === "visible" && document.hasFocus();

  function retrieveAfterReturn() {
    if (!retrieveOnReturn || !userIsOnPage()) return;
    retrieveOnReturn = false;
    clearTimeout(autoRetrieveTimer);
    autoRetrieveTimer = setTimeout(retrieveMissingData, 300);
  }

  window.addEventListener("focus", retrieveAfterReturn);
  document.addEventListener("visibilitychange", retrieveAfterReturn);

  function needsPosition(details) {
    if (details.position || (details.manualOverrides && details.manualOverrides.position)) return false;
    if (!details.positionCheckedAt || (details.positionAttempts || 0) < POSITION_RETRY_LIMIT) return true;
    return Date.now() - new Date(details.positionCheckedAt).getTime() > POSITION_RETRY_COOLDOWN_MS;
  }

  function needsRetrieval(listingId) {
    const details = shortlistDetails[listingId];
    if (details?.refreshRecovery?.state === "attention") return !details.isRemoved && Model.periodIsPast(Model.periodOf(details));
    if (!details || !details.url) return /^listing_\d+$/.test(listingId);
    if (details.needsRefresh) return true;
    if (details.isRemoved) return false;
    const missingImages = !details.customImage && (!Array.isArray(details.images) || details.images.length === 0) && !details.imageUrl;
    return missingImages || WhereRecovery.missing(details, details.url).length > 0 || Model.amenitiesPending(details) || needsPosition(details);
  }

  function normalizeAll(all) {
    Object.keys(all).forEach(id => Model.normalize(all[id]));
    return all;
  }

  function retrieveMissingData() {
    const missing = shortlistedIds
      .filter(id => needsRetrieval(id) && !requestedThisSession.has(id))
      .map(id => ({ listingId: id, url: shortlistDetails[id]?.url || `https://www.airbnb.com/rooms/${id.slice(8)}` }));
    if (missing.length === 0) return;
    missing.forEach(m => {
      requestedThisSession.add(m.listingId);
      queuedListingIds.add(m.listingId);
    });
    updateRowStates();
    chrome.runtime.sendMessage({
      action: "retrieveDataForListings",
      listings: missing,
      isRefresh: false,
      overwriteMode: "no"
    });
    armStallWatchdog();
  }

  function armStallWatchdog() {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      chrome.runtime.sendMessage({ action: "getRetrievalProgress" }, response => {
        if (!chrome.runtime.lastError && response && response.isProcessing) {
          armStallWatchdog();
          return;
        }
        hideRetrievingProgress();
      });
    }, STALL_TIMEOUT_MS);
  }

  function scheduleAutoRetrieve() {
    if (!autoRetrieve && !userIsOnPage()) {
      retrieveOnReturn = true;
      return;
    }
    retrieveOnReturn = false;
    clearTimeout(autoRetrieveTimer);
    autoRetrieveTimer = setTimeout(retrieveMissingData, 600);
  }

  const clampImages = n => Math.max(1, Math.min(MAX_IMAGES, Math.floor(Number(n)) || 1));
  const cellPadding = (size, tight) => (tight ? 12 : size === "small" ? 16 : 20);
  const imageColumnWidth = (size, count) => count * IMAGE_SIZES[size] + (count - 1) * IMAGE_GAP + cellPadding(size, tightLayout);
  const imagesThatFit = (size, width, tight = tightLayout) => Math.floor((width - cellPadding(size, tight) + IMAGE_GAP) / (IMAGE_SIZES[size] + IMAGE_GAP));
  const travelInView = () => !!Travel && Travel.hasPlaces(activeTrip);
  const shownColumns = () => columns.filter(col => col.visible && (col.id !== "travel" || travelInView()));
  const canSort = col => (col.id === "travel" ? !!Travel && Travel.isSortable(activeTrip) : !!col.sortable);
  const visibleSignature = () => columns.filter(col => col.visible).map(col => col.id).sort().join("|");
  const headerCells = () => Array.from(document.querySelectorAll("#headerRow th"));

  function applyViewerSettings() {
    const table = document.querySelector(".shortlist-table");
    if (table) {
      table.dataset.rowSize = rowSize;
      table.style.setProperty("--image-count", imageCount);
    }
    document.querySelectorAll(".size-option").forEach(opt => opt.classList.toggle("active", opt.dataset.size === rowSize));
    document.querySelectorAll(".image-count-option").forEach(opt => opt.classList.toggle("active", parseInt(opt.dataset.count, 10) === imageCount));
    const autoFitBtn = document.getElementById("autoFitBtn");
    if (autoFitBtn) {
      autoFitBtn.classList.toggle("active", layoutMode === "auto");
      autoFitBtn.setAttribute("aria-pressed", String(layoutMode === "auto"));
    }
    const toggles = { retainPositionToggle: retainPositionNumber, hideUnavailableToggle: hideUnavailable, autoRetrieveToggle: autoRetrieve };
    Object.entries(toggles).forEach(([id, value]) => {
      const el = document.getElementById(id);
      if (el) el.checked = value;
    });
  }

  function saveViewerSettings() {
    return setStore({
      [STORAGE_KEYS.VIEWER_SETTINGS]: {
        rowSize,
        imageCount,
        retainPositionNumber,
        hideUnavailable,
        autoRetrieve,
        allOrder,
        layoutSignature,
        layoutMode,
        preferredSize: preferredLayout.size,
        preferredCount: preferredLayout.count
      }
    });
  }

  function saveTripsData() {
    return setStore({ [STORAGE_KEYS.TRIPS]: { trips, propertyTrips, activeTrip }, [STORAGE_KEYS.OPEN_UNASSIGNED_NEXT]: false });
  }

  function applyColumnWidths() {
    headerCells().forEach(th => {
      const id = th.dataset.columnId;
      const col = columns.find(c => c.id === id);
      const width = id === "image" ? imageColumnWidth(rowSize, imageCount) : col && col.width;
      th.style.width = width ? `${width}px` : "";
    });
  }

  function measureMinimumWidths(size, tight) {
    const table = document.querySelector(".shortlist-table");
    const cells = headerCells();
    const notesWidth = tight ? NOTES_TIGHT_WIDTH : NOTES_WIDTH;
    table.dataset.rowSize = size;
    table.dataset.density = tight ? "tight" : "normal";
    cells.forEach(th => {
      const id = th.dataset.columnId;
      th.style.width = id === "image" ? "" : id === "comments" ? `${notesWidth}px` : "1px";
    });
    return Object.fromEntries(cells.map(th => [th.dataset.columnId, th.dataset.columnId === "comments" ? notesWidth : Math.ceil(th.getBoundingClientRect().width)]));
  }

  function planLayout(available, request) {
    const minimums = {};
    const evaluate = (size, honorUserWidths, tight) => {
      const key = `${size}|${tight}`;
      const minimum = minimums[key] || (minimums[key] = measureMinimumWidths(size, tight));
      const widths = {};
      let others = 0;
      shownColumns().forEach(col => {
        const min = minimum[col.id] || 0;
        const floor = col.id === "comments" ? NOTES_TIGHT_WIDTH : min;
        widths[col.id] = honorUserWidths && col.userWidth ? Math.max(floor, col.userWidth) : min;
        if (col.id !== "image") others += widths[col.id];
      });
      return { size, tight, widths, locked: honorUserWidths, fits: Math.max(0, Math.min(MAX_IMAGES, imagesThatFit(size, available - others, tight))) };
    };
    const limits = Object.fromEntries(SIZE_ORDER.map(size => [size, evaluate(size, false, false).fits || evaluate(size, false, true).fits]));
    const choose = (option, count) => Object.assign(option, { count, limits });

    const automatic = tight => {
      const medium = evaluate("medium", false, tight);
      const large = medium.fits >= 4 ? evaluate("large", false, tight) : null;
      if (large && large.fits >= 2) return choose(large, large.fits);
      if (medium.fits >= 1) return choose(medium, medium.fits);
      const small = evaluate("small", false, tight);
      return small.fits >= 1 ? choose(small, small.fits) : null;
    };
    const manual = tight => {
      const sizes = SIZE_ORDER.slice(0, SIZE_ORDER.indexOf(preferredLayout.size) + 1).reverse();
      const candidates = [true, false].flatMap(honor => sizes.map(size => evaluate(size, honor, tight)));
      const wanted = preferredLayout.count;
      const pick = (request === "count" && candidates.find(option => option.fits >= wanted)) || candidates.find(option => option.fits >= 1);
      return pick ? choose(pick, Math.min(wanted, pick.fits)) : null;
    };
    const strategy = layoutMode === "auto" ? automatic : manual;
    return strategy(false) || strategy(true) || choose(evaluate("small", false, true), 1);
  }

  function shareSpareWidth(plan, available) {
    const shown = shownColumns();
    const widths = Object.assign({}, plan.widths, { image: imageColumnWidth(rowSize, imageCount) });
    const spare = Math.floor(available - shown.reduce((sum, col) => sum + widths[col.id], 0));
    const imageIndex = shown.findIndex(col => col.id === "image");
    const stretchable = shown.filter((col, index) => index > imageIndex && !FIXED_COLUMNS.includes(col.id));
    const unlocked = stretchable.filter(col => !(plan.locked && col.userWidth));
    const targets = unlocked.length > 0 ? unlocked : stretchable;
    if (spare <= 0 || targets.length === 0) return widths;
    const total = targets.reduce((sum, col) => sum + widths[col.id], 0);
    let left = spare;
    targets.forEach((col, index) => {
      const share = index === targets.length - 1 ? left : Math.floor((spare * widths[col.id]) / total);
      widths[col.id] += share;
      left -= share;
    });
    return widths;
  }

  function updateLayoutOptions(limits) {
    document.querySelectorAll(".size-option").forEach(opt => {
      const size = opt.dataset.size;
      const fits = size === "small" || limits[size] >= 1;
      opt.disabled = !fits;
      opt.title = fits ? SIZE_TITLES[size] : `${SIZE_TITLES[size]} do not fit in this window`;
    });
    const most = Math.max(1, ...Object.values(limits));
    document.querySelectorAll(".image-count-option").forEach(opt => {
      const count = parseInt(opt.dataset.count, 10);
      opt.disabled = count > most;
      opt.title = count > most ? "Does not fit in this window" : `Show ${count === 1 ? "1 photo" : `${count} photos`} per property`;
    });
  }

  function persistLayout() {
    const key = JSON.stringify([rowSize, imageCount, layoutMode, preferredLayout, layoutSignature, shownColumns().map(col => [col.id, col.width, col.userWidth || 0])]);
    if (key === persistedLayoutKey) return;
    persistedLayoutKey = key;
    clearTimeout(persistLayoutTimer);
    persistLayoutTimer = setTimeout(() => {
      setStore({ [STORAGE_KEYS.COLUMN_CONFIG]: columns });
      saveViewerSettings();
    }, 400);
  }

  function fitLayout(request) {
    const table = document.querySelector(".shortlist-table");
    const wrapper = document.querySelector(".table-wrapper");
    if (!table || !wrapper || !wrapper.clientWidth || !document.querySelector("#shortlistBody tr[data-listing-id]")) {
      applyViewerSettings();
      return;
    }
    const signature = visibleSignature();
    if (layoutSignature !== signature) {
      layoutSignature = signature;
      layoutMode = "auto";
      columns.forEach(col => delete col.userWidth);
    }
    const before = `${rowSize}|${imageCount}`;
    const plan = planLayout(wrapper.clientWidth, request);
    rowSize = plan.size;
    imageCount = clampImages(plan.count);
    tightLayout = plan.tight;
    table.dataset.density = tightLayout ? "tight" : "normal";
    if (layoutMode === "auto" || request) preferredLayout = { size: rowSize, count: imageCount };
    const widths = shareSpareWidth(plan, wrapper.clientWidth);
    shownColumns().forEach(col => {
      col.width = col.id === "image" ? null : widths[col.id];
    });
    updateLayoutOptions(plan.limits);
    applyViewerSettings();
    applyColumnWidths();
    if (before !== `${rowSize}|${imageCount}`) updateImageContainers();
    positionRowOverlays();
    persistLayout();
  }

  function chooseRowSize(size) {
    layoutMode = "manual";
    preferredLayout = { size, count: MAX_IMAGES };
    fitLayout("size");
  }

  function chooseImageCount(count) {
    layoutMode = "manual";
    preferredLayout = { size: rowSize, count: clampImages(count) };
    fitLayout("count");
  }

  function enableAutoFit() {
    layoutMode = "auto";
    columns.forEach(col => delete col.userWidth);
    fitLayout();
  }

  async function setHideUnavailable(value) {
    hideUnavailable = !!value;
    applyViewerSettings();
    renderTable();
    await saveViewerSettings();
  }

  function isActiveCustomTripEmpty() {
    if (!activeTrip || activeTrip === "unassigned") return false;
    if (!trips.some(trip => trip.id === activeTrip)) return false;
    return !shortlistedIds.some(id => propertyTrips[id] === activeTrip);
  }

  function buildEmptyTripGuideHtml(tripName, unassignedCount) {
    const isMac = /mac/i.test(navigator.platform || "");
    const modKey = isMac ? "Cmd" : "Ctrl";
    const safeName = escapeHtml(tripName || "this trip");
    const labelName = escapeHtml((tripName || "Trip").slice(0, 12));
    const hasUnassigned = unassignedCount > 0;
    const addAllLabel = hasUnassigned
      ? `Add all unassigned properties to this trip (${unassignedCount})`
      : "Add all unassigned properties to this trip";
    const addAllTitle = hasUnassigned
      ? unassignedCount === 1
        ? `Move 1 unassigned property into ${tripName || "this trip"}`
        : `Move all ${unassignedCount} unassigned properties into ${tripName || "this trip"}`
      : "There are no unassigned properties right now";
    return `
      <div class="etg-head">
        <div class="etg-heading">
          <h2 class="etg-title">No properties in ${safeName} yet</h2>
          <p class="etg-sub">Add your unassigned properties right away, or choose which ones to include.</p>
        </div>
      </div>
      <div class="etg-stage">
        <svg class="etg-art" viewBox="0 0 328 186" role="img" aria-label="How to switch to Unassigned properties, select rows, and add them to this trip">
          <g transform="translate(8 6)">
            <rect x="0" y="0" width="114" height="22" rx="5" class="etg-trip-pill"/>
            <text x="9" y="14" class="etg-pill-tag">TRIP</text>
            <line x1="34" y1="5" x2="34" y2="17" class="etg-art-line"/>
            <text x="41" y="14" class="etg-pill-val">Unassigned</text>
            <polyline points="99 9.5 103 13 107 9.5" class="etg-chev"/>
            <rect x="0" y="25" width="114" height="36" rx="6" class="etg-menu"/>
            <rect x="4" y="29" width="106" height="13" rx="3.5" class="etg-opt-all"/>
            <text x="10" y="38.5" class="etg-opt-text">All properties</text>
            <rect x="4" y="44" width="106" height="13" rx="3.5" class="etg-opt-unassigned"/>
            <text x="10" y="53.5" class="etg-opt-text etg-opt-hi">Unassigned</text>
            <circle cx="88" cy="50" r="6" class="etg-ripple etg-ripple-1"/>
          </g>
          <path d="M126 36 C 142 36, 146 52, 146 64" class="etg-dash-arrow"/>
          <path d="M142.5 60 L146 65.5 L149.5 60" class="etg-dash-head"/>
          <g transform="translate(8 72)">
            <rect x="0" y="0" width="198" height="80" rx="8" class="etg-card"/>
            <text x="12" y="14" class="etg-head-lbl">#</text>
            <text x="38" y="14" class="etg-head-lbl">PROPERTY</text>
            <text x="152" y="14" class="etg-head-lbl">PRICE</text>
            <line x1="0" y1="19" x2="198" y2="19" class="etg-art-line"/>
            <g class="etg-row etg-sel-1">
              <rect x="5" y="24" width="188" height="22" rx="4.5" class="etg-row-bg"/>
              <rect x="5" y="24" width="3" height="22" rx="1.5" class="etg-row-bar"/>
              <rect x="12" y="29.5" width="18" height="11" rx="5.5" class="etg-row-num"/>
              <text x="21" y="37.8" class="etg-row-num-t">1</text>
              <rect x="38" y="28.5" width="26" height="13" rx="3" class="etg-thumb"/>
              <rect x="70" y="30.5" width="54" height="4" rx="2" class="etg-skel"/>
              <rect x="70" y="37.5" width="34" height="3.2" rx="1.6" class="etg-skel-lt"/>
              <rect x="152" y="32.5" width="30" height="5" rx="2.5" class="etg-price"/>
            </g>
            <g class="etg-row etg-sel-2">
              <rect x="5" y="50" width="188" height="22" rx="4.5" class="etg-row-bg"/>
              <rect x="5" y="50" width="3" height="22" rx="1.5" class="etg-row-bar"/>
              <rect x="12" y="55.5" width="18" height="11" rx="5.5" class="etg-row-num"/>
              <text x="21" y="63.8" class="etg-row-num-t">2</text>
              <rect x="38" y="54.5" width="26" height="13" rx="3" class="etg-thumb"/>
              <rect x="70" y="56.5" width="60" height="4" rx="2" class="etg-skel"/>
              <rect x="70" y="63.5" width="38" height="3.2" rx="1.6" class="etg-skel-lt"/>
              <rect x="152" y="58.5" width="28" height="5" rx="2.5" class="etg-price"/>
            </g>
            <circle cx="112" cy="61" r="6" class="etg-ripple etg-ripple-2"/>
            <path d="M112 56 L112 69 L115.3 66 L117.7 71.2 L119.8 70.2 L117.4 65.1 L121.8 65.1 Z" class="etg-cursor"/>
          </g>
          <g transform="translate(222 10)">
            <rect width="36" height="21" rx="4.5" class="etg-key etg-key-1"/>
            <text x="18" y="14" class="etg-key-t">${modKey}</text>
            <text x="45" y="14" class="etg-plus">+</text>
            <text x="56" y="14" class="etg-key-cap">click</text>
          </g>
          <g transform="translate(222 36)">
            <rect width="36" height="21" rx="4.5" class="etg-key etg-key-2"/>
            <text x="18" y="14" class="etg-key-t">Shift</text>
            <text x="45" y="14" class="etg-plus">+</text>
            <text x="56" y="14" class="etg-key-cap">range</text>
          </g>
          <g transform="translate(220 96)" class="etg-add-menu">
            <rect width="100" height="52" rx="7" class="etg-menu"/>
            <text x="9" y="13.5" class="etg-head-lbl">ADD TO TRIP</text>
            <rect x="5" y="19" width="90" height="15" rx="4" class="etg-menu-hi"/>
            <text x="10" y="29.5" class="etg-menu-name">${labelName}</text>
            <path d="M81 26.5 l2.4 2.4 l4.8 -5" class="etg-check"/>
            <text x="10" y="44.5" class="etg-menu-muted">Other trip</text>
          </g>
          <path d="M220 171 C 258 171, 270 164, 270 152" class="etg-dash-arrow"/>
          <path d="M266.5 155.5 L270 150 L273.5 155.5" class="etg-dash-head"/>
          <g transform="translate(26 160)" class="etg-bar">
            <rect width="190" height="21" rx="10.5" class="etg-bar-bg"/>
            <circle cx="13" cy="10.5" r="7" class="etg-bar-badge"/>
            <text x="13" y="13.5" class="etg-bar-num">2</text>
            <text x="25" y="13.8" class="etg-bar-lbl">selected</text>
            <rect x="88" y="3" width="96" height="15" rx="7.5" class="etg-bar-btn"/>
            <text x="136" y="13.4" class="etg-bar-btn-t">Add to trip</text>
          </g>
        </svg>
      </div>
      <ol class="etg-steps">
        <li>Open <b>Unassigned</b> or <b>All properties</b> from the <b>Trip</b> menu above.</li>
        <li>Click rows to select properties, or hold <kbd>${modKey}</kbd> or <kbd>Shift</kbd> to select several at once.</li>
        <li>Click <b>Add to trip</b> in the bottom bar and pick <b>${safeName}</b>.</li>
      </ol>
      <div class="etg-actions">
        <button type="button" class="etg-action etg-action-primary" data-etg-action="assign-all" ${hasUnassigned ? "" : "disabled"} title="${escapeHtml(addAllTitle)}">${escapeHtml(addAllLabel)}</button>
        <button type="button" class="etg-action" data-etg-action="go-unassigned">I'll pick them manually, take me to unassigned properties</button>
      </div>
    `;
  }

  function renderEmptyTripGuide(show) {
    const guide = document.getElementById("emptyTripGuide");
    const defaultBox = document.getElementById("emptyStateDefault");
    if (!guide) return;
    if (!show) {
      guide.hidden = true;
      guide.classList.remove("show");
      emptyTripGuideSignature = "";
      if (defaultBox) defaultBox.hidden = false;
      return;
    }
    if (defaultBox) defaultBox.hidden = true;
    const trip = trips.find(t => t.id === activeTrip);
    const tripName = trip ? trip.name : "";
    const unassignedCount = (buildGroups().get(null) || []).length;
    const sig = `${activeTrip}|${tripName}|${unassignedCount}`;
    if (emptyTripGuideSignature !== sig) {
      emptyTripGuideSignature = sig;
      guide.innerHTML = buildEmptyTripGuideHtml(tripName, unassignedCount);
    }
    guide.hidden = false;
    guide.classList.add("show");
  }

  function renderShortlistTutorial(show) {
    const box = document.getElementById("shortlistTutorial");
    if (!box) return;
    if (!show || !window.WhereTutorial) {
      box.hidden = true;
      box.classList.remove("is-pulsing");
      return;
    }
    const defaultBox = document.getElementById("emptyStateDefault");
    if (defaultBox) defaultBox.hidden = true;
    if (!box.firstElementChild) {
      box.innerHTML = `
        <div class="sl-tutorial-card">
          <div class="sl-tutorial-head">
            <img src="../icons/vector_icon.svg" width="22" height="22" alt="">
            <span>No shortlisted properties yet</span>
          </div>
          <div class="sl-tutorial-body">${window.WhereTutorial.page1Html("slTutorialHeading")}</div>
        </div>`;
      box.setAttribute("role", "region");
      box.setAttribute("aria-labelledby", "slTutorialHeading");
    }
    box.hidden = false;
  }

  function focusShortlistTutorial() {
    const box = document.getElementById("shortlistTutorial");
    if (!box || box.hidden) return;
    box.scrollIntoView({ behavior: "smooth", block: "start" });
    box.classList.remove("is-pulsing");
    void box.offsetWidth;
    box.classList.add("is-pulsing");
    setTimeout(() => box.classList.remove("is-pulsing"), 2600);
  }

  let tutorialModal = null;
  let tutorialModalKeys = null;

  function closeShortlistTutorialModal() {
    if (!tutorialModal) return;
    const node = tutorialModal;
    tutorialModal = null;
    if (tutorialModalKeys) {
      window.removeEventListener("keydown", tutorialModalKeys, true);
      tutorialModalKeys = null;
    }
    node.classList.remove("show");
    setTimeout(() => node.remove(), 200);
  }

  function openShortlistTutorialModal() {
    if (!window.WhereTutorial) return;
    closeShortlistTutorialModal();
    hideAllPopups();
    const overlay = document.createElement("div");
    overlay.className = "sl-tutorial-overlay";
    overlay.innerHTML = `
      <div class="sl-tutorial-card sl-tutorial-dialog" role="dialog" aria-modal="true" aria-labelledby="slTutorialModalHeading">
        <div class="sl-tutorial-head">
          <img src="../icons/vector_icon.svg" width="22" height="22" alt="">
          <span>How to shortlist properties</span>
          <button type="button" class="sl-tutorial-close" data-sl-close aria-label="Close" title="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
          </button>
        </div>
        <div class="sl-tutorial-body">${window.WhereTutorial.page1Html("slTutorialModalHeading")}</div>
        <div class="sl-tutorial-foot">
          <button type="button" class="sl-tutorial-btn" data-sl-close>Got it</button>
        </div>
      </div>`;
    let downOnBackdrop = false;
    overlay.addEventListener("mousedown", e => {
      downOnBackdrop = e.target === overlay;
    });
    overlay.addEventListener("click", e => {
      const target = e.target instanceof Element ? e.target : null;
      if ((target && target.closest("[data-sl-close]")) || (e.target === overlay && downOnBackdrop)) closeShortlistTutorialModal();
    });
    tutorialModalKeys = e => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closeShortlistTutorialModal();
    };
    window.addEventListener("keydown", tutorialModalKeys, true);
    document.body.appendChild(overlay);
    tutorialModal = overlay;
    requestAnimationFrame(() => {
      if (tutorialModal !== overlay) return;
      overlay.classList.add("show");
      const gotIt = overlay.querySelector(".sl-tutorial-btn");
      if (gotIt) gotIt.focus({ preventScroll: true });
    });
  }

  async function showUnassignedAfterTrip(tripToShow) {
    const unassigned = buildGroups().get(null) || [];
    if (unassigned.length > 0) {
      await selectTrip("unassigned");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (tripToShow && trips.some(trip => trip.id === tripToShow)) await selectTrip(tripToShow);
    if (shortlistedIds.length === 0) {
      setTimeout(focusShortlistTutorial, 220);
    } else {
      setTimeout(openShortlistTutorialModal, 220);
    }
  }

  async function selectTrip(tripId) {
    activeTrip = tripId;
    hideTripsDropdown();
    updateTripsDropdown();
    renderTable();
    await saveTripsData();
  }

  function updateTripsDropdown() {
    const groups = buildGroups();
    const selectorText = document.getElementById("tripsSelectorText");
    const tripsList = document.getElementById("tripsList");
    const setCount = (id, count) => {
      const el = document.getElementById(id);
      if (el) el.textContent = `(${count})`;
    };

    if (selectorText) selectorText.textContent = activeTrip === "unassigned" ? "Unassigned" : getActiveTripName();
    setCount("allPropertiesCount", shortlistedIds.length);
    setCount("unassignedPropertiesCount", groups.get(null).length);

    if (tripsList) {
      tripsList.innerHTML = "";
      trips.forEach(trip => {
        const option = document.createElement("div");
        option.className = "trip-option";
        option.dataset.tripId = trip.id;
        const name = document.createElement("span");
        name.className = "trip-option-name";
        name.textContent = trip.name;
        const count = document.createElement("span");
        count.className = "trip-option-count";
        count.textContent = `(${groups.get(trip.id).length})`;
        option.append(name, count);
        tripsList.appendChild(option);
      });
    }

    document.querySelectorAll(".trip-option").forEach(option => {
      const id = option.dataset.tripId === "all" ? null : option.dataset.tripId;
      option.classList.toggle("active", id === activeTrip);
      option.onclick = () => selectTrip(id);
    });
  }

  function hideTripsDropdown() {
    const dropdown = document.getElementById("tripsDropdown");
    const selector = document.getElementById("tripsSelector");
    if (dropdown) dropdown.classList.remove("show");
    if (selector) selector.classList.remove("open");
  }

  const CHEVRON_UP = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>';
  const CHEVRON_DOWN = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>';

  async function reorderTrips(newOrderIds) {
    const byId = new Map(trips.map(t => [t.id, t]));
    const next = newOrderIds.map(id => byId.get(id)).filter(Boolean);
    trips.forEach(t => {
      if (!next.includes(t)) next.push(t);
    });
    trips = next;
    await saveTripsData();
    updateTripManagementList();
    updateTripsDropdown();
    renderTable();
  }

  async function renameTrip(tripId, name) {
    const trip = trips.find(t => t.id === tripId);
    const next = name.trim();
    if (!trip || !next || next === trip.name) return;
    trip.name = next;
    await saveTripsData();
    updateTripsDropdown();
    renderTable();
  }

  async function deleteTrip(tripId) {
    const removed = new Set(Object.keys(propertyTrips).filter(id => propertyTrips[id] === tripId));
    trips = trips.filter(trip => trip.id !== tripId);
    removed.forEach(id => {
      delete propertyTrips[id];
      delete shortlistDetails[id];
      delete comments[id];
    });
    shortlistedIds = shortlistedIds.filter(id => !removed.has(id));
    if (activeTrip === tripId) activeTrip = null;
    await setStore({
      [STORAGE_KEYS.SHORTLISTED]: shortlistedIds,
      [STORAGE_KEYS.SHORTLIST_DETAILS]: shortlistDetails,
      [STORAGE_KEYS.SHORTLIST_COMMENTS]: comments
    });
    await saveTripsData();
    updateTripManagementList();
    updateTripsDropdown();
    renderTable();
  }

  function startTripRename(item, tripId) {
    const trip = trips.find(t => t.id === tripId);
    const nameEl = item.querySelector(".trip-list-item-name");
    if (!trip || !nameEl) return;
    const input = document.createElement("input");
    input.type = "text";
    input.className = "trip-rename-input";
    input.value = trip.name;
    input.maxLength = 60;
    input.setAttribute("aria-label", "Trip name");
    item.draggable = false;
    item.classList.add("is-editing");
    item.querySelector(".rename").textContent = "Save";
    nameEl.replaceWith(input);
    input.focus();
    input.select();
    let finished = false;
    const finish = async save => {
      if (finished) return;
      finished = true;
      if (save) await renameTrip(tripId, input.value);
      updateTripManagementList();
    };
    input.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        finish(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      }
    });
    input.addEventListener("blur", () => finish(true));
  }

  function confirmTripDelete(item, tripId, count) {
    const actions = item.querySelector(".trip-list-item-actions");
    item.draggable = false;
    item.classList.add("is-confirming");
    actions.innerHTML = `
      <span class="trip-confirm-text">${count > 0 ? `This also removes ${plural(count, "property")} from your shortlist` : "Delete this trip?"}</span>
      <button type="button" class="trip-list-item-btn delete confirm">Delete</button>
      <button type="button" class="trip-list-item-btn rename cancel">Cancel</button>
    `;
    actions.querySelector(".confirm").addEventListener("click", () => deleteTrip(tripId));
    actions.querySelector(".cancel").addEventListener("click", updateTripManagementList);
  }

  function updateTripManagementList() {
    const list = document.getElementById("tripManagementList");
    if (!list) return;
    list.innerHTML = "";

    if (trips.length === 0) {
      list.innerHTML = '<div class="trip-list-empty">No trips yet. Add one above.</div>';
      return;
    }

    const groups = buildGroups();
    const tripOrder = () => trips.map(trip => trip.id);
    const swap = (index, offset) => {
      const order = tripOrder();
      [order[index], order[index + offset]] = [order[index + offset], order[index]];
      reorderTrips(order);
    };

    trips.forEach((trip, index) => {
      const count = groups.get(trip.id).length;
      const item = document.createElement("div");
      item.className = "trip-list-item";
      item.draggable = true;
      item.dataset.tripId = trip.id;
      item.innerHTML = `
        <span class="trip-drag-handle" title="Drag to reorder">⋮⋮</span>
        <span class="trip-list-item-name" title="Double-click to rename"></span>
        <div class="trip-list-item-actions">
          <button type="button" class="trip-order-btn up" title="Move up" aria-label="Move up" ${index === 0 ? "disabled" : ""}>${CHEVRON_UP}</button>
          <button type="button" class="trip-order-btn down" title="Move down" aria-label="Move down" ${index === trips.length - 1 ? "disabled" : ""}>${CHEVRON_DOWN}</button>
          <button type="button" class="trip-list-item-btn rename">Rename</button>
          <button type="button" class="trip-list-item-btn delete" title="Delete the trip and its ${plural(count, "property")}">Delete (${count})</button>
        </div>
      `;
      const nameEl = item.querySelector(".trip-list-item-name");
      nameEl.textContent = trip.name;
      nameEl.addEventListener("dblclick", () => startTripRename(item, trip.id));
      item.querySelector(".up").addEventListener("click", () => swap(index, -1));
      item.querySelector(".down").addEventListener("click", () => swap(index, 1));
      item.querySelector(".rename").addEventListener("click", () => startTripRename(item, trip.id));
      item.querySelector(".delete").addEventListener("click", () => confirmTripDelete(item, trip.id, count));

      item.addEventListener("dragstart", e => {
        if (!item.draggable || (e.target.closest && e.target.closest("button, input"))) {
          e.preventDefault();
          return;
        }
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", trip.id);
        item.classList.add("dragging");
      });
      item.addEventListener("dragend", () => {
        item.classList.remove("dragging");
        const order = Array.from(list.querySelectorAll(".trip-list-item")).map(el => el.dataset.tripId);
        if (order.join("|") !== tripOrder().join("|")) reorderTrips(order);
      });
      item.addEventListener("dragover", e => {
        e.preventDefault();
        const dragging = list.querySelector(".trip-list-item.dragging");
        if (!dragging || dragging === item) return;
        const rect = item.getBoundingClientRect();
        list.insertBefore(dragging, e.clientY > rect.top + rect.height / 2 ? item.nextSibling : item);
      });
      item.addEventListener("drop", e => e.preventDefault());

      list.appendChild(item);
    });
  }

  function formatBedString(beds) {
    if (!beds) return "";
    const order = ["king", "queen", "double", "single", "sofa", "bunk"];
    const parts = [];

    order.forEach(type => {
      if (beds[type] > 0) {
        const label = type.charAt(0).toUpperCase() + type.slice(1);
        parts.push(`${beds[type]} ${label}`);
      }
    });

    return parts.join(", ");
  }

  function positionPopupNearElement(popup, target, widthEstimate) {
    const rect = target.getBoundingClientRect();
    const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
    const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft;

    let left = rect.left + scrollLeft;
    const maxLeft = window.innerWidth + scrollLeft - (widthEstimate || 220) - 16;
    if (left > maxLeft) left = Math.max(16, maxLeft);

    popup.style.top = `${rect.bottom + scrollTop + 6}px`;
    popup.style.left = `${left}px`;
  }

  function positionPopupBesideRow(popup, target) {
    const cell = (target.closest && target.closest("td")) || target;
    const row = (cell.closest && cell.closest("tr")) || cell;
    const cellRect = cell.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
    const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft;
    const width = popup.offsetWidth || 400;
    const height = popup.offsetHeight || 420;
    const margin = 12;
    const gap = 14;
    let side = "right";
    let left = cellRect.right + gap;
    if (left + width > window.innerWidth - margin) {
      if (cellRect.left - gap - width >= margin) {
        left = cellRect.left - gap - width;
        side = "left";
      } else {
        left = Math.max(margin, Math.min(window.innerWidth - margin - width, cellRect.left));
        side = "none";
      }
    }
    let top = rowRect.top - 10;
    if (top + height > window.innerHeight - margin) top = window.innerHeight - margin - height;
    top = Math.max(margin, top);
    const anchor = rowRect.top + rowRect.height / 2 - top;
    popup.style.left = `${Math.round(left + scrollLeft)}px`;
    popup.style.top = `${Math.round(top + scrollTop)}px`;
    popup.style.setProperty("--pt-arrow-y", `${Math.round(Math.max(24, Math.min(height - 24, anchor)))}px`);
    popup.dataset.side = side;
  }

  function markPriceRow(row) {
    document.querySelectorAll("#shortlistBody tr.pt-row-active").forEach(candidate => {
      if (candidate !== row) candidate.classList.remove("pt-row-active");
    });
    if (row) row.classList.add("pt-row-active");
  }

  function watchPriceRow(popup) {
    if (popup.__rowWatch) return;
    popup.__rowWatch = true;
    new MutationObserver(() => {
      if (!popup.classList.contains("show")) markPriceRow(null);
    }).observe(popup, { attributes: true, attributeFilter: ["class"] });
    const body = document.getElementById("shortlistBody");
    if (!body) return;
    new MutationObserver(() => {
      if (!popup.classList.contains("show") || !activePriceTrackerListingId) return;
      const row = Array.from(body.querySelectorAll("tr[data-listing-id]")).find(candidate => candidate.dataset.listingId === activePriceTrackerListingId);
      if (row && !row.classList.contains("pt-row-active")) markPriceRow(row);
    }).observe(body, { childList: true });
  }

  function hideAllPopups() {
    const bedPopup = document.getElementById("bedPopup");
    if (bedPopup) bedPopup.classList.remove("show");
    activeBedPopupListingId = null;

    const cellPopup = document.getElementById("cellOverridePopup");
    if (cellPopup) cellPopup.classList.remove("show");
    activeCellOverride = null;

    const ptPopup = document.getElementById("priceTrackerPopup");
    if (ptPopup) ptPopup.classList.remove("show");
    activePriceTrackerListingId = null;
  }

  function showBedPopup(listingId, target) {
    hideAllPopups();
    activeBedPopupListingId = listingId;
    const popup = document.getElementById("bedPopup");
    const rowsContainer = document.getElementById("bedPopupRows");

    rowsContainer.innerHTML = "";
    const details = shortlistDetails[listingId] || {};
    const currentBeds = details.beds || {};

    const bedTypesDisplay = [
      { id: "king", label: "King bed" },
      { id: "queen", label: "Queen bed" },
      { id: "double", label: "Double bed" },
      { id: "sofa", label: "Sofa bed" },
      { id: "bunk", label: "Bunk bed" },
      { id: "single", label: "Single bed" }
    ];

    bedTypesDisplay.forEach(type => {
      const row = document.createElement("div");
      row.className = "bed-row";
      const val = currentBeds[type.id] || "";
      row.innerHTML = `
        <input type="number" min="0" class="bed-popup-input" data-bed-type="${type.id}" value="${val}">
        <span>${type.label}</span>
      `;
      rowsContainer.appendChild(row);
    });

    positionPopupNearElement(popup, target, 180);
    popup.classList.add("show");

    const firstInput = popup.querySelector("input");
    if (firstInput) firstInput.focus();
  }

  function saveBedPopup() {
    if (!activeBedPopupListingId) return;

    const popup = document.getElementById("bedPopup");
    const inputs = popup.querySelectorAll(".bed-popup-input");
    const newBeds = {};

    inputs.forEach(input => {
      const type = input.dataset.bedType;
      const val = parseInt(input.value, 10);
      if (!isNaN(val) && val > 0) {
        newBeds[type] = val;
      }
    });

    if (!shortlistDetails[activeBedPopupListingId]) shortlistDetails[activeBedPopupListingId] = {};
    const details = shortlistDetails[activeBedPopupListingId];
    details.beds = newBeds;
    if (!details.manualOverrides) details.manualOverrides = {};
    details.manualOverrides.beds = true;
    delete details.userBeds;

    setStore({ [STORAGE_KEYS.SHORTLIST_DETAILS]: shortlistDetails });
    renderTable();
    popup.classList.remove("show");
    activeBedPopupListingId = null;
  }

  function showCellOverridePopup(listingId, columnId, target) {
    hideAllPopups();
    activeCellOverride = { listingId, columnId };
    const popup = document.getElementById("cellOverridePopup");
    const titleEl = document.getElementById("cellOverrideTitle");
    const bodyEl = document.getElementById("cellOverrideBody");
    const details = shortlistDetails[listingId] || {};
    const col = columns.find(c => c.id === columnId);

    titleEl.textContent = `Edit ${col ? col.label || col.id : columnId}`;
    bodyEl.innerHTML = "";

    if (columnId === "rating") {
      const ratingVal = details.rating !== null && details.rating !== undefined ? details.rating : "";
      const reviewVal = details.reviewCount !== null && details.reviewCount !== undefined ? details.reviewCount : "";
      bodyEl.innerHTML = `
        <div class="override-field-group">
          <label>Rating (0 - 5)</label>
          <input type="number" id="overrideRatingInput" min="0" max="5" step="0.01" value="${ratingVal}" placeholder="e.g. 4.85" />
        </div>
        <div class="override-field-group">
          <label>Review count</label>
          <input type="number" id="overrideReviewsInput" min="0" step="1" value="${reviewVal}" placeholder="e.g. 42" />
        </div>
      `;
    } else if (columnId === "cancellation") {
      const view = Model.cancellationView(details);
      const cur = view.value;
      const isNo = cur === false;
      const manualStr = details.manualOverrides && details.manualOverrides.freeCancellation && typeof details.freeCancellation === "string" ? details.freeCancellation : "";
      const customStr = escapeHtml(manualStr || (view.kind === "free" && view.label !== "Yes" ? view.label : ""));
      bodyEl.innerHTML = `
        <div class="override-field-group">
          <label>Status</label>
          <select id="overrideCancellationSelect">
            <option value="yes" ${cur === true ? "selected" : ""}>Free cancellation</option>
            <option value="no" ${isNo ? "selected" : ""}>No free cancellation</option>
          </select>
        </div>
        <div class="override-field-group">
          <label>Label, for example the deadline (optional)</label>
          <input type="text" id="overrideCancellationText" value="${customStr}" placeholder="e.g. 18 Feb" />
        </div>
      `;
    } else {
      const currentVal = getAmenityValue(details, columnId);
      bodyEl.innerHTML = `
        <div class="override-toggle-row">
          <button type="button" class="override-choice-btn ${currentVal === true ? "active" : ""}" data-val="true">Yes</button>
          <button type="button" class="override-choice-btn ${currentVal === false ? "active" : ""}" data-val="false">No</button>
        </div>
      `;
      bodyEl.querySelectorAll(".override-choice-btn").forEach(btn => {
        btn.addEventListener("click", () => {
          bodyEl.querySelectorAll(".override-choice-btn").forEach(b => b.classList.remove("active"));
          btn.classList.add("active");
        });
      });
    }

    positionPopupNearElement(popup, target, 220);
    popup.classList.add("show");
  }

  async function saveCellOverride() {
    if (!activeCellOverride) return;
    const { listingId, columnId } = activeCellOverride;
    if (!shortlistDetails[listingId]) shortlistDetails[listingId] = {};
    const details = shortlistDetails[listingId];
    if (!details.manualOverrides) details.manualOverrides = {};
    if (!details.amenityOverrides) details.amenityOverrides = {};

    if (columnId === "rating") {
      const rInput = document.getElementById("overrideRatingInput");
      const cInput = document.getElementById("overrideReviewsInput");
      const rVal = parseFloat(rInput ? rInput.value : "");
      const cVal = parseInt(cInput ? cInput.value : "", 10);
      details.rating = !isNaN(rVal) ? Math.max(0, Math.min(5, rVal)) : null;
      details.reviewCount = !isNaN(cVal) && cVal >= 0 ? cVal : null;
      details.manualOverrides.rating = true;
    } else if (columnId === "cancellation") {
      const sel = document.getElementById("overrideCancellationSelect")?.value;
      const txt = (document.getElementById("overrideCancellationText")?.value || "").trim();
      if (sel === "no") {
        details.freeCancellation = false;
      } else {
        details.freeCancellation = txt || true;
      }
      details.manualOverrides.freeCancellation = true;
    } else {
      const activeBtn = document.querySelector("#cellOverrideBody .override-choice-btn.active");
      if (activeBtn) {
        details.amenityOverrides[columnId] = activeBtn.dataset.val === "true";
        details.manualOverrides.amenities = true;
      }
    }

    await setStore({ [STORAGE_KEYS.SHORTLIST_DETAILS]: shortlistDetails });
    renderTable();
    hideAllPopups();
  }

  async function resetCellOverride() {
    if (!activeCellOverride) return;
    const { listingId, columnId } = activeCellOverride;
    const details = shortlistDetails[listingId];
    if (!details) {
      hideAllPopups();
      return;
    }

    if (details.manualOverrides) {
      if (columnId === "rating") delete details.manualOverrides.rating;
      else if (columnId === "cancellation") delete details.manualOverrides.freeCancellation;
    }
    if (details.amenityOverrides && Object.prototype.hasOwnProperty.call(details.amenityOverrides, columnId)) {
      delete details.amenityOverrides[columnId];
    }

    await setStore({ [STORAGE_KEYS.SHORTLIST_DETAILS]: shortlistDetails });
    renderTable();
    hideAllPopups();
  }

  function getPriceHistory(details) {
    return Model.history(details);
  }

  function showPriceTrackerPopup(listingId, target) {
    hideAllPopups();
    activePriceTrackerListingId = listingId;
    const popup = document.getElementById("priceTrackerPopup");
    const details = shortlistDetails[listingId] || {};
    const currency = extractCurrency(details.price || details.manualPrice || details.currency || "$");
    const history = getPriceHistory(details);
    const currentPriceEl = document.getElementById("ptCurrentPrice");
    const deltaBadgeEl = document.getElementById("ptDeltaBadge");
    const manualInput = document.getElementById("manualPriceInput");

    const latest = history.length > 0 ? history[history.length - 1].price : null;
    const issue = priceIssueOf(details);
    currentPriceEl.textContent = details.isRemoved ? "No longer on Airbnb" : details.isUnavailable ? "Unavailable" : issue ? priceIssueLabel(issue) : latest ? formatPrice(latest, currency) : "N/A";
    currentPriceEl.title = issue ? priceIssueTitle(issue).trim() : "";

    deltaBadgeEl.classList.remove("up", "down");
    if (history.length > 1) {
      const first = history[0].price;
      const diff = latest - first;
      const pct = first > 0 ? ((diff / first) * 100).toFixed(1) : "0.0";
      if (diff > 0) {
        deltaBadgeEl.textContent = `+${formatPrice(diff, currency)} (+${pct}%)`;
        deltaBadgeEl.classList.add("up");
      } else if (diff < 0) {
        deltaBadgeEl.textContent = `-${formatPrice(Math.abs(diff), currency)} (${pct}%)`;
        deltaBadgeEl.classList.add("down");
      } else {
        deltaBadgeEl.textContent = "No change";
      }
      deltaBadgeEl.style.display = "";
    } else {
      deltaBadgeEl.style.display = "none";
    }

    if (manualInput) manualInput.value = details.manualPrice || "";

    watchPriceRow(popup);
    popup.classList.add("show");
    positionPopupBesideRow(popup, target);
    markPriceRow(target.closest ? target.closest("tr") : null);
    renderPriceChartSvg(history, currency);
    positionPopupBesideRow(popup, target);
  }

  function renderPriceChartSvg(history, currency) {
    const svg = document.getElementById("ptChartSvg");
    const tooltip = document.getElementById("ptChartTooltip");
    if (!svg) return;
    if (tooltip) tooltip.style.display = "none";

    const width = Math.max(240, Math.round(svg.clientWidth || 364));
    const height = 150;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const padLeft = 50;
    const padRight = 18;
    const padTop = 16;
    const padBottom = 26;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    if (!history || history.length === 0) {
      svg.innerHTML = `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#a1a1aa" font-size="12">No price history recorded yet</text>`;
      return;
    }

    const vals = history.map(h => h.price);
    let minVal = Math.min(...vals);
    let maxVal = Math.max(...vals);
    if (minVal === maxVal) {
      minVal = Math.max(0, Math.floor(minVal * 0.9));
      maxVal = Math.ceil(maxVal * 1.1) || 100;
    } else {
      const range = maxVal - minVal;
      minVal = Math.max(0, Math.floor(minVal - range * 0.2));
      maxVal = Math.ceil(maxVal + range * 0.2);
    }

    const times = history.map(h => new Date(h.timestamp).getTime());
    const t0 = times[0];
    const span = times[times.length - 1] - t0;
    const inset = 12;
    const xFor = i => {
      if (history.length === 1) return padLeft + plotW / 2;
      const ratio = span > 0 ? (times[i] - t0) / span : i / (history.length - 1);
      return padLeft + inset + ratio * (plotW - inset * 2);
    };
    const yFor = v => padTop + plotH - ((v - minVal) / (maxVal - minVal || 1)) * plotH;
    const coords = history.map((h, i) => ({ x: xFor(i), y: yFor(h.price), data: h }));
    const baseY = (padTop + plotH).toFixed(1);

    const gridMarkup = [maxVal, Math.round((minVal + maxVal) / 2), minVal]
      .map((gv, idx) => {
        const gy = padTop + (idx / 2) * plotH;
        return `<line x1="${padLeft}" y1="${gy}" x2="${width - padRight}" y2="${gy}" stroke="#f4f4f5" stroke-width="1" />
          <text x="${padLeft - 8}" y="${gy + 3}" text-anchor="end" fill="#a1a1aa" font-size="10">${formatPrice(gv, currency)}</text>`;
      })
      .join("");

    let seriesMarkup = "";
    if (coords.length > 1) {
      const linePath = coords.map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
      const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${baseY} L${coords[0].x.toFixed(1)},${baseY} Z`;
      seriesMarkup = `
        <path d="${areaPath}" fill="url(#ptAreaGrad)" />
        <path d="${linePath}" fill="none" stroke="#18181b" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />`;
    }

    const dateLabel = h => new Date(h.timestamp).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    const first = coords[0];
    const last = coords[coords.length - 1];
    let axisMarkup;
    if (coords.length === 1 || dateLabel(first.data) === dateLabel(last.data)) {
      const cx = coords.length === 1 ? first.x : (first.x + last.x) / 2;
      axisMarkup = `<text x="${cx.toFixed(1)}" y="${height - 6}" text-anchor="middle" fill="#a1a1aa" font-size="10">${dateLabel(first.data)}</text>`;
    } else {
      axisMarkup = `
        <text x="${first.x.toFixed(1)}" y="${height - 6}" text-anchor="start" fill="#a1a1aa" font-size="10">${dateLabel(first.data)}</text>
        <text x="${last.x.toFixed(1)}" y="${height - 6}" text-anchor="end" fill="#a1a1aa" font-size="10">${dateLabel(last.data)}</text>`;
    }

    const dotsMarkup = coords
      .map((pt, idx) => `<circle class="pt-dot" data-idx="${idx}" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4" fill="#18181b" stroke="#ffffff" stroke-width="2" style="cursor: pointer;" />`)
      .join("");

    svg.innerHTML = `
      <defs>
        <linearGradient id="ptAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#18181b" stop-opacity="0.14" />
          <stop offset="100%" stop-color="#18181b" stop-opacity="0" />
        </linearGradient>
      </defs>
      ${gridMarkup}
      ${seriesMarkup}
      ${axisMarkup}
      ${dotsMarkup}
    `;

    svg.querySelectorAll(".pt-dot").forEach(dot => {
      dot.addEventListener("mouseenter", () => {
        const pt = coords[parseInt(dot.getAttribute("data-idx"), 10)];
        if (!pt || !tooltip) return;
        const dtStr = new Date(pt.data.timestamp).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
        tooltip.textContent = `${formatPrice(pt.data.price, currency)} on ${dtStr}`;
        tooltip.style.display = "block";
        tooltip.style.left = `${Math.min(width - tooltip.offsetWidth - 6, Math.max(6, pt.x - tooltip.offsetWidth / 2))}px`;
        tooltip.style.top = `${Math.max(2, pt.y - 26)}px`;
      });
      dot.addEventListener("mouseleave", () => {
        if (tooltip) tooltip.style.display = "none";
      });
    });
  }

  async function saveManualPriceOverride() {
    if (!activePriceTrackerListingId) return;
    const input = document.getElementById("manualPriceInput");
    const val = (input ? input.value : "").trim();
    if (!shortlistDetails[activePriceTrackerListingId]) shortlistDetails[activePriceTrackerListingId] = {};
    const details = shortlistDetails[activePriceTrackerListingId];
    if (!details.manualOverrides) details.manualOverrides = {};

    if (val) {
      details.manualPrice = val;
      details.manualOverrides.price = true;
    } else {
      delete details.manualPrice;
      delete details.manualOverrides.price;
    }

    await setStore({ [STORAGE_KEYS.SHORTLIST_DETAILS]: shortlistDetails });
    renderTable();
    hideAllPopups();
  }

  async function resetManualPriceOverride() {
    if (!activePriceTrackerListingId) return;
    const details = shortlistDetails[activePriceTrackerListingId];
    if (details) {
      delete details.manualPrice;
      if (details.manualOverrides) {
        delete details.manualOverrides.price;
      }
      await setStore({ [STORAGE_KEYS.SHORTLIST_DETAILS]: shortlistDetails });
    }
    renderTable();
    hideAllPopups();
  }

  function setupEventListeners() {
    document.querySelectorAll(".size-option").forEach(option => {
      option.addEventListener("click", () => chooseRowSize(option.dataset.size));
    });

    document.querySelectorAll(".image-count-option").forEach(option => {
      option.addEventListener("click", () => chooseImageCount(parseInt(option.dataset.count, 10)));
    });

    const autoFitBtn = document.getElementById("autoFitBtn");
    if (autoFitBtn) autoFitBtn.addEventListener("click", enableAutoFit);

    const photosControl = document.getElementById("photosControl");
    const photosBtn = document.getElementById("photosBtn");
    if (photosControl && photosBtn) {
      const setPhotosOpen = open => {
        photosControl.classList.toggle("open", open);
        photosBtn.setAttribute("aria-expanded", String(open));
      };
      photosBtn.addEventListener("click", () => setPhotosOpen(!photosControl.classList.contains("open")));
      document.addEventListener("click", e => {
        if (!photosControl.contains(e.target)) setPhotosOpen(false);
      });
    }

    const headerRow = document.getElementById("headerRow");
    if (headerRow) {
      headerRow.addEventListener("contextmenu", e => {
        e.preventDefault();
        hideFilterModal();
        hideAllPopups();
        showColumnModal();
      });
    }

    const tableWrapper = document.querySelector(".table-wrapper");
    if (tableWrapper && typeof ResizeObserver === "function") {
      let lastWidth = tableWrapper.clientWidth;
      let frame = null;
      new ResizeObserver(() => {
        const width = tableWrapper.clientWidth;
        if (!width || width === lastWidth) return;
        lastWidth = width;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => fitLayout());
      }).observe(tableWrapper);
    }

    setupSelection();

    const showHiddenBtn = document.getElementById("showHiddenBtn");
    if (showHiddenBtn) showHiddenBtn.addEventListener("click", () => setHideUnavailable(false));

    const restoreOrderBtn = document.getElementById("restoreOrderBtn");
    if (restoreOrderBtn) restoreOrderBtn.addEventListener("click", restoreDefaultOrder);

    const tripsSelector = document.getElementById("tripsSelector");
    const tripsDropdown = document.getElementById("tripsDropdown");

    if (tripsSelector && tripsDropdown) {
      tripsSelector.addEventListener("click", e => {
        e.stopPropagation();
        tripsDropdown.classList.toggle("show");
        tripsSelector.classList.toggle("open");
      });
    }

    const emptyTripGuide = document.getElementById("emptyTripGuide");
    if (emptyTripGuide) {
      emptyTripGuide.addEventListener("click", async e => {
        const btn = e.target.closest("[data-etg-action]");
        if (!btn || btn.disabled) return;
        const action = btn.dataset.etgAction;
        if (action === "assign-all") {
          const targetTrip = activeTrip;
          if (!targetTrip || targetTrip === "unassigned") return;
          const unassignedIds = (buildGroups().get(null) || []).slice();
          if (unassignedIds.length === 0) return;
          btn.disabled = true;
          await assignTrip(unassignedIds, targetTrip);
        } else if (action === "go-unassigned") {
          await selectTrip("unassigned");
        }
      });
    }

    const manageTripsBtn = document.getElementById("manageTripsBtn");
    const tripsModal = document.getElementById("tripsModal");
    const closeTripsModal = document.getElementById("closeTripsModal");
    const closeTripsModalBtn = document.getElementById("closeTripsModalBtn");
    const addTripBtn = document.getElementById("addTripBtn");
    const newTripInput = document.getElementById("newTripInput");

    if (manageTripsBtn) manageTripsBtn.addEventListener("click", openTripsModal);

    if (closeTripsModal) {
      closeTripsModal.addEventListener("click", () => {
        if (tripsModal) tripsModal.classList.remove("show");
      });
    }

    if (closeTripsModalBtn) {
      closeTripsModalBtn.addEventListener("click", () => {
        if (tripsModal) tripsModal.classList.remove("show");
      });
    }

    if (tripsModal) {
      tripsModal.addEventListener("click", e => {
        if (e.target === tripsModal) {
          tripsModal.classList.remove("show");
        }
      });
    }

    if (addTripBtn && newTripInput) {
      const addTrip = async () => {
        if (await createTrip(newTripInput.value)) newTripInput.value = "";
      };

      addTripBtn.addEventListener("click", addTrip);
      newTripInput.addEventListener("keypress", e => {
        if (e.key === "Enter") {
          addTrip();
        }
      });
    }

    const columnManager = document.getElementById("columnManager");
    const columnModal = document.getElementById("columnModal");
    const closeColumnModal = document.getElementById("closeColumnModal");
    const applyColumns = document.getElementById("applyColumns");
    const resetColumns = document.getElementById("resetColumns");

    if (columnManager) {
      columnManager.addEventListener("click", () => {
        showColumnModal();
      });
    }

    if (closeColumnModal) {
      closeColumnModal.addEventListener("click", () => {
        if (columnModal) columnModal.classList.remove("show");
      });
    }

    if (columnModal) {
      columnModal.addEventListener("click", e => {
        if (e.target === columnModal) {
          columnModal.classList.remove("show");
        }
      });
    }

    if (applyColumns) {
      applyColumns.addEventListener("click", async () => {
        await saveColumnConfig();
        if (columnModal) columnModal.classList.remove("show");
        renderTable();
      });
    }

    if (resetColumns) {
      resetColumns.addEventListener("click", async () => {
        columns = cloneDefaults();
        layoutSignature = null;
        await setStore({ [STORAGE_KEYS.COLUMN_CONFIG]: columns });
        if (columnModal) columnModal.classList.remove("show");
        renderTable();
      });
    }

    const shortlistSettingsBtn = document.getElementById("shortlistSettingsBtn");
    const shortlistSettingsModal = document.getElementById("shortlistSettingsModal");
    const closeShortlistSettingsModal = document.getElementById("closeShortlistSettingsModal");
    const doneShortlistSettingsBtn = document.getElementById("doneShortlistSettingsBtn");
    const retainPositionToggle = document.getElementById("retainPositionToggle");
    const hideUnavailableToggle = document.getElementById("hideUnavailableToggle");

    if (shortlistSettingsBtn && shortlistSettingsModal) {
      shortlistSettingsBtn.addEventListener("click", () => {
        shortlistSettingsModal.classList.add("show");
      });
    }
    if (closeShortlistSettingsModal && shortlistSettingsModal) {
      closeShortlistSettingsModal.addEventListener("click", () => {
        shortlistSettingsModal.classList.remove("show");
      });
    }
    if (doneShortlistSettingsBtn && shortlistSettingsModal) {
      doneShortlistSettingsBtn.addEventListener("click", () => {
        shortlistSettingsModal.classList.remove("show");
      });
    }
    if (shortlistSettingsModal) {
      shortlistSettingsModal.addEventListener("click", e => {
        if (e.target === shortlistSettingsModal) {
          shortlistSettingsModal.classList.remove("show");
        }
      });
    }

    if (retainPositionToggle) {
      retainPositionToggle.addEventListener("change", async () => {
        retainPositionNumber = retainPositionToggle.checked;
        await saveViewerSettings();
        renderTable();
      });
    }

    if (hideUnavailableToggle) {
      hideUnavailableToggle.addEventListener("change", () => setHideUnavailable(hideUnavailableToggle.checked));
    }

    const autoRetrieveToggle = document.getElementById("autoRetrieveToggle");
    if (autoRetrieveToggle) {
      autoRetrieveToggle.addEventListener("change", async () => {
        autoRetrieve = autoRetrieveToggle.checked;
        await saveViewerSettings();
      });
    }

    const retrieveDataBtn = document.getElementById("retrieveDataBtn");
    const refreshOverwriteModal = document.getElementById("refreshOverwriteModal");
    const closeRefreshOverwriteModal = document.getElementById("closeRefreshOverwriteModal");
    const cancelRefreshOverwriteBtn = document.getElementById("cancelRefreshOverwriteBtn");

    if (retrieveDataBtn) {
      retrieveDataBtn.addEventListener("click", () => {
        if (retrieveState === "running") setRetrievalPaused(true);
        else if (retrieveState === "paused") setRetrievalPaused(false);
        else openRefreshModal(null);
      });
    }

    const openMapBtn = document.getElementById("openMapBtn");
    if (openMapBtn) openMapBtn.addEventListener("click", openTripMap);

    if (refreshOverwriteModal) {
      const closeRefreshModal = () => refreshOverwriteModal.classList.remove("show");
      if (closeRefreshOverwriteModal) closeRefreshOverwriteModal.addEventListener("click", closeRefreshModal);
      if (cancelRefreshOverwriteBtn) cancelRefreshOverwriteBtn.addEventListener("click", closeRefreshModal);
      refreshOverwriteModal.addEventListener("click", e => {
        if (e.target === refreshOverwriteModal) closeRefreshModal();
      });
      refreshOverwriteModal.querySelectorAll("[data-overwrite]").forEach(btn => {
        btn.addEventListener("click", () => {
          closeRefreshModal();
          retrieveListings(pendingRefreshIds || getFilteredIds(), btn.dataset.overwrite);
          pendingRefreshIds = null;
        });
      });
    }

    const saveBedsBtn = document.getElementById("saveBedsBtn");
    if (saveBedsBtn) {
      saveBedsBtn.addEventListener("click", saveBedPopup);
    }

    const saveCellOverrideBtn = document.getElementById("saveCellOverrideBtn");
    const resetCellOverrideBtn = document.getElementById("resetCellOverrideBtn");
    if (saveCellOverrideBtn) saveCellOverrideBtn.addEventListener("click", saveCellOverride);
    if (resetCellOverrideBtn) resetCellOverrideBtn.addEventListener("click", resetCellOverride);

    const closePriceTrackerBtn = document.getElementById("closePriceTrackerBtn");
    const saveManualPriceBtn = document.getElementById("saveManualPriceBtn");
    const resetManualPriceBtn = document.getElementById("resetManualPriceBtn");
    if (closePriceTrackerBtn) closePriceTrackerBtn.addEventListener("click", hideAllPopups);
    if (saveManualPriceBtn) saveManualPriceBtn.addEventListener("click", saveManualPriceOverride);
    if (resetManualPriceBtn) resetManualPriceBtn.addEventListener("click", resetManualPriceOverride);

    document.addEventListener("mousemove", handleResize);
    document.addEventListener("mouseup", stopResize);

    document.addEventListener("click", e => {
      const filterModal = document.getElementById("filterModal");
      if (filterModal && !filterModal.contains(e.target) && !e.target.closest(".th-content")) {
        hideFilterModal();
      }

      if (tripsDropdown && !tripsDropdown.contains(e.target) && !tripsSelector.contains(e.target)) {
        hideTripsDropdown();
      }

      const bedPopup = document.getElementById("bedPopup");
      if (bedPopup && bedPopup.classList.contains("show") && !bedPopup.contains(e.target) && !e.target.closest(".col-beds")) {
        bedPopup.classList.remove("show");
        activeBedPopupListingId = null;
      }

      const cellPopup = document.getElementById("cellOverridePopup");
      if (cellPopup && cellPopup.classList.contains("show") && !cellPopup.contains(e.target) && !e.target.closest(".editable-cell")) {
        cellPopup.classList.remove("show");
        activeCellOverride = null;
      }

      const ptPopup = document.getElementById("priceTrackerPopup");
      if (ptPopup && ptPopup.classList.contains("show") && !ptPopup.contains(e.target) && !e.target.closest(".col-price")) {
        ptPopup.classList.remove("show");
        activePriceTrackerListingId = null;
      }
    });

    document.addEventListener("keydown", e => {
      const typing = e.target instanceof Element && !!e.target.closest(TEXT_FIELDS);
      const layerOpen = () => !!document.querySelector(".bed-popup.show, .cell-override-popup.show, .price-tracker-popup.show, .filter-modal.show, .modal-overlay.show, .selection-menu.show, .wm-overlay");
      if (e.key === "Escape") {
        const hadLayer = layerOpen();
        hideAllPopups();
        hideFilterModal();
        closeSelectionMenus();
        if (!hadLayer && !typing) clearSelection();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && !typing && !layerOpen() && visibleRowIds().length > 0) {
        e.preventDefault();
        visibleRowIds().forEach(id => selection.add(id));
        syncSelection();
      } else if (e.key === "Enter") {
        const bedPopup = document.getElementById("bedPopup");
        if (bedPopup && bedPopup.classList.contains("show")) {
          e.preventDefault();
          saveBedPopup();
        }
      }
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[STORAGE_KEYS.SHORTLISTED] || changes[STORAGE_KEYS.SHORTLIST_DETAILS]) {
        loadDataAndRender().then(scheduleAutoRetrieve);
      }
      if (changes[STORAGE_KEYS.TRIPS]) {
        applyTripsData(changes[STORAGE_KEYS.TRIPS].newValue);
        updateTripsDropdown();
        renderTable();
        if (!document.querySelector(".trip-list-item.is-editing, .trip-list-item.is-confirming")) updateTripManagementList();
      }
    });

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.action === "listingDataUpdated") {
        loadDataAndRender();
        sendResponse({ success: true });
        return true;
      }
      if (message.action === "retrievalProgress") {
        updateProgressDisplay(message.progress);
        sendResponse({ success: true });
        return true;
      }
      if (message.action === "retrievalQueueEmpty") {
        hideRetrievingProgress();
        sendResponse({ success: true });
        return true;
      }
      return false;
    });
  }

  async function loadDataAndRender() {
    const data = await getStore([
      STORAGE_KEYS.SHORTLISTED,
      STORAGE_KEYS.SHORTLIST_DETAILS,
      STORAGE_KEYS.SHORTLIST_COMMENTS
    ]);

    shortlistedIds = data[STORAGE_KEYS.SHORTLISTED] || [];
    shortlistDetails = normalizeAll(data[STORAGE_KEYS.SHORTLIST_DETAILS] || {});
    comments = data[STORAGE_KEYS.SHORTLIST_COMMENTS] || {};

    updateTripsDropdown();
    renderTable();
  }

  function openRefreshModal(ids) {
    const modal = document.getElementById("refreshOverwriteModal");
    pendingRefreshIds = ids && ids.length > 0 ? ids : null;
    if (!modal) {
      retrieveListings(pendingRefreshIds || getFilteredIds(), "no");
      return;
    }
    const count = pendingRefreshIds ? pendingRefreshIds.length : 0;
    const title = document.getElementById("refreshOverwriteTitle");
    const scope = document.getElementById("refreshOverwriteScope");
    if (title) title.textContent = pendingRefreshIds ? `Refresh ${plural(count, "property")}` : "Refresh all data";
    if (scope) {
      scope.textContent = !pendingRefreshIds
        ? "Every property in the current view is opened briefly in a background tab to retrieve its latest price, availability, rating and amenities."
        : count === 1
          ? "The selected property is opened briefly in a background tab to retrieve its latest price, availability, rating and amenities."
          : `The ${count} selected properties are opened briefly in a background tab, one after another, to retrieve their latest prices, availability, ratings and amenities.`;
    }
    modal.classList.add("show");
  }

  function openTripsModal() {
    const modal = document.getElementById("tripsModal");
    if (!modal) return;
    hideTripsDropdown();
    closeSelectionMenus();
    modal.classList.add("show");
    updateTripManagementList();
  }

  function retrieveListings(ids, overwriteMode) {
    const listingsToRetrieve = ids
      .filter(id => /^listing_\d+$/.test(id))
      .map(id => ({ listingId: id, url: shortlistDetails[id]?.url || `https://www.airbnb.com/rooms/${id.slice(8)}` }));
    if (listingsToRetrieve.length === 0) return;

    listingsToRetrieve.forEach(l => {
      requestedThisSession.add(l.listingId);
      queuedListingIds.add(l.listingId);
    });
    updateRowStates();

    chrome.runtime.sendMessage({
      action: "retrieveDataForListings",
      listings: listingsToRetrieve,
      isRefresh: true,
      overwriteMode: overwriteMode || "no"
    });
    armStallWatchdog();
  }

  const RETRIEVE_BUTTON = {
    idle: {
      label: "Refresh all data",
      title: "Retrieve the latest details for every property in the selected trip",
      icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 11-3-6.7"></path><polyline points="21 3 21 9 15 9"></polyline></svg>'
    },
    running: {
      label: "Pause data retrieval",
      title: "Pause the retrieval. Everything retrieved so far is kept.",
      icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5.5" y="4" width="4.6" height="16" rx="1.3"></rect><rect x="13.9" y="4" width="4.6" height="16" rx="1.3"></rect></svg>'
    },
    paused: {
      label: "Resume data retrieval",
      title: "Continue retrieving the remaining properties",
      icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.5 5.2v13.6a1 1 0 0 0 1.52.85l11.1-6.8a1 1 0 0 0 0-1.7L9.02 4.35A1 1 0 0 0 7.5 5.2z"></path></svg>'
    }
  };

  function setRetrieveState(next) {
    const btn = document.getElementById("retrieveDataBtn");
    if (!btn || !RETRIEVE_BUTTON[next]) return;
    if (retrieveState === next && btn.dataset.state === next) return;
    const config = RETRIEVE_BUTTON[next];
    const from = btn.getBoundingClientRect().width;
    retrieveState = next;
    clearTimeout(retrieveWidthTimer);
    btn.style.width = "";
    btn.dataset.state = next;
    btn.title = config.title;
    btn.innerHTML = `${config.icon}<span>${config.label}</span>`;
    const to = btn.getBoundingClientRect().width;
    if (!from || Math.abs(to - from) < 1 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    btn.style.width = `${from}px`;
    btn.getBoundingClientRect();
    btn.style.width = `${to}px`;
    retrieveWidthTimer = setTimeout(() => {
      btn.style.width = "";
    }, 280);
  }

  function setRetrievalPaused(paused) {
    setRetrieveState(paused ? "paused" : "running");
    chrome.runtime.sendMessage({ action: paused ? "pauseRetrieval" : "resumeRetrieval" }, response => {
      if (chrome.runtime.lastError || !response) return;
      if (response.isProcessing && response.progress && response.progress.total > 0) updateProgressDisplay(response.progress);
      else hideRetrievingProgress();
    });
  }

  function updateProgressDisplay(progress) {
    const wrapper = document.getElementById("overallProgressWrapper");
    const countEl = document.getElementById("retrievingProgress");
    const fillEl = document.getElementById("overallProgressFill");

    if (!progress || !progress.total) {
      hideRetrievingProgress();
      return;
    }

    currentRefreshingListingId = progress.currentListingId || null;
    if (Array.isArray(progress.queue)) {
      queuedListingIds = new Set(progress.queue);
    }
    if (currentRefreshingListingId) queuedListingIds.delete(currentRefreshingListingId);

    armStallWatchdog();
    const pendingCount = Array.isArray(progress.queue) ? progress.queue.length : progress.total - progress.completed;
    setRetrieveState(pendingCount > 0 ? (progress.paused ? "paused" : "running") : "idle");
    if (wrapper) {
      wrapper.classList.add("show");
      wrapper.classList.toggle("is-paused", !!progress.paused && pendingCount > 0);
    }
    if (countEl) countEl.textContent = `${progress.completed} / ${progress.total}`;
    const phase = document.getElementById("refreshPhase");
    if (phase) phase.textContent = progress.paused ? "Paused" : progress.pausedUntil > Date.now() ? `Paused until ${new Date(progress.pausedUntil).toLocaleTimeString()}` : progress.phase === "retry" ? `Recovery ${progress.retry} of 5` : progress.phase === "readd" ? "Rebuilding listing" : "Retrieving property details";
    if (fillEl) {
      const pct = Math.min(100, Math.round((progress.completed / progress.total) * 100));
      fillEl.style.width = `${pct}%`;
    }

    updateRowStates();
  }

  function hideRetrievingProgress() {
    clearTimeout(stallTimer);
    currentRefreshingListingId = null;
    queuedListingIds = new Set();
    setRetrieveState("idle");
    const wrapper = document.getElementById("overallProgressWrapper");
    const fillEl = document.getElementById("overallProgressFill");
    if (wrapper) wrapper.classList.remove("is-paused");
    if (fillEl) fillEl.style.width = "100%";
    setTimeout(() => {
      if (wrapper) wrapper.classList.remove("show");
      if (fillEl) fillEl.style.width = "0%";
    }, 350);
    updateRowStates();
  }

  function getOverlayLayer() {
    const wrapper = document.querySelector(".table-wrapper");
    if (!wrapper) return null;
    let layer = wrapper.querySelector(".row-overlay-layer");
    if (!layer) {
      layer = document.createElement("div");
      layer.className = "row-overlay-layer";
      wrapper.appendChild(layer);
      wrapper.addEventListener("scroll", () => positionRowOverlays(), { passive: true });
      if (typeof ResizeObserver === "function") {
        const tbody = document.getElementById("shortlistBody");
        const ro = new ResizeObserver(() => positionRowOverlays());
        if (tbody) ro.observe(tbody);
        ro.observe(wrapper);
      }
    }
    return layer;
  }

  function updateRowStates() {
    const layer = getOverlayLayer();
    if (!layer) return;
    const wanted = new Map();
    document.querySelectorAll("#shortlistBody tr").forEach(row => {
      const id = row.dataset.listingId;
      const isActive = id === currentRefreshingListingId;
      const isQueued = !isActive && queuedListingIds.has(id);
      row.classList.toggle("row-refreshing", isActive);
      row.classList.toggle("row-queued", isQueued);
      if ((isActive || isQueued) && !row.classList.contains("row-hidden")) wanted.set(id, isActive ? "active" : "queued");
    });

    layer.querySelectorAll(".row-overlay").forEach(el => {
      if (wanted.get(el.dataset.listingId) !== el.dataset.state) el.remove();
    });
    wanted.forEach((state, id) => {
      if (layer.querySelector(`.row-overlay[data-listing-id="${CSS.escape(id)}"]`)) return;
      const el = document.createElement("div");
      el.className = `row-overlay is-${state}`;
      el.dataset.listingId = id;
      el.dataset.state = state;
      el.innerHTML =
        state === "active"
          ? '<div class="row-overlay-pill"><span class="row-overlay-spinner"></span><span>Updating property details</span></div>'
          : '<div class="row-overlay-pill is-queued"><span class="row-overlay-dots"><i></i><i></i><i></i></span><span>In queue</span></div>';
      layer.appendChild(el);
    });
    positionRowOverlays();
  }

  function positionRowOverlays() {
    const wrapper = document.querySelector(".table-wrapper");
    const layer = wrapper && wrapper.querySelector(".row-overlay-layer");
    if (!layer) return;
    const wrapperRect = wrapper.getBoundingClientRect();
    layer.querySelectorAll(".row-overlay").forEach(el => {
      const row = document.querySelector(`#shortlistBody tr[data-listing-id="${CSS.escape(el.dataset.listingId)}"]`);
      if (!row) {
        el.remove();
        return;
      }
      const rect = row.getBoundingClientRect();
      el.style.top = `${rect.top - wrapperRect.top + wrapper.scrollTop}px`;
      el.style.height = `${rect.height}px`;
      el.style.left = `${wrapper.scrollLeft}px`;
      el.style.width = `${wrapper.clientWidth}px`;
    });
  }

  function renderImages(container, details) {
    container.innerHTML = "";
    container.classList.toggle("is-removed", !!details.isRemoved);
    const images = (details.images || (details.imageUrl ? [details.imageUrl] : [])).slice(0, imageCount);
    if (images.length === 0) container.innerHTML = '<span class="image-placeholder">No image</span>';
    images.forEach((src, index) => {
      const img = document.createElement("img");
      img.src = src;
      img.alt = `Property photo ${index + 1}`;
      img.className = "property-image";
      img.loading = "lazy";
      img.decoding = "async";
      if (!details.url) {
        container.appendChild(img);
        return;
      }
      const link = document.createElement("a");
      link.href = details.url;
      link.className = "property-image-link";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.appendChild(img);
      container.appendChild(link);
    });
    if (!details.isRemoved) return;
    const pill = document.createElement("span");
    pill.className = "removed-pill";
    pill.textContent = Math.max(1, images.length) * IMAGE_SIZES[rowSize] >= 120 ? "No longer on Airbnb" : "Removed";
    pill.title = "This property is no longer listed on Airbnb";
    container.appendChild(pill);
  }

  function updateImageContainers() {
    document.querySelectorAll("#shortlistBody .image-container").forEach(container => {
      const row = container.closest("tr");
      renderImages(container, (row && shortlistDetails[row.dataset.listingId]) || {});
    });
  }

  function showColumnModal() {
    const modal = document.getElementById("columnModal");
    const columnList = document.getElementById("columnList");
    if (!columnList) return;

    columnList.innerHTML = "";

    columns.forEach(col => {
      if (col.id === "grabber" || col.id === "number" || col.id === "actions") {
        return;
      }

      const item = document.createElement("div");
      item.className = "column-item";
      item.draggable = true;
      item.dataset.columnId = col.id;

      item.innerHTML = `
        <span class="column-item-drag">⋮⋮</span>
        <div class="column-item-toggle">
          <input type="checkbox" ${col.visible ? "checked" : ""} data-column-id="${col.id}">
        </div>
        <span class="column-item-label">${col.label || col.id}</span>
      `;

      const checkbox = item.querySelector('input[type="checkbox"]');
      checkbox.addEventListener("change", e => {
        const columnId = e.target.dataset.columnId;
        const column = columns.find(c => c.id === columnId);
        if (column) {
          column.visible = e.target.checked;
        }
      });

      item.addEventListener("dragstart", e => {
        e.dataTransfer.effectAllowed = "move";
        item.classList.add("dragging");
        e.dataTransfer.setData("columnId", col.id);
      });

      item.addEventListener("dragend", () => {
        item.classList.remove("dragging");
      });

      item.addEventListener("dragover", e => {
        e.preventDefault();
        const draggingItem = columnList.querySelector(".dragging");
        if (!draggingItem || draggingItem === item) return;

        const items = Array.from(columnList.querySelectorAll(".column-item:not(.dragging)"));
        const currentIndex = items.indexOf(item);
        if (currentIndex >= 0) {
          columnList.insertBefore(draggingItem, item);
        }
      });

      item.addEventListener("drop", e => {
        e.preventDefault();
      });

      columnList.appendChild(item);
    });

    if (modal) modal.classList.add("show");
  }

  async function saveColumnConfig() {
    const columnList = document.getElementById("columnList");
    if (!columnList) return;

    const items = Array.from(columnList.querySelectorAll(".column-item"));
    const newOrder = items.map(item => item.dataset.columnId);

    const reorderedColumns = [];
    reorderedColumns.push(columns.find(c => c.id === "grabber"));
    reorderedColumns.push(columns.find(c => c.id === "number"));

    newOrder.forEach(id => {
      const col = columns.find(c => c.id === id);
      if (col) reorderedColumns.push(col);
    });

    const actionsCol = columns.find(c => c.id === "actions");
    if (actionsCol) reorderedColumns.push(actionsCol);

    columns = reorderedColumns;
    await setStore({ [STORAGE_KEYS.COLUMN_CONFIG]: columns });
  }

  function showFilterModal(columnId, thElement) {
    const filterModal = document.getElementById("filterModal");
    if (!filterModal) return;

    activeFilterModal = columnId;
    const column = columns.find(c => c.id === columnId);
    if (!column) return;

    const sortSection = document.getElementById("sortSection");
    const filterSection = document.getElementById("filterSection");
    const filterInputContainer = document.getElementById("filterInputContainer");

    filterInputContainer.innerHTML = "";
    filterInputContainer.className = "";

    filterSection.querySelectorAll(".filter-checkbox-option, .filter-status-group").forEach(cb => cb.remove());

    if (canSort(column)) {
      sortSection.style.display = "block";
      setupSortButtons(columnId);
    } else {
      sortSection.style.display = "none";
    }

    if (column.filterable) {
      if (column.filterType === "text") {
        filterSection.style.display = "none";
        filterInputContainer.classList.add("comment-search");

        const input = document.createElement("input");
        input.type = "text";
        input.placeholder = `Search ${column.label.toLowerCase()}...`;
        input.value = filters[columnId] || "";
        input.addEventListener("input", e => {
          filters[columnId] = e.target.value;
          applyFilters();
          updateFilterIndicator(columnId);
        });
        filterInputContainer.appendChild(input);
        filterSection.parentElement.appendChild(filterInputContainer);
      } else {
        filterSection.style.display = "block";
        const filterSectionTitle = filterSection.querySelector(".filter-section-title");

        if (column.filterType === "number") {
          if (filterSectionTitle) filterSectionTitle.style.display = "block";
          filterSection.appendChild(filterInputContainer);

          const input = document.createElement("input");
          input.type = "number";
          input.placeholder = `Minimum ${column.label.toLowerCase()}`;
          input.value = filters[columnId] || "";
          input.addEventListener("input", e => {
            filters[columnId] = e.target.value;
            applyFilters();
            updateFilterIndicator(columnId);
          });
          filterInputContainer.appendChild(input);
        } else if (column.filterType === "number-range") {
          if (filterSectionTitle) filterSectionTitle.style.display = "block";
          filterSection.appendChild(filterInputContainer);

          const minInput = document.createElement("input");
          minInput.type = "number";
          minInput.placeholder = "Minimum price";
          minInput.style.marginBottom = "8px";
          const filterValue = filters[columnId] || {};
          minInput.value = filterValue.min || "";
          minInput.addEventListener("input", e => {
            if (!filters[columnId]) filters[columnId] = {};
            filters[columnId].min = e.target.value;
            applyFilters();
            updateFilterIndicator(columnId);
          });

          const maxInput = document.createElement("input");
          maxInput.type = "number";
          maxInput.placeholder = "Maximum price";
          maxInput.value = filterValue.max || "";
          maxInput.addEventListener("input", e => {
            if (!filters[columnId]) filters[columnId] = {};
            filters[columnId].max = e.target.value;
            applyFilters();
            updateFilterIndicator(columnId);
          });

          filterInputContainer.appendChild(minInput);
          filterInputContainer.appendChild(maxInput);

          const offMarketOption = document.createElement("label");
          offMarketOption.className = "filter-checkbox-option filter-off-market";
          offMarketOption.title = "Hide properties that cannot be booked for their dates or are no longer listed on Airbnb";
          offMarketOption.innerHTML = `<input type="checkbox" ${hideUnavailable ? "checked" : ""}><span>Hide unavailable and removed</span>`;
          const hideBox = offMarketOption.querySelector("input");

          const statusGroup = document.createElement("div");
          statusGroup.className = "filter-status-group";
          const statusTitle = document.createElement("div");
          statusTitle.className = "filter-subtitle";
          statusTitle.textContent = "Show only";
          statusGroup.appendChild(statusTitle);

          const unavailOption = document.createElement("label");
          unavailOption.className = "filter-checkbox-option";
          unavailOption.title = "Show properties unavailable for their selected dates";
          unavailOption.innerHTML = `<input type="checkbox" ${filterValue.unavailable ? "checked" : ""}><span>Unavailable listings</span>`;
          const unavailBox = unavailOption.querySelector("input");

          const removedOption = document.createElement("label");
          removedOption.className = "filter-checkbox-option";
          removedOption.title = "Show properties that are no longer listed on Airbnb";
          removedOption.innerHTML = `<input type="checkbox" ${filterValue.removed ? "checked" : ""}><span>Removed listings</span>`;
          const removedBox = removedOption.querySelector("input");

          hideBox.addEventListener("change", async e => {
            const checked = e.target.checked;
            if (checked && filters[columnId]) {
              filters[columnId].unavailable = false;
              filters[columnId].removed = false;
              unavailBox.checked = false;
              removedBox.checked = false;
            }
            await setHideUnavailable(checked);
            updateFilterIndicator(columnId);
          });

          const onStatusChange = async (key, checked) => {
            if (!filters[columnId]) filters[columnId] = {};
            filters[columnId][key] = checked;
            if (checked && hideUnavailable) {
              hideBox.checked = false;
              await setHideUnavailable(false);
            } else {
              applyFilters();
            }
            updateFilterIndicator(columnId);
          };

          unavailBox.addEventListener("change", e => onStatusChange("unavailable", e.target.checked));
          removedBox.addEventListener("change", e => onStatusChange("removed", e.target.checked));

          statusGroup.appendChild(unavailOption);
          statusGroup.appendChild(removedOption);
          filterSection.appendChild(offMarketOption);
          filterSection.appendChild(statusGroup);
        } else if (column.filterType === "checkbox") {
          if (filterSectionTitle) filterSectionTitle.style.display = "block";
          const filterValue = filters[columnId] || { yes: false, no: false };

          const yesOption = document.createElement("div");
          yesOption.className = "filter-checkbox-option";
          yesOption.innerHTML = `
            <input type="checkbox" id="filter-${columnId}-yes" ${filterValue.yes ? "checked" : ""}>
            <label for="filter-${columnId}-yes">Yes</label>
          `;

          const noOption = document.createElement("div");
          noOption.className = "filter-checkbox-option";
          noOption.innerHTML = `
            <input type="checkbox" id="filter-${columnId}-no" ${filterValue.no ? "checked" : ""}>
            <label for="filter-${columnId}-no">No</label>
          `;

          const yesCheckbox = yesOption.querySelector("input");
          const noCheckbox = noOption.querySelector("input");

          yesCheckbox.addEventListener("change", e => {
            if (!filters[columnId]) filters[columnId] = { yes: false, no: false };
            filters[columnId].yes = e.target.checked;
            applyFilters();
            updateFilterIndicator(columnId);
          });

          noCheckbox.addEventListener("change", e => {
            if (!filters[columnId]) filters[columnId] = { yes: false, no: false };
            filters[columnId].no = e.target.checked;
            applyFilters();
            updateFilterIndicator(columnId);
          });

          filterSection.appendChild(yesOption);
          filterSection.appendChild(noOption);
        }
      }
    } else {
      filterSection.style.display = "none";
    }

    const rect = thElement.getBoundingClientRect();
    filterModal.style.left = `${rect.left}px`;
    filterModal.style.top = `${rect.bottom + 4}px`;
    filterModal.classList.add("show");
  }

  function hideFilterModal() {
    const filterModal = document.getElementById("filterModal");
    if (filterModal) {
      filterModal.classList.remove("show");
      const filterSection = document.getElementById("filterSection");
      filterSection.querySelectorAll(".filter-checkbox-option, .filter-status-group").forEach(option => option.remove());
      const filterInputContainer = document.getElementById("filterInputContainer");
      filterInputContainer.innerHTML = "";
      filterInputContainer.className = "";
    }
    activeFilterModal = null;
  }

  function setupSortButtons(columnId) {
    const sortButtons = document.querySelectorAll('.filter-option[data-action^="sort"]');
    sortButtons.forEach(btn => {
      btn.onclick = () => {
        const action = btn.dataset.action;
        if (action === "sort-asc") {
          currentSort = { column: columnId, direction: "asc" };
        } else if (action === "sort-desc") {
          currentSort = { column: columnId, direction: "desc" };
        } else if (action === "sort-clear") {
          currentSort = { column: null, direction: null };
        }
        updateSortIndicators();
        renderTable();
        hideFilterModal();
      };
    });
  }

  function updateFilterIndicator(columnId) {
    const thContent = document.querySelector(`.th-content[data-column-id="${columnId}"]`);
    if (!thContent) return;

    const filterValue = filters[columnId];
    let hasFilter = false;

    if (typeof filterValue === "object" && filterValue !== null) {
      if (filterValue.min || filterValue.max || filterValue.yes || filterValue.no || filterValue.unavailable || filterValue.removed) {
        hasFilter = true;
      }
    } else {
      hasFilter = !!filterValue;
    }
    if (columnId === "price" && hideUnavailable) hasFilter = true;

    const existingFilterIcon = thContent.querySelector(".filter-icon");

    if (hasFilter) {
      thContent.classList.add("has-filter");
      if (!existingFilterIcon) {
        const filterIcon = document.createElement("span");
        filterIcon.className = "filter-icon";
        filterIcon.innerHTML = `
          <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M3 4.5h18M7.5 9h9M10.5 13.5h3" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
          </svg>
        `;
        thContent.appendChild(filterIcon);
      }
    } else {
      thContent.classList.remove("has-filter");
      if (existingFilterIcon) {
        existingFilterIcon.remove();
      }
    }
  }

  function startResize(e, columnId) {
    e.preventDefault();
    e.stopPropagation();
    const th = document.querySelector(`th[data-column-id="${columnId}"]`);
    if (!th) return;
    resizing = { columnId, th, startX: e.pageX, startWidth: th.offsetWidth, width: th.offsetWidth };
    const absorber = headerCells().filter(cell => cell !== th && !FIXED_COLUMNS.includes(cell.dataset.columnId)).pop();
    if (absorber) absorber.style.width = "";
    e.target.classList.add("resizing");
  }

  function handleResize(e) {
    if (!resizing) return;
    resizing.width = Math.max(40, resizing.startWidth + e.pageX - resizing.startX);
    resizing.th.style.width = `${resizing.width}px`;
  }

  function stopResize() {
    if (!resizing) return;
    const { columnId, width } = resizing;
    resizing = null;
    lastResizeAt = performance.now();
    const handle = document.querySelector(".resize-handle.resizing");
    if (handle) handle.classList.remove("resizing");

    if (columnId === "image") {
      chooseImageCount(imagesThatFit(rowSize, width));
      return;
    }
    const column = columns.find(c => c.id === columnId);
    if (column) column.userWidth = Math.round(width);
    layoutMode = "manual";
    preferredLayout = { size: rowSize, count: imageCount };
    fitLayout();
  }

  function updateSortIndicators() {
    document.querySelectorAll(".th-content").forEach(content => {
      const indicator = content.querySelector(".sort-indicator");
      if (indicator) {
        if (content.dataset.columnId === currentSort.column) {
          content.classList.add("has-sort");
          indicator.textContent = currentSort.direction === "asc" ? "▲" : "▼";
        } else {
          content.classList.remove("has-sort");
          indicator.textContent = "";
        }
      }
    });
  }

  function getBedText(details) {
    if (!details) return "";
    if (details.userBeds !== undefined && details.userBeds !== null) {
      return details.userBeds;
    }
    const beds = details.beds || {};
    const parts = [];
    BED_TYPES.forEach(type => {
      const count = beds[type];
      if (count > 0) {
        const typeCapitalized = type.charAt(0).toUpperCase() + type.slice(1);
        parts.push(`${count} ${typeCapitalized}`);
      }
    });
    return parts.join(", ");
  }

  function getTotalBeds(details) {
    if (!details) return 0;
    if (details.userBeds) return 1;
    const beds = details.beds || {};
    return BED_TYPES.reduce((acc, type) => acc + (beds[type] || 0), 0);
  }

  function getDisplayedPriceString(details) {
    if (!details) return null;
    if (details.manualPrice && String(details.manualPrice).trim() !== "") {
      return String(details.manualPrice).trim();
    }
    if (details.isUnavailable) return null;
    return details.price || null;
  }

  function priceIssueOf(details) {
    const issue = details && details.priceIssue;
    if (!issue || details.isRemoved || details.isUnavailable || getDisplayedPriceString(details)) return null;
    const period = details.bookingPeriod || extractBookingPeriodFromUrl(details.url);
    if (!period || issue.checkin !== period.checkin || issue.checkout !== period.checkout) return null;
    return issue;
  }

  function priceIssueLabel(issue) {
    return issue.minNights ? `Min. ${issue.minNights} nights` : "Dates not bookable";
  }

  function priceIssueTitle(issue) {
    if (issue.minNights) {
      const nights = Number(issue.nights) || 0;
      return `The host now requires a minimum stay of ${issue.minNights} nights. Your dates cover ${nights} night${nights === 1 ? "" : "s"}, so Airbnb shows no price for them. Change the dates to get a price. `;
    }
    return "Airbnb no longer accepts these dates for this property, so there is no price to show. Change the dates to get a price. ";
  }

  function buildGroups() {
    const groups = new Map([[null, []]]);
    trips.forEach(trip => groups.set(trip.id, []));
    shortlistedIds.forEach(id => (groups.get(propertyTrips[id]) || groups.get(null)).push(id));
    return groups;
  }

  function computeRanks(groups = buildGroups()) {
    const ranks = {};
    groups.forEach(ids =>
      ids.forEach((id, index) => {
        ranks[id] = index + 1;
      })
    );
    return ranks;
  }

  const groupedOrder = groups => Array.from(groups.values()).flat();

  function customAllOrder() {
    if (allOrder.length === 0) return allOrder;
    const known = new Set(shortlistedIds);
    return allOrder.filter(id => known.has(id));
  }

  function allViewOrder(groups) {
    const grouped = groupedOrder(groups);
    const custom = customAllOrder();
    if (custom.length === 0) return grouped;
    const placed = new Set(custom);
    return [...custom, ...grouped.filter(id => !placed.has(id))];
  }

  function getFilteredIds() {
    const groups = buildGroups();
    const ids = activeTrip === null ? allViewOrder(groups) : groups.get(activeTrip === "unassigned" ? null : activeTrip) || [];
    return hideUnavailable ? ids.filter(id => !Model.isOffMarket(shortlistDetails[id])) : ids;
  }

  function passesFilters(listingId) {
    const currentDetails = shortlistDetails[listingId];
    const comment = comments[listingId] || "";
    let show = true;

    Object.entries(filters).forEach(([columnId, filterValue]) => {
      if (!filterValue) return;

      if (typeof filterValue === "object" && filterValue !== null) {
        if (columnId === "price") {
          const hasMin = filterValue.min !== undefined && filterValue.min !== "";
          const hasMax = filterValue.max !== undefined && filterValue.max !== "";
          const wantUnavailable = !!filterValue.unavailable;
          const wantRemoved = !!filterValue.removed;
          const wantStatus = wantUnavailable || wantRemoved;
          const isRemoved = !!(currentDetails && currentDetails.isRemoved === true);
          const isUnavailableOnly = !!(currentDetails && currentDetails.isUnavailable === true && !isRemoved);
          const matchesStatus = (wantUnavailable && isUnavailableOnly) || (wantRemoved && isRemoved);

          if (wantStatus && !hasMin && !hasMax) {
            if (!matchesStatus) show = false;
          } else if (hasMin || hasMax) {
            if (wantStatus && matchesStatus) {
              return;
            }
            const pStr = getDisplayedPriceString(currentDetails);
            const priceValue = pStr ? extractNumericPrice(pStr) : null;
            if (!priceValue) {
              show = false;
            } else {
              if (hasMin) {
                const minPrice = parseFloat(filterValue.min);
                if (Number.isFinite(minPrice) && priceValue < minPrice) show = false;
              }
              if (hasMax) {
                const maxPrice = parseFloat(filterValue.max);
                if (Number.isFinite(maxPrice) && priceValue > maxPrice) show = false;
              }
            }
          }
        } else if (filterValue.yes || filterValue.no) {
          const amenityValue = getAmenityValue(currentDetails, columnId);
          if (filterValue.yes && filterValue.no) {
            return;
          } else if (filterValue.yes && amenityValue !== true) {
            show = false;
          } else if (filterValue.no && amenityValue !== false) {
            show = false;
          }
        }
      } else {
        switch (columnId) {
          case "rating":
            if (currentDetails?.rating) {
              const minRating = parseFloat(filterValue);
              if (currentDetails.rating < minRating) show = false;
            }
            break;
          case "beds":
            if (filterValue) {
              const searchTerm = filterValue.toLowerCase();
              const bedText = getBedText(currentDetails).toLowerCase();
              if (!bedText.includes(searchTerm)) show = false;
            }
            break;
          case "comments":
            if (filterValue) {
              const searchTerm = filterValue.toLowerCase();
              if (!comment.toLowerCase().includes(searchTerm)) show = false;
            }
            break;
        }
      }
    });

    return show;
  }

  function applyFilters() {
    document.querySelectorAll("#shortlistBody tr").forEach(row => {
      row.classList.toggle("row-hidden", !passesFilters(row.dataset.listingId));
    });
    syncSelection();
  }

  function extractNumericPrice(priceString) {
    return Model.parseAmount(priceString);
  }

  function extractCurrency(priceString) {
    return Model.currencyOf(priceString) || "$";
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function extractBookingPeriodFromUrl(url) {
    if (!url) return null;
    try {
      const urlObj = new URL(url);
      let checkin = urlObj.searchParams.get("check_in") || urlObj.searchParams.get("checkin");
      let checkout = urlObj.searchParams.get("check_out") || urlObj.searchParams.get("checkout");
      if (checkin && checkout) {
        return { checkin, checkout };
      }
    } catch (e) {}
    return null;
  }

  function getAmenityValue(details, amenityType) {
    if (!details) return null;

    if (amenityType === "location") {
      return !!parsePositionValue(details.position);
    }

    if (details.amenityOverrides && Object.prototype.hasOwnProperty.call(details.amenityOverrides, amenityType)) {
      return details.amenityOverrides[amenityType];
    }

    if (amenityType === "cancellation") {
      return Model.cancellationView(details).value;
    }

    return Model.amenityState(details, amenityType);
  }

  function sortValue(id, column, gridOrder) {
    const details = shortlistDetails[id] || {};
    switch (column) {
      case "number":
        return gridOrder.get(id);
      case "price":
        return extractNumericPrice(getDisplayedPriceString(details)) || 0;
      case "rating":
        return details.rating || 0;
      case "beds":
        return getTotalBeds(details);
      case "travel":
        return Travel ? Travel.sortValue(id) : 0;
      default: {
        const value = getAmenityValue(details, column);
        return value === true ? 2 : value === false ? 1 : 0;
      }
    }
  }

  function getSortedIds() {
    const ids = getFilteredIds();
    const { column, direction } = currentSort;
    if (!column) return ids;
    const gridOrder = new Map(groupedOrder(buildGroups()).map((id, index) => [id, index]));
    const position = new Map(ids.map((id, index) => [id, index]));
    const values = new Map(ids.map(id => [id, sortValue(id, column, gridOrder)]));
    const factor = direction === "asc" ? 1 : -1;
    return [...ids].sort((a, b) => (values.get(a) - values.get(b)) * factor || position.get(a) - position.get(b));
  }

  function tripKeyOf(listingId) {
    const tripId = propertyTrips[listingId];
    return trips.some(trip => trip.id === tripId) ? tripId : null;
  }

  function rankWithinTrips(orderedIds, movedIds) {
    const position = new Map(orderedIds.map((id, index) => [id, index]));
    const moved = new Set(movedIds && movedIds.length ? movedIds : orderedIds);
    let next = shortlistedIds.slice();
    buildGroups().forEach(ids => {
      if (!ids.some(id => moved.has(id))) return;
      const inView = ids.filter(id => position.has(id));
      if (inView.length < 2) return;
      const members = new Set(inView);
      const queue = inView.slice().sort((a, b) => position.get(a) - position.get(b));
      next = next.map(id => (members.has(id) ? queue.shift() : id));
    });
    return next;
  }

  async function reorderView(orderedIds, movedIds) {
    currentSort = { column: null, direction: null };
    if (activeTrip === null) {
      shortlistedIds = rankWithinTrips(orderedIds, movedIds);
      allOrder = [];
      renderTable();
      await setStore({ [STORAGE_KEYS.SHORTLISTED]: shortlistedIds });
      await saveViewerSettings();
      return;
    }
    const moved = new Set(orderedIds);
    const queue = [...orderedIds];
    shortlistedIds = shortlistedIds.map(id => (moved.has(id) ? queue.shift() : id));
    renderTable();
    await setStore({ [STORAGE_KEYS.SHORTLISTED]: shortlistedIds });
  }

  const moveToTop = listingId => reorderView([listingId, ...getFilteredIds().filter(id => id !== listingId)], [listingId]);
  const moveToBottom = listingId => reorderView([...getFilteredIds().filter(id => id !== listingId), listingId], [listingId]);

  async function restoreDefaultOrder() {
    allOrder = [];
    renderTable();
    await saveViewerSettings();
  }

  function updateOrderNotice() {
    const notice = document.getElementById("orderNotice");
    if (notice) notice.classList.toggle("show", activeTrip === null && !currentSort.column && customAllOrder().length > 0);
  }

  function groupHeadings(ids) {
    const headings = new Map();
    if (activeTrip !== null || currentSort.column || trips.length === 0 || customAllOrder().length > 0) return headings;
    const names = new Map(trips.map(trip => [trip.id, trip.name]));
    const keyOf = id => (names.has(propertyTrips[id]) ? propertyTrips[id] : null);
    const counts = new Map();
    ids.forEach(id => counts.set(keyOf(id), (counts.get(keyOf(id)) || 0) + 1));
    let previous;
    ids.forEach(id => {
      const key = keyOf(id);
      if (key !== previous) headings.set(id, { name: key === null ? "Unassigned" : names.get(key), count: counts.get(key) });
      previous = key;
    });
    return headings;
  }

  function buildGroupRow(heading, span) {
    const row = document.createElement("tr");
    row.className = "group-row";
    const cell = document.createElement("td");
    cell.colSpan = span;
    const name = document.createElement("span");
    name.className = "group-row-name";
    name.textContent = heading.name;
    const count = document.createElement("span");
    count.className = "group-row-count";
    count.textContent = plural(heading.count, "property");
    cell.append(name, count);
    row.appendChild(cell);
    return row;
  }

  function renderTable() {
    if (dragState) {
      renderDeferred = true;
      return;
    }
    const headerRow = document.getElementById("headerRow");
    const tbody = document.getElementById("shortlistBody");
    const emptyState = document.getElementById("emptyState");
    const tableWrapper = document.querySelector(".table-wrapper");
    const table = document.querySelector(".shortlist-table");

    if (!headerRow || !tbody) return;

    if (table) {
      table.dataset.rowSize = rowSize;
    }

    if (currentSort.column === "travel" && !canSort({ id: "travel" })) currentSort = { column: null, direction: null };
    headerRow.innerHTML = "";
    tbody.innerHTML = "";
    updateOrderNotice();

    const idsToShow = getFilteredIds();

    if (idsToShow.length === 0) {
      const noProperties = shortlistedIds.length === 0;
      const onlyHidden = !noProperties && hideUnavailable && activeTripHasProperties();
      const emptyTrip = !noProperties && !onlyHidden && isActiveCustomTripEmpty();
      const showTutorial = noProperties && !!window.WhereTutorial;
      if (emptyState) {
        emptyState.classList.add("show");
        emptyState.classList.toggle("is-filtered", onlyHidden);
        emptyState.classList.toggle("is-empty-trip", emptyTrip);
        emptyState.classList.toggle("is-tutorial", showTutorial);
        if (!emptyTrip && !showTutorial) {
          const defaultBox = document.getElementById("emptyStateDefault");
          const heading = defaultBox ? defaultBox.querySelector("h2") : emptyState.querySelector("h2");
          const copy = defaultBox ? defaultBox.querySelector("p") : emptyState.querySelector("p");
          if (heading) {
            heading.textContent = onlyHidden
              ? "Every property in this view is hidden"
              : activeTrip === "unassigned"
                ? "No unassigned properties"
                : "No shortlisted properties";
          }
          if (copy) {
            copy.textContent = onlyHidden
              ? "The properties here are unavailable for their selected dates or no longer listed on Airbnb."
              : activeTrip === "unassigned"
                ? "Every shortlisted property is already assigned to a trip."
                : "Shortlist properties while browsing Airbnb to compare them here.";
          }
        }
        renderEmptyTripGuide(emptyTrip);
        renderShortlistTutorial(showTutorial);
      }
      if (tableWrapper) tableWrapper.style.display = "none";
      syncSelection();
      return;
    }

    if (emptyState) {
      emptyState.classList.remove("show", "is-empty-trip", "is-filtered", "is-tutorial");
      renderEmptyTripGuide(false);
      renderShortlistTutorial(false);
    }
    if (tableWrapper) tableWrapper.style.display = "block";

    const visibleColumns = shownColumns();

    visibleColumns.forEach(col => {
      const th = document.createElement("th");
      th.className = `col-${col.id}`;
      th.dataset.columnId = col.id;

      const wrapper = document.createElement("div");
      wrapper.className = `th-wrapper align-${col.align}`;

      const content = document.createElement("div");
      content.className = "th-content";
      content.dataset.columnId = col.id;

      if (canSort(col) || col.filterable) {
        content.style.cursor = "pointer";
        content.addEventListener("click", e => {
          e.stopPropagation();
          showFilterModal(col.id, th);
        });
      }

      const label = document.createElement("span");
      label.textContent = col.shortLabel || col.label;
      if (col.id === "travel") {
        content.title = canSort(col) ? "Travel time to the place of this trip. Click to sort." : "Travel times to the places of each trip. Sorting is available when you view a trip that has exactly one place.";
      }
      if (col.id === "booking") {
        content.classList.add("is-period");
        content.title = "Change the travel dates for every property in this view";
        label.className = "th-period-trigger";
        label.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/></svg><span></span>`;
        label.lastChild.textContent = col.shortLabel || col.label;
        content.addEventListener("click", e => {
          e.stopPropagation();
          openTripPeriodPicker(th);
        });
      }
      content.appendChild(label);
      if (canSort(col)) {
        const indicator = document.createElement("span");
        indicator.className = "sort-indicator";
        content.appendChild(indicator);
      }

      wrapper.appendChild(content);

      if (!FIXED_COLUMNS.includes(col.id)) {
        const resizeHandle = document.createElement("div");
        resizeHandle.className = "resize-handle";
        resizeHandle.addEventListener("mousedown", e => startResize(e, col.id));
        wrapper.appendChild(resizeHandle);
      }

      th.appendChild(wrapper);

      th.addEventListener("mouseenter", () => {
        const currentHandle = th.querySelector(".resize-handle");
        if (currentHandle) currentHandle.classList.add("highlight");
        const prevTh = th.previousElementSibling;
        if (prevTh) {
          const prevHandle = prevTh.querySelector(".resize-handle");
          if (prevHandle) prevHandle.classList.add("highlight");
        }
      });

      th.addEventListener("mouseleave", () => {
        const currentHandle = th.querySelector(".resize-handle");
        if (currentHandle) currentHandle.classList.remove("highlight");
        const prevTh = th.previousElementSibling;
        if (prevTh) {
          const prevHandle = prevTh.querySelector(".resize-handle");
          if (prevHandle) prevHandle.classList.remove("highlight");
        }
      });

      headerRow.appendChild(th);
    });

    const sortedIds = getSortedIds();
    const numbers = computeRowNumbers(sortedIds);
    const headings = groupHeadings(sortedIds);

    sortedIds.forEach(listingId => {
      if (headings.has(listingId)) tbody.appendChild(buildGroupRow(headings.get(listingId), visibleColumns.length));
      const details = shortlistDetails[listingId] || {};
      const comment = comments[listingId] || "";
      const overrides = details.manualOverrides || {};
      const amenityOverrides = details.amenityOverrides || {};

      const bookingPeriod = details.bookingPeriod || extractBookingPeriodFromUrl(details.url);
      const displayPrice = getDisplayedPriceString(details);

      const row = document.createElement("tr");
      row.dataset.listingId = listingId;
      row.draggable = true;
      if (currentRefreshingListingId === listingId) {
        row.classList.add("row-refreshing");
      }

      visibleColumns.forEach(col => {
        const td = document.createElement("td");
        td.className = `col-${col.id} align-${col.align}`;

        switch (col.id) {
          case "grabber": {
            const grabberDiv = document.createElement("div");
            grabberDiv.className = "grabber-container";

            const upChevron = document.createElement("button");
            upChevron.className = "chevron-btn chevron-up";
            upChevron.title = "Move to top";
            upChevron.addEventListener("click", e => {
              e.stopPropagation();
              moveToTop(listingId);
            });

            const grabber = document.createElement("span");
            grabber.className = "grabber";
            grabber.textContent = "⋮⋮";

            const downChevron = document.createElement("button");
            downChevron.className = "chevron-btn chevron-down";
            downChevron.title = "Move to bottom";
            downChevron.addEventListener("click", e => {
              e.stopPropagation();
              moveToBottom(listingId);
            });

            grabberDiv.appendChild(upChevron);
            grabberDiv.appendChild(grabber);
            grabberDiv.appendChild(downChevron);
            td.appendChild(grabberDiv);
            break;
          }

          case "number": {
            td.innerHTML = `<div class="number-cell" title="Click to select this property. Ctrl+click or Shift+click anywhere on a row selects several.">#${numbers[listingId]}</div>`;
            break;
          }

          case "image": {
            const imageContainer = document.createElement("div");
            imageContainer.className = "image-container";
            renderImages(imageContainer, details);
            td.appendChild(imageContainer);
            if (details.refreshRecovery?.state === "attention") {
              const warning = document.createElement("button");
              warning.className = "wbb-repair-note";
              warning.textContent = "Needs attention";
              warning.title = `${details.refreshRecovery.reason}. Saved information was kept. Click to start a new refresh.`;
              warning.addEventListener("click", e => { e.stopPropagation(); openRefreshModal([listingId]); });
              td.appendChild(warning);
            }
            break;
          }

          case "price": {
            td.classList.add("editable-cell");
            let formatted = "N/A";
            const priceIssue = priceIssueOf(details);
            if (displayPrice && typeof displayPrice === "string") {
              const priceNum = extractNumericPrice(displayPrice);
              const currency = extractCurrency(displayPrice);
              formatted = priceNum ? formatPrice(priceNum, currency) : escapeHtml(displayPrice);
            } else if (details.isRemoved) {
              formatted = '<span class="price-unavailable">Removed</span>';
            } else if (details.isUnavailable) {
              formatted = '<span class="price-unavailable">Unavailable</span>';
            } else if (priceIssue) {
              formatted = `<span class="price-unavailable price-min-stay">${escapeHtml(priceIssueLabel(priceIssue))}</span>`;
            } else if (details.priceStatus === "pending") {
              formatted = '<span class="price-pending">Checking...</span>';
            }
            const dot = overrides.price ? '<span class="manual-override-dot" title="Edited manually"></span>' : "";
            td.innerHTML = `
              <button type="button" class="price-trigger-btn" title="${details.isRemoved ? "No longer on Airbnb. " : details.isUnavailable ? "Not available for the selected dates. " : priceIssue ? escapeHtml(priceIssueTitle(priceIssue)) : ""}Open the Price Tracker or set a manual price">
                <span>${formatted}</span>
                <svg class="price-chart-mini-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>
                </svg>
                ${dot}
              </button>
            `;
            td.addEventListener("click", e => {
              e.stopPropagation();
              showPriceTrackerPopup(listingId, td);
            });
            break;
          }

          case "rating": {
            td.classList.add("editable-cell");
            td.title = "Click to edit the rating";
            const dot = overrides.rating ? '<span class="manual-override-dot" title="Edited manually"></span>' : "";
            if (details.rating !== null && details.rating !== undefined && !isNaN(details.rating)) {
              const reviewText = details.reviewCount ? ` (${details.reviewCount})` : "";
              td.innerHTML = `
                <div class="rating-value">
                  <span class="star-icon">★</span>
                  <span class="rating-text">${Number(details.rating).toFixed(2)}</span>
                  <span class="review-count">${reviewText}</span>
                  ${dot}
                </div>
              `;
            } else {
              td.innerHTML = `<span style="color: #a1a1aa;">N/A</span>${dot}`;
            }
            td.addEventListener("click", e => {
              e.stopPropagation();
              showCellOverridePopup(listingId, "rating", td);
            });
            break;
          }

          case "beds": {
            td.classList.add("editable-cell");
            const formattedBeds = formatBedString(details.beds);
            const dot = overrides.beds ? '<span class="manual-override-dot" title="Edited manually"></span>' : "";
            if (formattedBeds) {
              const parts = formattedBeds.split(", ");
              td.innerHTML = parts.map(p => `<span class="bed-tag">${p}</span>`).join(" ") + dot;
            } else {
              td.innerHTML = `<span style="color: #a1a1aa; font-size: 13px; white-space: nowrap;">Add beds...</span>${dot}`;
            }
            td.addEventListener("click", e => {
              e.stopPropagation();
              showBedPopup(listingId, td);
            });
            break;
          }

          case "booking": {
            td.classList.add("editable-cell");
            td.title = "Click to change the dates for this property";
            td.innerHTML = bookingPeriod
              ? `<div class="booking-dates">${formatDateRange(bookingPeriod.checkin, bookingPeriod.checkout)}</div>`
              : '<span style="color: #a1a1aa;">N/A</span>';
            td.addEventListener("click", e => {
              e.stopPropagation();
              openRowPeriodPicker(listingId, td);
            });
            break;
          }

          case "cancellation": {
            td.classList.add("editable-cell");
            const dot = overrides.freeCancellation ? '<span class="manual-override-dot" title="Edited manually"></span>' : "";
            const view = Model.cancellationView(details);
            const badgeClass = view.kind === "free" ? "cancellation-badge yes" : view.kind === "unknown" ? "amenity-badge unknown" : view.kind === "na" ? "cancellation-badge na" : view.kind === "none" ? "cancellation-badge no" : "cancellation-badge partial";
            td.title = `${view.title}\n\nClick to edit the cancellation policy`;
            td.innerHTML = `<span class="${badgeClass}">${escapeHtml(view.label)}</span>${dot}`;
            td.addEventListener("click", e => {
              e.stopPropagation();
              showCellOverridePopup(listingId, "cancellation", td);
            });
            break;
          }

          case "checkin":
          case "parking":
          case "washer":
          case "netflix":
          case "evcharger":
          case "aircon":
          case "fireplace":
          case "pool":
          case "luggage":
          case "bbq":
          case "terrace":
          case "garden":
          case "firepit":
          case "iron":
          case "dishwasher":
          case "beach":
          case "kingbed":
          case "psxbox":
          case "desk":
          case "attic":
          case "bikes": {
            td.classList.add("editable-cell");
            td.title = "Click to edit";
            const isOverridden = Object.prototype.hasOwnProperty.call(amenityOverrides, col.id);
            const dot = isOverridden ? '<span class="manual-override-dot" title="Edited manually"></span>' : "";
            const amenityValue = getAmenityValue(details, col.id);
            if (amenityValue === true) {
              td.innerHTML = `<span class="amenity-badge yes">Yes</span>${dot}`;
            } else if (amenityValue === false) {
              td.innerHTML = `<span class="amenity-badge no">No</span>${dot}`;
            } else {
              td.innerHTML = `<span class="amenity-badge unknown">?</span>${dot}`;
            }
            td.addEventListener("click", e => {
              e.stopPropagation();
              showCellOverridePopup(listingId, col.id, td);
            });
            break;
          }

          case "location": {
            const hasPosition = !!parsePositionValue(details.position);
            td.classList.add("editable-cell");
            const pinTitle = hasPosition ? "Show on the map and adjust the location" : "Set the location on a map";
            td.innerHTML = `
              <button type="button" class="map-cell-btn ${hasPosition ? "has-position" : "no-position"}" title="${pinTitle}" aria-label="${pinTitle}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 21.5s-6.5-5.9-6.5-11.2a6.5 6.5 0 0 1 13 0c0 5.3-6.5 11.2-6.5 11.2z"></path>
                  ${hasPosition ? '<circle cx="12" cy="10.3" r="2.3"></circle>' : '<path d="M12 8.1v4.4M9.8 10.3h4.4"></path>'}
                </svg>
              </button>`;
            td.addEventListener("click", e => {
              e.stopPropagation();
              openLocationEditorFor(listingId);
            });
            break;
          }

          case "travel": {
            td.dataset.listingId = listingId;
            td.innerHTML = Travel ? Travel.cellHtml(listingId) : "";
            break;
          }

          case "comments": {
            const textarea = document.createElement("textarea");
            textarea.className = "comment-input";
            textarea.dataset.listingId = listingId;
            textarea.placeholder = "Add notes...";
            textarea.value = comment;
            td.appendChild(textarea);
            break;
          }

          case "actions": {
            const actionsCell = document.createElement("div");
            actionsCell.className = "actions-cell";
            actionsCell.appendChild(buildTripPicker(listingId));

            const removeBtn = document.createElement("button");
            removeBtn.className = "btn-remove";
            removeBtn.dataset.listingId = listingId;
            removeBtn.textContent = "Remove";
            removeBtn.title = "Remove this property from the shortlist";
            actionsCell.appendChild(removeBtn);

            td.appendChild(actionsCell);
            break;
          }
        }

        row.appendChild(td);
      });

      tbody.appendChild(row);

      const commentInput = row.querySelector(".comment-input");
      if (commentInput) {
        commentInput.addEventListener("blur", async e => {
          const id = e.target.dataset.listingId;
          comments[id] = e.target.value;
          await setStore({ [STORAGE_KEYS.SHORTLIST_COMMENTS]: comments });
        });
      }

      const removeBtn = row.querySelector(".btn-remove");
      if (removeBtn) {
        removeBtn.addEventListener("click", async e => {
          const id = e.target.dataset.listingId;
          await removeFromShortlist(id);
        });
      }

      setupRowDragAndDrop(row);
    });

    applyFilters();
    updateSortIndicators();

    Object.keys(filters).forEach(columnId => {
      updateFilterIndicator(columnId);
    });

    updateFilterIndicator("price");
    updateRowStates();
    fitLayout();
    if (Travel) Travel.ensure();
  }

  function activeTripHasProperties() {
    if (activeTrip === null) return true;
    const key = activeTrip === "unassigned" ? null : activeTrip;
    return (buildGroups().get(key) || []).length > 0;
  }

  function buildTripPicker(listingId) {
    if (trips.length === 0) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "trip-add-btn";
      button.textContent = "Add trip";
      button.title = "Create a trip to group your properties";
      button.addEventListener("click", e => {
        e.stopPropagation();
        openTripsModal();
      });
      return button;
    }
    const current = trips.some(trip => trip.id === propertyTrips[listingId]) ? propertyTrips[listingId] : "";
    const select = document.createElement("select");
    select.className = `trip-select${current ? "" : " is-empty"}`;
    select.dataset.listingId = listingId;
    select.title = current ? "Move this property to another trip" : "Add this property to a trip";
    select.add(new Option(current ? "Remove from trip" : "Add to trip", ""));
    trips.forEach(trip => select.add(new Option(trip.name, trip.id)));
    select.value = current;
    select.addEventListener("change", () => assignTrip([listingId], select.value || null));
    return select;
  }

  async function assignTrip(ids, tripId) {
    const target = tripId || null;
    const changing = ids.filter(id => shortlistedIds.includes(id) && (propertyTrips[id] || null) !== target);
    if (changing.length === 0) return;
    const moved = new Set(changing);
    shortlistedIds = [...shortlistedIds.filter(id => !moved.has(id)), ...changing];
    changing.forEach(id => {
      if (target) propertyTrips[id] = target;
      else delete propertyTrips[id];
    });
    await saveTripsData();
    await setStore({ [STORAGE_KEYS.SHORTLISTED]: shortlistedIds });
    updateTripsDropdown();
    renderTable();
  }

  const visibleRowIds = () => Array.from(document.querySelectorAll("#shortlistBody tr[data-listing-id]:not(.row-hidden)")).map(row => row.dataset.listingId);
  const selectedInOrder = () => visibleRowIds().filter(id => selection.has(id));

  function closeSelectionMenus() {
    const menu = document.getElementById("selectionTripMenu");
    const bar = document.getElementById("selectionBar");
    if (menu) menu.classList.remove("show");
    if (bar) bar.classList.remove("is-confirming");
  }

  function clearSelection() {
    if (selection.size === 0) return;
    selection.clear();
    selectionAnchor = null;
    syncSelection();
  }

  function syncSelection() {
    const visible = new Set(visibleRowIds());
    selection.forEach(id => {
      if (!visible.has(id)) selection.delete(id);
    });
    if (selectionAnchor && !visible.has(selectionAnchor)) selectionAnchor = null;
    document.querySelectorAll("#shortlistBody tr[data-listing-id]").forEach(row => {
      const selected = selection.has(row.dataset.listingId);
      row.classList.toggle("row-selected", selected);
      row.setAttribute("aria-selected", String(selected));
    });

    const bar = document.getElementById("selectionBar");
    if (!bar) return;
    const count = selection.size;
    bar.classList.toggle("show", count > 0);
    bar.setAttribute("aria-hidden", String(count === 0));
    document.body.classList.toggle("has-selection", count > 0);
    if (count === 0) {
      closeSelectionMenus();
      return;
    }
    document.getElementById("selectionCount").textContent = count;
    document.getElementById("selectionLabel").textContent = count === 1 ? "property selected" : "properties selected";
    document.getElementById("selectionConfirmText").textContent = `Remove ${plural(count, "property")} from the shortlist?`;
    bar.querySelector('[data-bulk="all"]').hidden = count >= visible.size;
  }

  function toggleRowSelection(id, extendRange) {
    const ids = visibleRowIds();
    const from = ids.indexOf(selectionAnchor);
    const to = ids.indexOf(id);
    if (extendRange && from !== -1 && to !== -1 && from !== to) {
      ids.slice(Math.min(from, to), Math.max(from, to) + 1).forEach(rangeId => selection.add(rangeId));
    } else if (selection.has(id)) {
      selection.delete(id);
    } else {
      selection.add(id);
    }
    selectionAnchor = id;
    hideAllPopups();
    hideFilterModal();
    syncSelection();
  }

  async function createTrip(name) {
    const clean = String(name || "").trim();
    if (!clean) return null;
    const existing = trips.find(trip => trip.name.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;
    const trip = { id: `trip_${Date.now()}`, name: clean };
    trips.push(trip);
    await saveTripsData();
    updateTripManagementList();
    updateTripsDropdown();
    return trip;
  }

  function openSelectionTripMenu() {
    const menu = document.getElementById("selectionTripMenu");
    if (!menu) return;
    const ids = selectedInOrder();
    const hasTrips = trips.length > 0;
    const close = () => menu.classList.remove("show");
    const addItem = (label, className, onClick) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = `selection-menu-item ${className}`.trim();
      item.textContent = label;
      item.addEventListener("click", () => {
        close();
        onClick();
      });
      menu.appendChild(item);
    };

    menu.innerHTML = `<div class="selection-menu-title">${hasTrips ? "Add to trip" : "Name your first trip"}</div>`;
    trips.forEach(trip => addItem(trip.name, "", () => assignTrip(ids, trip.id)));
    if (ids.some(id => propertyTrips[id])) addItem("Remove from trip", "is-muted", () => assignTrip(ids, null));

    const form = document.createElement("form");
    form.className = "selection-menu-form";
    form.innerHTML = `<input type="text" class="selection-menu-input" maxlength="60" placeholder="${TRIP_PLACEHOLDER}" aria-label="Name of the new trip"><button type="submit" class="selection-menu-submit">Add</button>`;
    const input = form.firstElementChild;
    form.addEventListener("submit", async e => {
      e.preventDefault();
      const trip = await createTrip(input.value);
      if (!trip) {
        input.focus();
        return;
      }
      close();
      await assignTrip(ids, trip.id);
    });
    menu.appendChild(form);

    if (hasTrips) addItem("Manage trips", "is-action", openTripsModal);
    menu.classList.add("show");
    if (!hasTrips) input.focus();
  }

  function setupSelection() {
    const tbody = document.getElementById("shortlistBody");
    const bar = document.getElementById("selectionBar");
    const menu = document.getElementById("selectionTripMenu");
    if (!tbody || !bar || !menu) return;
    const wantsSelection = e => {
      if (!(e.target instanceof Element) || e.target.closest(TEXT_FIELDS)) return false;
      return e.ctrlKey || e.metaKey || e.shiftKey || !!e.target.closest(".number-cell");
    };

    tbody.addEventListener("mousedown", e => {
      if (e.button === 0 && (e.ctrlKey || e.metaKey || e.shiftKey) && wantsSelection(e)) e.preventDefault();
    });
    tbody.addEventListener(
      "click",
      e => {
        const row = e.target instanceof Element && e.target.closest("tr[data-listing-id]");
        if (!row || !wantsSelection(e)) return;
        e.preventDefault();
        e.stopPropagation();
        toggleRowSelection(row.dataset.listingId, e.shiftKey);
      },
      true
    );

    bar.addEventListener("click", e => {
      const button = e.target instanceof Element && e.target.closest("[data-bulk]");
      if (!button) return;
      const ids = selectedInOrder();
      const action = button.dataset.bulk;
      const menuWasOpen = menu.classList.contains("show");
      closeSelectionMenus();
      switch (action) {
        case "dates":
          openPeriodPicker(ids, button, "Change travel dates for the selected properties");
          break;
        case "trip":
          if (!menuWasOpen) openSelectionTripMenu();
          break;
        case "refresh":
          openRefreshModal(ids);
          break;
        case "remove":
          bar.classList.add("is-confirming");
          break;
        case "confirm-remove":
          removeManyFromShortlist(ids);
          break;
        case "all":
          visibleRowIds().forEach(id => selection.add(id));
          syncSelection();
          break;
        case "clear":
          clearSelection();
          break;
        default:
          break;
      }
    });
    document.addEventListener(
      "click",
      e => {
        if (!(e.target instanceof Element)) return;
        if (!bar.contains(e.target)) closeSelectionMenus();
        if (selection.size === 0 || e.target.closest(SELECTION_KEEP_ZONES) || e.timeStamp - lastResizeAt < 250) return;
        clearSelection();
      },
      true
    );
  }

  function parsePositionValue(value) {
    if (window.WhereMaps) return window.WhereMaps.parsePosition(value);
    const m = String(value || "").match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    return m ? { lat: parseFloat(m[1]), lng: parseFloat(m[2]) } : null;
  }

  function computeRowNumbers(ids = getSortedIds()) {
    const ranks = computeRanks();
    const keepRank = retainPositionNumber || activeTrip === null;
    return Object.fromEntries(ids.map((id, index) => [id, keepRank ? ranks[id] : index + 1]));
  }

  function formatDisplayPrice(details) {
    const displayPrice = getDisplayedPriceString(details);
    if (!displayPrice || typeof displayPrice !== "string") return null;
    const priceNum = extractNumericPrice(displayPrice);
    return priceNum ? formatPrice(priceNum, extractCurrency(displayPrice)) : displayPrice;
  }

  function getActiveTripName() {
    if (activeTrip === "unassigned") return "Unassigned properties";
    if (activeTrip) {
      const trip = trips.find(t => t.id === activeTrip);
      if (trip) return trip.name;
    }
    return "All properties";
  }

  function buildMapItem(listingId, number) {
    const details = shortlistDetails[listingId] || {};
    const bp = details.bookingPeriod || extractBookingPeriodFromUrl(details.url);
    const trip = activeTrip === null ? trips.find(t => t.id === propertyTrips[listingId]) : null;
    return {
      id: listingId,
      number,
      label: trip ? `#${number} ${trip.name}` : `#${number}`,
      url: details.url || null,
      images: details.images && details.images.length ? details.images : details.imageUrl ? [details.imageUrl] : [],
      price: details.manualPrice ? formatDisplayPrice(details) : details.isRemoved ? "No longer on Airbnb" : details.isUnavailable ? "Unavailable" : priceIssueOf(details) ? priceIssueLabel(priceIssueOf(details)) : formatDisplayPrice(details),
      offMarket: !!details.isRemoved,
      unavailable: details.isUnavailable === true && !details.isRemoved,
      filteredOut: (hideUnavailable && Model.isOffMarket(details)) || !passesFilters(listingId),
      period: bp ? formatDateRange(bp.checkin, bp.checkout) : "Price",
      position: details.position || null,
      travel: Travel ? () => Travel.cellHtml(listingId) : null,
      removed: false
    };
  }

  function snapshotListing(listingId) {
    return {
      id: listingId,
      index: shortlistedIds.indexOf(listingId),
      details: shortlistDetails[listingId] ? JSON.parse(JSON.stringify(shortlistDetails[listingId])) : null,
      comment: comments[listingId],
      trip: propertyTrips[listingId]
    };
  }

  async function restoreListing(snap) {
    if (!snap || shortlistedIds.includes(snap.id)) return;
    const idx = snap.index >= 0 ? Math.min(snap.index, shortlistedIds.length) : shortlistedIds.length;
    shortlistedIds.splice(idx, 0, snap.id);
    if (snap.details) shortlistDetails[snap.id] = snap.details;
    if (snap.comment !== undefined) comments[snap.id] = snap.comment;
    if (snap.trip) propertyTrips[snap.id] = snap.trip;
    await setStore({
      [STORAGE_KEYS.SHORTLISTED]: shortlistedIds,
      [STORAGE_KEYS.SHORTLIST_DETAILS]: shortlistDetails,
      [STORAGE_KEYS.SHORTLIST_COMMENTS]: comments
    });
    await saveTripsData();
    updateTripsDropdown();
    renderTable();
  }

  function mapTravelOptions() {
    if (!Travel) return null;
    const groups = buildGroups();
    const tripId = activeTrip && activeTrip !== "unassigned" && trips.some(trip => trip.id === activeTrip) ? activeTrip : null;
    const known = new Set(trips.map(trip => trip.id));
    return {
      tripId,
      tripName: tripId ? getActiveTripName() : "",
      trips: trips.map(trip => ({ id: trip.id, name: trip.name, count: (groups.get(trip.id) || []).length })),
      unassignedIds: tripId
        ? (groups.get(null) || []).filter(id => !hideUnavailable || !Model.isOffMarket(shortlistDetails[id]))
        : getSortedIds().filter(id => !known.has(propertyTrips[id])),
      totalCount: shortlistedIds.length,
      onShowUnassigned: tripToShow => showUnassignedAfterTrip(tripToShow),
      onSelectTrip: async id => {
        if (!trips.some(trip => trip.id === id)) return null;
        await selectTrip(id);
        return overviewConfig();
      },
      onCreateTrip: name => createTrip(name),
      onAssign: (ids, id) => assignTrip(ids, id)
    };
  }

  function mapItemIds() {
    const visible = getSortedIds();
    if (!hideUnavailable) return visible;
    const groups = buildGroups();
    const everything = activeTrip === null ? allViewOrder(groups) : groups.get(activeTrip === "unassigned" ? null : activeTrip) || [];
    const listed = new Set(visible);
    return [...visible, ...everything.filter(id => !listed.has(id))];
  }

  function overviewConfig() {
    const ids = mapItemIds();
    const numbers = computeRowNumbers(ids);
    return {
      title: getActiveTripName(),
      items: ids.map(id => buildMapItem(id, numbers[id])),
      travel: mapTravelOptions(),
      onToggleShortlist: async (listingId, shouldBeShortlisted) => {
        if (shouldBeShortlisted) {
          await restoreListing(removedSnapshots.get(listingId));
          removedSnapshots.delete(listingId);
        } else {
          removedSnapshots.set(listingId, snapshotListing(listingId));
          await removeFromShortlist(listingId);
        }
      }
    };
  }

  function openTripMap() {
    if (!window.WhereMaps) return;
    hideAllPopups();
    window.WhereMaps.openOverview(overviewConfig());
  }

  function getFallbackCenter(excludeId) {
    const ids = getFilteredIds().filter(id => id !== excludeId);
    const points = ids.map(id => parsePositionValue((shortlistDetails[id] || {}).position)).filter(Boolean);
    if (points.length === 0) return null;
    const lat = points.reduce((a, p) => a + p.lat, 0) / points.length;
    const lng = points.reduce((a, p) => a + p.lng, 0) / points.length;
    return `${lat},${lng}`;
  }

  function openLocationEditorFor(listingId) {
    if (!window.WhereMaps) return;
    hideAllPopups();
    const numbers = computeRowNumbers();
    const ranks = computeRanks();
    window.WhereMaps.openLocationEditor({
      item: buildMapItem(listingId, numbers[listingId] || ranks[listingId]),
      fallbackCenter: getFallbackCenter(listingId),
      onSave: async position => {
        if (!shortlistDetails[listingId]) shortlistDetails[listingId] = {};
        const details = shortlistDetails[listingId];
        if (!details.manualOverrides) details.manualOverrides = {};
        if (position) {
          details.position = position;
          details.manualOverrides.position = true;
        } else {
          delete details.position;
          delete details.manualOverrides.position;
        }
        await setStore({ [STORAGE_KEYS.SHORTLIST_DETAILS]: shortlistDetails });
        if (Travel) Travel.invalidateListing(listingId);
        renderTable();
      }
    });
  }

  function getCommonPeriod(ids) {
    const counts = new Map();
    ids.forEach(id => {
      const d = shortlistDetails[id] || {};
      const bp = d.bookingPeriod || extractBookingPeriodFromUrl(d.url);
      if (bp && bp.checkin && bp.checkout) {
        const key = `${bp.checkin}|${bp.checkout}`;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    });
    let best = null;
    let max = 0;
    counts.forEach((count, key) => {
      if (count > max) {
        max = count;
        best = key;
      }
    });
    if (!best) return null;
    const [checkin, checkout] = best.split("|");
    return { checkin, checkout };
  }

  async function changeBookingPeriod(ids, checkin, checkout) {
    const targets = ids.filter(id => shortlistDetails[id]);
    targets.forEach(id => Model.setPeriod(shortlistDetails[id], { checkin, checkout }));
    await setStore({ [STORAGE_KEYS.SHORTLIST_DETAILS]: shortlistDetails });
    renderTable();
    retrieveListings(targets, "no");
  }

  function openPeriodPicker(ids, anchor, title) {
    if (!window.WhereDatePicker) return;
    const targets = ids.filter(id => shortlistDetails[id]);
    if (targets.length === 0) return;
    hideAllPopups();
    hideFilterModal();
    const common = getCommonPeriod(targets) || {};
    const current = common.checkin ? `Current dates: ${formatDateRange(common.checkin, common.checkout)}. ` : "";
    const effect =
      targets.length === 1
        ? "The price and availability are checked again for the new dates and the price history starts over."
        : `The new dates apply to ${targets.length} properties. Prices and availability are checked again and the price history starts over.`;
    window.WhereDatePicker.open({
      anchor,
      title,
      subtitle: current + effect,
      start: common.checkin,
      end: common.checkout,
      applyLabel: "Apply and refresh",
      onApply: (checkin, checkout) => changeBookingPeriod(targets, checkin, checkout)
    });
  }

  const openTripPeriodPicker = anchor => openPeriodPicker(getFilteredIds(), anchor, `Change travel dates: ${getActiveTripName()}`);
  const openRowPeriodPicker = (listingId, anchor) => openPeriodPicker([listingId], anchor, "Change dates for this property");

  function formatPrice(num, currency) {
    return Model.formatAmount(num, currency) || "N/A";
  }

  function formatDateRange(checkinStr, checkoutStr) {
    if (!checkinStr || !checkoutStr) return "N/A";

    const checkin = new Date(checkinStr);
    const checkout = new Date(checkoutStr);

    if (isNaN(checkin.getTime()) || isNaN(checkout.getTime())) return "N/A";

    const checkinDay = checkin.getDate();
    const checkoutDay = checkout.getDate();
    const checkinMonth = checkin.toLocaleDateString("en-US", { month: "short" });
    const checkoutMonth = checkout.toLocaleDateString("en-US", { month: "short" });
    const checkinYear = checkin.getFullYear();
    const checkoutYear = checkout.getFullYear();

    if (checkinYear === checkoutYear && checkinMonth === checkoutMonth) {
      return `${checkinDay}-${checkoutDay} ${checkinMonth} ${checkinYear}`;
    } else if (checkinYear === checkoutYear) {
      return `${checkinDay} ${checkinMonth} - ${checkoutDay} ${checkoutMonth} ${checkinYear}`;
    }
    return `${checkinDay} ${checkinMonth} ${checkinYear} - ${checkoutDay} ${checkoutMonth} ${checkoutYear}`;
  }

  async function removeManyFromShortlist(ids) {
    const removed = new Set(ids);
    if (removed.size === 0) return;
    shortlistedIds = shortlistedIds.filter(id => !removed.has(id));
    removed.forEach(id => {
      delete shortlistDetails[id];
      delete comments[id];
      delete propertyTrips[id];
      selection.delete(id);
    });

    await setStore({
      [STORAGE_KEYS.SHORTLISTED]: shortlistedIds,
      [STORAGE_KEYS.SHORTLIST_DETAILS]: shortlistDetails,
      [STORAGE_KEYS.SHORTLIST_COMMENTS]: comments
    });

    await saveTripsData();
    updateTripsDropdown();
    renderTable();
  }

  const removeFromShortlist = listingId => removeManyFromShortlist([listingId]);

  const isTextTarget = target => !!(target && target.closest && target.closest(TEXT_FIELDS));
  const domListingOrder = () => Array.from(document.querySelectorAll("#shortlistBody tr[data-listing-id]")).map(row => row.dataset.listingId);

  function buildDragGhost(rows, grabbed) {
    const ghost = document.createElement("div");
    ghost.className = `drag-ghost${rows.length > 1 ? " is-multi" : ""}`;
    const numberCell = grabbed.querySelector(".number-cell");
    const number = numberCell ? numberCell.textContent.trim() : "";
    const image = grabbed.querySelector(".image-container img");
    const title = rows.length > 1 ? `${rows.length} properties` : number || "Property";
    ghost.innerHTML = `
      <span class="drag-ghost-layer is-back"></span>
      <span class="drag-ghost-layer is-middle"></span>
      <div class="drag-ghost-card">
        <span class="drag-ghost-icon">${ICON_REORDER}</span>
        ${image ? `<img class="drag-ghost-img" src="${escapeHtml(image.currentSrc || image.src)}" alt="">` : '<span class="drag-ghost-img is-empty"></span>'}
        <span class="drag-ghost-text"><strong></strong><span>Drag to reorder ranking</span></span>
        ${rows.length > 1 ? `<span class="drag-ghost-count">${rows.length}</span>` : ""}
      </div>`;
    ghost.querySelector("strong").textContent = title;
    document.body.appendChild(ghost);
    return ghost;
  }

  function dragOverlayElement(create) {
    const layer = getOverlayLayer();
    if (!layer) return null;
    let el = layer.querySelector(".drag-overlay");
    if (!el && create) {
      el = document.createElement("div");
      el.className = "drag-overlay";
      layer.appendChild(el);
    }
    return el;
  }

  function showDragOverlay() {
    if (!dragState) return;
    const el = dragOverlayElement(true);
    if (!el) return;
    const count = dragState.rows.length;
    el.classList.toggle("is-multi", count > 1);
    el.innerHTML = `<div class="drag-overlay-pill"><span class="drag-overlay-icon">${ICON_REORDER}</span><span class="drag-overlay-text">Drag to reorder ranking</span>${count > 1 ? `<span class="drag-overlay-count">${count} properties</span>` : ""}</div>`;
    positionDragOverlay();
  }

  function positionDragOverlay() {
    const wrapper = document.querySelector(".table-wrapper");
    const el = wrapper && wrapper.querySelector(".drag-overlay");
    if (!el || !dragState) return;
    const rects = dragState.rows.filter(row => row.isConnected).map(row => row.getBoundingClientRect());
    if (rects.length === 0) return;
    const wrapperRect = wrapper.getBoundingClientRect();
    const top = Math.min(...rects.map(rect => rect.top));
    const bottom = Math.max(...rects.map(rect => rect.bottom));
    const table = wrapper.querySelector(".shortlist-table");
    const floor = table ? table.offsetTop + table.offsetHeight : Infinity;
    const start = Math.max(0, top - wrapperRect.top + wrapper.scrollTop);
    const finish = Math.min(floor, bottom - wrapperRect.top + wrapper.scrollTop);
    el.style.top = `${start}px`;
    el.style.height = `${Math.max(0, finish - start)}px`;
    el.style.left = `${wrapper.scrollLeft}px`;
    el.style.width = `${wrapper.clientWidth}px`;
  }

  function hideDragOverlay() {
    const el = dragOverlayElement(false);
    if (el) el.remove();
  }

  function gatherDragBlock(anchor) {
    const parent = anchor.parentNode;
    if (!parent) return;
    const rows = dragState.rows;
    const index = rows.indexOf(anchor);
    rows.slice(0, index).forEach(row => parent.insertBefore(row, anchor));
    let reference = anchor;
    rows.slice(index + 1).forEach(row => {
      parent.insertBefore(row, reference.nextSibling);
      reference = row;
    });
  }

  function startRowDrag(e, row) {
    if (!row.draggable || isTextTarget(e.target)) {
      e.preventDefault();
      return;
    }
    const id = row.dataset.listingId;
    const allRows = Array.from(row.parentNode.querySelectorAll("tr[data-listing-id]"));
    const multi = selection.has(id) && selection.size > 1;
    const rows = multi ? allRows.filter(candidate => selection.has(candidate.dataset.listingId) && !candidate.classList.contains("row-hidden")) : [row];
    dragState = {
      rows,
      grabbed: row,
      orderAtStart: allRows.map(candidate => candidate.dataset.listingId).join("|"),
      pointer: { x: e.clientX, y: e.clientY },
      startY: e.clientY,
      scroller: dragScroller(),
      armed: false,
      overAt: 0,
      dirty: false,
      ready: false,
      frame: 0,
      frameAt: 0,
      group: undefined,
      ghost: null,
      ghostAt: null,
      ghostDirty: false
    };
    if (activeTrip === null) {
      const keys = new Set(rows.map(candidate => tripKeyOf(candidate.dataset.listingId)));
      if (keys.size === 1) dragState.group = [...keys][0];
    }
    hideAllPopups();
    hideFilterModal();
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", rows.map(candidate => candidate.dataset.listingId).join(","));
    const ghost = buildDragGhost(rows, row);
    let follow = BLANK_DRAG_IMAGE.complete && BLANK_DRAG_IMAGE.naturalWidth > 0;
    try {
      e.dataTransfer.setDragImage(follow ? BLANK_DRAG_IMAGE : ghost, follow ? 0 : DRAG_GHOST_GRAB, follow ? 0 : DRAG_GHOST_GRAB);
    } catch (err) {
      follow = false;
    }
    if (follow) {
      ghost.classList.add("is-follower");
      placeDragGhost(ghost, e.clientX, e.clientY);
      dragState.ghost = ghost;
      dragState.ghostAt = { x: e.clientX, y: e.clientY };
    } else {
      setTimeout(() => ghost.remove(), 0);
    }
    document.body.classList.add("is-row-dragging");
    requestAnimationFrame(() => {
      if (!dragState) return;
      if (rows.length > 1) gatherDragBlock(row);
      liftDragRows();
      showDragOverlay();
      dragState.ready = true;
      dragState.frame = requestAnimationFrame(dragFrame);
    });
  }

  const DRAG_SCALE = 1.1;
  const DRAG_GHOST_SCALE = 1.2;
  const DRAG_GHOST_GRAB = 26;
  const BLANK_DRAG_IMAGE = new Image();
  BLANK_DRAG_IMAGE.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

  function placeDragGhost(ghost, x, y) {
    const offset = DRAG_GHOST_GRAB * DRAG_GHOST_SCALE;
    ghost.style.transform = `translate3d(${Math.round(x - offset)}px, ${Math.round(y - offset)}px, 0) scale(${DRAG_GHOST_SCALE})`;
  }
  const DRAG_EDGE = 96;
  const DRAG_MAX_SPEED = 28;
  const DRAG_SLOP = 3;

  function dragScroller() {
    let node = document.querySelector(".table-wrapper");
    while (node && node !== document.body && node !== document.documentElement) {
      const overflowY = getComputedStyle(node).overflowY;
      if ((overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") && node.scrollHeight > node.clientHeight + 1) return node;
      node = node.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }

  function dragBounds(scroller) {
    const page = scroller === document.scrollingElement || scroller === document.documentElement || scroller === document.body;
    const rect = page ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
    const head = document.querySelector(".shortlist-table thead");
    const headBottom = head ? head.getBoundingClientRect().bottom : 0;
    const top = Math.max(0, rect.top, Math.min(headBottom, window.innerHeight * 0.4));
    return { top, bottom: Math.max(top + 60, Math.min(window.innerHeight, rect.bottom)) };
  }

  function dragScrollSpeed(y, bounds) {
    const edge = Math.min(DRAG_EDGE, (bounds.bottom - bounds.top) / 3);
    const ramp = depth => 3 + (DRAG_MAX_SPEED - 3) * Math.min(1, depth / edge) ** 1.5;
    if (y < bounds.top + edge) return -ramp(bounds.top + edge - y);
    if (y > bounds.bottom - edge) return ramp(y - (bounds.bottom - edge));
    return 0;
  }

  function liftDragRows() {
    const rows = dragState.rows;
    const wrapper = document.querySelector(".table-wrapper");
    const last = rows[rows.length - 1];
    const middle = (rows[0].offsetTop + last.offsetTop + last.offsetHeight) / 2;
    const originX = `${wrapper ? wrapper.scrollLeft : 0}px`;
    rows.forEach(row => {
      const shift = (row.offsetTop + row.offsetHeight / 2 - middle) * (DRAG_SCALE - 1);
      row.style.setProperty("--drag-shift", `${shift.toFixed(2)}px`);
      row.style.setProperty("--drag-origin-x", originX);
      row.classList.add("dragging");
    });
  }

  function trackDragPointer(e) {
    if (!dragState) return;
    if (e.type !== "drag" && dragState.ghost) {
      dragState.ghostAt = { x: e.clientX, y: e.clientY };
      dragState.ghostDirty = true;
      dragState.ghost.classList.remove("is-away");
    }
    if (e.type === "drag") {
      const outside = e.clientX < 0 || e.clientY < 0 || e.clientX > window.innerWidth || e.clientY > window.innerHeight;
      if (!outside || (!e.screenX && !e.screenY) || performance.now() - dragState.overAt < 250) return;
    } else {
      dragState.overAt = performance.now();
    }
    const pointer = dragState.pointer;
    if (pointer.x === e.clientX && pointer.y === e.clientY) return;
    if (Math.abs(e.clientY - dragState.startY) > 10) dragState.armed = true;
    dragState.pointer = { x: e.clientX, y: e.clientY };
    dragState.dirty = true;
  }

  function dragPointerLeft() {
    if (!dragState || !dragState.armed) return;
    const pointer = dragState.pointer;
    const bounds = dragBounds(dragState.scroller);
    const reach = DRAG_EDGE * 1.5;
    if (pointer.y <= bounds.top + reach) pointer.y = bounds.top - DRAG_EDGE;
    else if (pointer.y >= bounds.bottom - reach) pointer.y = bounds.bottom + DRAG_EDGE;
    dragState.dirty = true;
  }

  const dragNeighbor = (row, forward) => {
    let node = forward ? row.nextElementSibling : row.previousElementSibling;
    while (node && node.classList.contains("row-hidden")) node = forward ? node.nextElementSibling : node.previousElementSibling;
    return node;
  };

  function moveDragBlock(block, target, after) {
    const parent = target.parentNode;
    const reference = after ? target.nextSibling : target;
    block.forEach(row => parent.insertBefore(row, reference));
  }

  function placeDragBlock(clientY) {
    if (!dragState || !dragState.ready) return;
    const block = dragState.rows.filter(row => row.isConnected);
    if (block.length === 0) return;
    const group = dragState.group;
    const rows = Array.from(block[0].parentNode.querySelectorAll("tr[data-listing-id]:not(.row-hidden)")).filter(
      row => !block.includes(row) && (group === undefined || tripKeyOf(row.dataset.listingId) === group)
    );
    if (rows.length === 0) return;
    const first = block[0];
    const last = block[block.length - 1];
    const y = clientY - rows[0].getBoundingClientRect().top + rows[0].offsetTop;
    const blockTop = first.offsetTop;
    const blockBottom = last.offsetTop + last.offsetHeight;
    if (y >= blockTop && y < blockBottom) return;
    const blockHeight = blockBottom - blockTop;
    const target = rows.find(row => y >= row.offsetTop && y < row.offsetTop + row.offsetHeight);
    if (!target) {
      const head = rows[0];
      const tail = rows[rows.length - 1];
      if (y < head.offsetTop && blockTop > head.offsetTop) moveDragBlock(block, head, false);
      else if (y >= tail.offsetTop + tail.offsetHeight && blockTop < tail.offsetTop) moveDragBlock(block, tail, true);
      return;
    }
    if (target.offsetTop >= blockBottom) {
      if (y >= target.offsetTop + Math.max(0, target.offsetHeight - blockHeight) + DRAG_SLOP) moveDragBlock(block, target, true);
      else if (dragNeighbor(last, true) !== target) moveDragBlock(block, target, false);
    } else if (y < target.offsetTop + Math.min(target.offsetHeight, blockHeight) - DRAG_SLOP) {
      moveDragBlock(block, target, false);
    } else if (dragNeighbor(first, false) !== target) {
      moveDragBlock(block, target, true);
    }
  }

  function dragFrame(time) {
    if (!dragState) return;
    const state = dragState;
    const bounds = dragBounds(state.scroller);
    const speed = state.armed ? dragScrollSpeed(state.pointer.y, bounds) : 0;
    let scrolled = false;
    if (speed) {
      const elapsed = state.frameAt ? Math.min(3, (time - state.frameAt) / 16.67) : 1;
      const before = state.scroller.scrollTop;
      state.scroller.scrollBy({ top: speed * elapsed, behavior: "instant" });
      scrolled = state.scroller.scrollTop !== before;
    }
    if (scrolled || state.dirty) {
      state.dirty = false;
      placeDragBlock(Math.min(bounds.bottom - 1, Math.max(bounds.top + 1, state.pointer.y)));
    }
    if (state.ghost && state.ghostDirty) {
      state.ghostDirty = false;
      placeDragGhost(state.ghost, state.ghostAt.x, state.ghostAt.y);
    }
    positionDragOverlay();
    state.frameAt = time;
    state.frame = requestAnimationFrame(dragFrame);
  }

  function endRowDrag(e) {
    if (!dragState) return;
    const state = dragState;
    dragState = null;
    document.body.classList.remove("is-row-dragging");
    cancelAnimationFrame(state.frame);
    if (state.ghost) state.ghost.remove();
    state.rows.forEach(row => {
      row.classList.remove("dragging");
      row.style.removeProperty("--drag-shift");
      row.style.removeProperty("--drag-origin-x");
    });
    hideDragOverlay();
    const cancelled = !!(e && e.dataTransfer && e.dataTransfer.dropEffect === "none");
    const order = domListingOrder();
    const changed = order.join("|") !== state.orderAtStart;
    if (cancelled || !changed) {
      if (changed || renderDeferred) {
        renderDeferred = false;
        renderTable();
      }
      return;
    }
    renderDeferred = false;
    reorderView(order, state.rows.map(row => row.dataset.listingId));
  }

  function setupDragZone() {
    const wrapper = document.querySelector(".table-wrapper");
    if (!wrapper || wrapper.dataset.dragZone) return;
    wrapper.dataset.dragZone = "1";
    document.addEventListener("dragover", e => {
      if (!dragState) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      trackDragPointer(e);
    });
    document.addEventListener("drag", trackDragPointer);
    document.addEventListener("dragleave", e => {
      if (!dragState || e.relatedTarget) return;
      if (dragState.ghost) dragState.ghost.classList.add("is-away");
      dragPointerLeft();
    });
    document.addEventListener("drop", e => {
      if (dragState) e.preventDefault();
    });
    wrapper.addEventListener("scroll", positionDragOverlay, { passive: true });
  }

  function setupRowDragAndDrop(row) {
    setupDragZone();
    row.addEventListener("pointerdown", e => {
      row.draggable = !isTextTarget(e.target);
    });
    row.addEventListener("focusin", e => {
      if (isTextTarget(e.target)) row.draggable = false;
    });
    row.addEventListener("focusout", () => {
      row.draggable = true;
    });
    row.addEventListener("dragstart", e => startRowDrag(e, row));
    row.addEventListener("drop", e => e.preventDefault());
    row.addEventListener("dragend", endRowDrag);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
