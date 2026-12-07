(() => {
  const CARD_SELECTOR = "[data-testid='card-container']";
  const SAVE_BTN_SELECTOR = "[data-testid='listing-card-save-button']";
  const SIMILAR_SELECTORS = [
    "[data-testid='content-scroller'][aria-labelledby='carousel-label']",
    "[aria-labelledby='carousel-label']",
    ".s1papjnd",
    ".c90er0x",
    ".c1jfrnnf",
    ".f4kiyqs",
    ".hr350s3",
    ".h1kbxan0",
    ".i1fy7168",
    "a[href*='carousel_type=']",
    "a[href*='P2_CAROUSEL_CLICK']"
  ].join(", ");
  const SPLIT_STAYS_SELECTOR = "[data-testid='split-stays']";
  const HT87D5E_SELECTOR = ".ht87d5e";
  const TITLE_SECTION_SELECTOR = "[data-section-id='TITLE_DEFAULT'], [data-plugin-in-point-id='TITLE_DEFAULT']";
  const HERO_SECTION_SELECTOR = "[data-section-id='HERO_DEFAULT'], [data-plugin-in-point-id='HERO_DEFAULT']";

  const STORAGE_KEYS = {
    SETTINGS: "airbxbSettings",
    BLOCKED: "airbxbBlocked",
    SHORTLISTED: "airbxbShortlisted",
    SHORTLIST_DETAILS: "airbxbShortlistDetails",
    SEEN_TIMES: "airbxbSeenTimes",
    VIEWER_SETTINGS: "airbxbViewerSettings",
    BLOCKED_META: "airbxbBlockedMeta",
    SEEN_META: "airbxbSeenMeta",
    SHOW_WELCOME: "airbxbShowWelcome",
    WELCOME_SEEN: "airbxbWelcomeSeen",
    WELCOME_VIEWS: "airbxbWelcomeViews",
    WELCOME_DISMISSED: "airbxbWelcomeDismissed"
  };

  const SELF_CHECKIN_CODES = [51, 52, 53, 54, 43];
  const PRICE_KEYWORDS_REGEX = /\b(price|prices|preis|preise|prix|precio|precios|prezzo|prezzi|preço|preços|prijs|prijzen|ár|áron|cena|cenie|ceny|pris|priser|hinta|fiyat|kaina|cenu|hind|verð|τιμή|цена|מחיר|سعر)\b/i;
  const TIME_KEYWORDS_REGEX = /\b(date|dates|time|zeit|datum|daten|fechas|fecha|data|date|datas|daty|dátum|időpont|termín|dato|datoer|päiv|päivät|tarih|laik|datos|datumi|kuupäev|dagsetning|ημερομην|дат|תאריכים|تواريخ)\b/i;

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
    new2MeMode: "tag"
  };

  let settings = Object.assign({}, DEFAULT_SETTINGS);
  let blockedSet = new Set();
  let shortlistedSet = new Set();
  let shortlistDetails = {};
  let seenTimes = {};
  let seenTimesDirty = false;
  let blockedMeta = {};
  let seenMeta = {};
  let seenMetaDirty = false;
  const History = window.WhereHistory;
  let visibleCardIds = new Set();
  let cardIntersectionObserver = null;
  let scanScheduled = false;
  let currentListingId = null;
  let recordedPricesInSession = new Set();
  let deferredTitleMap = new Map();
  let lastParsedUrl = "";
  let autoRetrieveOnShortlist = false;

  const getStore = WhereRecords.get;
  const setStore = WhereRecords.write;

  function normalizeSettings(raw) {
    const s = Object.assign({}, DEFAULT_SETTINGS, raw || {});
    if (raw && raw.hideSimilarPrice === undefined && raw.hideSimilarBlocks !== undefined) {
      s.hideSimilarPrice = !!raw.hideSimilarBlocks;
    }
    return s;
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const Model = window.WhereModel;
  const BOOK_IT_SELECTORS = [
    '[data-testid="book-it-default"]',
    '[data-section-id="BOOK_IT_SIDEBAR"]',
    '[data-plugin-in-point-id="BOOK_IT_SIDEBAR"]',
    '[data-section-id="BOOK_IT_NAV"]',
    '[data-plugin-in-point-id="BOOK_IT_FLOATING_FOOTER"]'
  ].join(", ");

  function cleanListingUrl(url) {
    if (!url) return url;
    try {
      const u = new URL(url, location.origin);
      u.pathname = u.pathname.replace(/\/amenities\/?$/, "");
      return u.toString();
    } catch (e) {
      return url;
    }
  }

  const positionBackfillTried = new Set();

  async function recordPriceForShortlisted(listingId, priceStr, period) {
    if (!listingId || !priceStr || !shortlistedSet.has(listingId) || !Model.validPeriod(period)) return;
    const key = `${listingId}|${period.checkin}|${period.checkout}|${priceStr}`;
    if (recordedPricesInSession.has(key)) return;
    recordedPricesInSession.add(key);
    const fresh = await getStore([STORAGE_KEYS.SHORTLIST_DETAILS]);
    const all = fresh[STORAGE_KEYS.SHORTLIST_DETAILS] || {};
    const details = all[listingId];
    if (!details) return;
    if (!Model.recordPrice(details, priceStr, period)) return;
    all[listingId] = details;
    shortlistDetails = all;
    await setStore({ [STORAGE_KEYS.SHORTLIST_DETAILS]: all });
  }

  async function init() {
    const data = await getStore([
      STORAGE_KEYS.SETTINGS,
      STORAGE_KEYS.BLOCKED,
      STORAGE_KEYS.SHORTLISTED,
      STORAGE_KEYS.SHORTLIST_DETAILS,
      STORAGE_KEYS.SEEN_TIMES,
      STORAGE_KEYS.VIEWER_SETTINGS,
      STORAGE_KEYS.BLOCKED_META,
      STORAGE_KEYS.SEEN_META,
      STORAGE_KEYS.SHOW_WELCOME,
      STORAGE_KEYS.WELCOME_SEEN,
      STORAGE_KEYS.WELCOME_VIEWS,
      STORAGE_KEYS.WELCOME_DISMISSED
    ]);
    autoRetrieveOnShortlist = !!(data[STORAGE_KEYS.VIEWER_SETTINGS] || {}).autoRetrieve;
    const visitInternal = captureVisitInternalState();
    const welcomeDismissed = !!(data[STORAGE_KEYS.WELCOME_DISMISSED] || data[STORAGE_KEYS.WELCOME_SEEN]);
    const welcomeViews = Math.max(0, Number(data[STORAGE_KEYS.WELCOME_VIEWS]) || 0);
    const welcomeAllowed = !welcomeDismissed && welcomeViews < 3 && !(data[STORAGE_KEYS.SHOW_WELCOME] === false && data[STORAGE_KEYS.WELCOME_VIEWS] === undefined);
    if (welcomeAllowed) {
      scheduleWelcomeTour(visitInternal);
    }
    window.addEventListener("message", e => {
      if (e.source !== window || !e.data || e.data.__wbb !== "need-maplibre") return;
      chrome.runtime.sendMessage({ action: "injectMapLibre" }).catch(() => {});
    });
    settings = normalizeSettings(data[STORAGE_KEYS.SETTINGS]);
    blockedSet = new Set(data[STORAGE_KEYS.BLOCKED] || []);
    shortlistedSet = new Set(data[STORAGE_KEYS.SHORTLISTED] || []);
    shortlistDetails = data[STORAGE_KEYS.SHORTLIST_DETAILS] || {};
    seenTimes = data[STORAGE_KEYS.SEEN_TIMES] || {};
    blockedMeta = data[STORAGE_KEYS.BLOCKED_META] || {};
    seenMeta = data[STORAGE_KEYS.SEEN_META] || {};

    setupIntersectionObserver();
    startNew2MeTimer();
    setupPinBridge();

    updateGlowColorCSS(settings.glowColor);
    scanAndEnhance();

    setTimeout(() => initListingPageButtons(), 400);
    setTimeout(() => initListingPageButtons(), 900);
    setTimeout(() => initListingPageButtons(), 1800);
    setTimeout(() => checkListingPagePriceTracking(), 2500);

    const observer = new MutationObserver(mutations => {
      for (const m of mutations) {
        for (const n of m.addedNodes || []) {
          if (n.nodeType !== 1) continue;
          if (
            n.matches?.(CARD_SELECTOR) ||
            n.querySelector?.(CARD_SELECTOR) ||
            n.matches?.(SAVE_BTN_SELECTOR) ||
            n.querySelector?.(SAVE_BTN_SELECTOR) ||
            n.matches?.(SIMILAR_SELECTORS) ||
            n.querySelector?.(SIMILAR_SELECTORS) ||
            n.matches?.(SPLIT_STAYS_SELECTOR) ||
            n.querySelector?.(SPLIT_STAYS_SELECTOR) ||
            n.matches?.(HT87D5E_SELECTOR) ||
            n.querySelector?.(HT87D5E_SELECTOR) ||
            n.matches?.(TITLE_SECTION_SELECTOR) ||
            n.querySelector?.(TITLE_SECTION_SELECTOR) ||
            n.matches?.(".c1oqql2t, .so42a08") ||
            n.querySelector?.(".c1oqql2t, .so42a08") ||
            n.matches?.(HOTEL_BLOCK_SELECTOR) ||
            n.querySelector?.(HOTEL_BLOCK_SELECTOR)
          ) {
            scheduleScan();
            break;
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    let last = location.href;
    const urlObs = new MutationObserver(() => {
      const now = location.href;
      if (now !== last) {
        last = now;
        currentListingId = null;
        scheduleScan();
        setTimeout(() => initListingPageButtons(), 500);
        setTimeout(() => initListingPageButtons(), 1200);
        setTimeout(() => checkListingPagePriceTracking(), 2500);
      }
    });
    urlObs.observe(document, { childList: true, subtree: true });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[STORAGE_KEYS.SETTINGS]) {
        settings = normalizeSettings(changes[STORAGE_KEYS.SETTINGS].newValue);
        updateGlowColorCSS(settings.glowColor);
        updateAllCards();
        updateSimilarBlocks();
        updateSplitStays();
        updateHotelBlocks();
        updateHiResImages();
        updateListingPageButtons();
      }
      if (changes[STORAGE_KEYS.BLOCKED]) {
        blockedSet = new Set(changes[STORAGE_KEYS.BLOCKED].newValue || []);
        updateAllCards();
        updateListingPageButtons();
      }
      if (changes[STORAGE_KEYS.BLOCKED_META]) {
        blockedMeta = changes[STORAGE_KEYS.BLOCKED_META].newValue || {};
      }

      if (changes[STORAGE_KEYS.SHORTLISTED]) {
        shortlistedSet = new Set(changes[STORAGE_KEYS.SHORTLISTED].newValue || []);
        updateAllCards();
        updateListingPageButtons();
      }
      if (changes[STORAGE_KEYS.SHORTLIST_DETAILS]) {
        shortlistDetails = WhereRecords.track(changes[STORAGE_KEYS.SHORTLIST_DETAILS].newValue || {});
      }
      if (changes[STORAGE_KEYS.VIEWER_SETTINGS]) {
        autoRetrieveOnShortlist = !!(changes[STORAGE_KEYS.VIEWER_SETTINGS].newValue || {}).autoRetrieve;
      }
      if (changes[STORAGE_KEYS.SEEN_TIMES]) {
        const incoming = changes[STORAGE_KEYS.SEEN_TIMES].newValue || {};
        if (seenTimesDirty && seenDirtyIds.size > 0) {
          seenDirtyIds.forEach(id => {
            if ((seenTimes[id] || 0) > (incoming[id] || 0)) incoming[id] = seenTimes[id];
          });
        } else {
          seenDirtyIds.clear();
        }
        seenTimes = incoming;
        updateAllCards();
      }
      if (changes[STORAGE_KEYS.SEEN_META]) {
        const incoming = Object.assign({}, changes[STORAGE_KEYS.SEEN_META].newValue || {});
        Object.keys(seenMeta).forEach(id => {
          if (!incoming[id] && seenTimes[id]) {
            incoming[id] = seenMeta[id];
            seenMetaDirty = true;
          }
        });
        seenMeta = incoming;
      }
      if (
        (changes[STORAGE_KEYS.WELCOME_DISMISSED] && changes[STORAGE_KEYS.WELCOME_DISMISSED].newValue === true) ||
        (changes[STORAGE_KEYS.WELCOME_SEEN] && changes[STORAGE_KEYS.WELCOME_SEEN].newValue === true)
      ) {
        closeWelcomeTour(false);
      }
    });

    window.addEventListener("beforeunload", () => {
      if (seenTimesDirty || seenMetaDirty) {
        chrome.storage.local.set(seenPatch());
        seenTimesDirty = false;
        seenMetaDirty = false;
      }
    });
  }

  function setupIntersectionObserver() {
    if (cardIntersectionObserver) return;
    cardIntersectionObserver = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          const card = entry.target;
          const id = getListingId(card);
          if (!id) return;
          if (entry.isIntersecting && entry.intersectionRatio >= 0.4) {
            visibleCardIds.add(id);
          } else {
            visibleCardIds.delete(id);
          }
        });
      },
      { threshold: [0, 0.4, 0.8] }
    );
  }

  function seenPatch() {
    const patch = { [STORAGE_KEYS.SEEN_TIMES]: seenTimes };
    if (seenMetaDirty) patch[STORAGE_KEYS.SEEN_META] = seenMeta;
    return patch;
  }

  function currentPeriod(url) {
    return History ? History.periodFromUrl(url || window.location.href) : extractBookingPeriodFromURL(url || window.location.href);
  }

  function hiddenRecord(listingId, card, source) {
    const cardUrl = card ? getListingUrlFromCard(card) : null;
    const period = (cardUrl && currentPeriod(cardUrl)) || currentPeriod(window.location.href);
    return History ? History.hiddenEntry(Date.now(), period, source) : { at: Date.now() };
  }

  async function saveBlocked(listingId, hidden, card, source) {
    if (hidden) {
      blockedSet.add(listingId);
      blockedMeta[listingId] = hiddenRecord(listingId, card, source);
    } else {
      blockedSet.delete(listingId);
      delete blockedMeta[listingId];
    }
    await setStore({ [STORAGE_KEYS.BLOCKED]: Array.from(blockedSet), [STORAGE_KEYS.BLOCKED_META]: blockedMeta });
  }

  function seenWriteInterval() {
    const size = seenSize();
    if (size < 20000) return 4000;
    if (size < 100000) return 10000;
    if (size < 300000) return 20000;
    return 30000;
  }

  const seenDirtyIds = new Set();
  let seenSizeCache = -1;
  let seenSizeSource = null;
  function seenSize() {
    if (seenSizeSource !== seenTimes || seenSizeCache < 0) {
      seenSizeSource = seenTimes;
      seenSizeCache = Object.keys(seenTimes).length;
    }
    return seenSizeCache;
  }

  function flushSeen() {
    if (!(seenTimesDirty || seenMetaDirty)) return;
    const patch = seenPatch();
    seenTimesDirty = false;
    seenMetaDirty = false;
    seenDirtyIds.clear();
    setStore(patch);
  }

  const pinIds = new Set();
  let pinSignature = "";

  function postPinState(force) {
    if (!force && pinIds.size === 0) return;
    const hidden = [];
    pinIds.forEach(id => {
      if (blockedSet.has(id)) hidden.push(id);
    });
    const signature = `${settings.enabled ? 1 : 0}|${settings.mode}|${hidden.join(",")}`;
    if (!force && signature === pinSignature) return;
    pinSignature = signature;
    window.postMessage({ __wbb: "pin-state", enabled: !!settings.enabled, mode: settings.mode, hidden }, location.origin);
  }

  function setupPinBridge() {
    window.addEventListener("message", e => {
      if (e.source !== window || !e.data || e.data.__wbb !== "pin-ids" || !Array.isArray(e.data.ids)) return;
      let added = false;
      e.data.ids.slice(0, 6000).forEach(id => {
        if (typeof id === "string" && /^listing_\d{5,20}$/.test(id) && !pinIds.has(id) && pinIds.size < 30000) {
          pinIds.add(id);
          added = true;
        }
      });
      if (added) postPinState(false);
    });
    postPinState(true);
    window.postMessage({ __wbb: "pin-hello" }, location.origin);
  }

  function startNew2MeTimer() {
    const IDLE_AFTER_MS = 60000;
    const CONFIRMED_MS = 20000;
    const UNFOCUSED_GRACE_MS = 8000;
    let lastWrite = Date.now();
    let lastActivity = Date.now();
    let lastPointerActivity = 0;
    let systemIdle = false;
    const provisional = new Map();

    function addSeconds(entries) {
      const limit = Number(settings.new2MeThresholdSec) || 180;
      const now = Date.now();
      const period = currentPeriod();
      let crossedThreshold = false;
      entries.forEach(([id, secs]) => {
        if (!(secs > 0)) return;
        const prev = seenTimes[id] || 0;
        if (!prev && seenSizeSource === seenTimes && seenSizeCache >= 0) seenSizeCache++;
        const next = prev + secs;
        seenTimes[id] = next;
        seenTimesDirty = true;
        seenDirtyIds.add(id);
        if (History && History.touchSeen(seenMeta, id, now, period)) seenMetaDirty = true;
        if (prev < limit && next >= limit) crossedThreshold = true;
      });
      if (crossedThreshold) updateAllCards();
      if ((seenTimesDirty || seenMetaDirty) && (crossedThreshold || now - lastWrite >= seenWriteInterval())) {
        lastWrite = now;
        flushSeen();
      }
    }

    function commitProvisional() {
      if (provisional.size === 0) return;
      const entries = Array.from(provisional.entries());
      provisional.clear();
      if (settings.enabled && settings.new2MeEnabled) addSeconds(entries);
    }

    function markActive(event) {
      const now = Date.now();
      if (!event || (event.type !== "keydown" && event.type !== "focus")) lastPointerActivity = now;
      lastActivity = now;
      commitProvisional();
    }

    function setSystemIdle(idle) {
      if (idle && !systemIdle) provisional.clear();
      systemIdle = idle;
    }

    function refreshIdle() {
      try {
        chrome.runtime
          .sendMessage({ action: "wbbGetIdleState" })
          .then(response => {
            if (response && response.state) setSystemIdle(response.state !== "active");
          })
          .catch(() => {});
      } catch (e) {}
    }

    function pauseAndSave() {
      commitProvisional();
      flushSeen();
      lastWrite = Date.now();
    }

    ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll"].forEach(type =>
      window.addEventListener(type, markActive, { capture: true, passive: true })
    );
    window.addEventListener("focus", () => {
      markActive({ type: "focus" });
      refreshIdle();
    });
    window.addEventListener("blur", pauseAndSave);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        pauseAndSave();
      } else {
        markActive({ type: "focus" });
        refreshIdle();
      }
    });
    window.addEventListener("pagehide", pauseAndSave);
    try {
      chrome.runtime.onMessage.addListener(message => {
        if (message && message.action === "wbbIdleState") setSystemIdle(message.state !== "active");
      });
    } catch (e) {}
    refreshIdle();

    setInterval(() => {
      if (!settings.enabled || !settings.new2MeEnabled) {
        provisional.clear();
        return;
      }
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (systemIdle || now - lastActivity >= IDLE_AFTER_MS) {
        provisional.clear();
        return;
      }
      if (!document.hasFocus() && now - lastPointerActivity > UNFOCUSED_GRACE_MS) return;
      if (visibleCardIds.size === 0) return;
      if (now - lastActivity <= CONFIRMED_MS) {
        addSeconds(Array.from(visibleCardIds, id => [id, 1]));
      } else {
        visibleCardIds.forEach(id => provisional.set(id, (provisional.get(id) || 0) + 1));
      }
    }, 1000);
  }

  async function backfillPosition(listingId, findPosition) {
    const known = shortlistDetails && shortlistDetails[listingId];
    if (!listingId || !shortlistedSet.has(listingId) || !known || known.position || positionBackfillTried.has(listingId)) return;
    positionBackfillTried.add(listingId);
    const position = findPosition();
    if (!position) return;
    const fresh = await getStore([STORAGE_KEYS.SHORTLIST_DETAILS]);
    const all = fresh[STORAGE_KEYS.SHORTLIST_DETAILS] || {};
    const details = all[listingId];
    if (!details || details.position) return;
    details.position = position;
    details.positionAttempts = 0;
    details.positionCheckedAt = new Date().toISOString();
    shortlistDetails = all;
    await setStore({ [STORAGE_KEYS.SHORTLIST_DETAILS]: all });
  }

  async function checkListingPagePriceTracking() {
    const listingId = getCurrentListingId();
    if (!listingId || !shortlistedSet.has(listingId)) return;
    backfillPosition(listingId, extractPositionFromPage);
    const period = extractBookingPeriodFromURL(window.location.href);
    if (!period || detectAvailability(period) === false) return;
    const price = extractPriceFromPage(listingId, period);
    if (price) await recordPriceForShortlisted(listingId, price, period);
  }

  async function handleSetCustomImage(imageUrl) {
    const listingId = findListingIdForImage(imageUrl);
    if (!listingId || !shortlistedSet.has(listingId)) return;

    if (!shortlistDetails[listingId]) {
      shortlistDetails[listingId] = {};
    }

    const existingImages = shortlistDetails[listingId].images || [];
    if (existingImages.length > 0) {
      existingImages[0] = imageUrl;
    } else {
      existingImages.push(imageUrl);
    }

    shortlistDetails[listingId].images = existingImages;
    shortlistDetails[listingId].imageUrl = imageUrl;
    shortlistDetails[listingId].customImage = true;

    await setStore({ [STORAGE_KEYS.SHORTLIST_DETAILS]: shortlistDetails });
  }

  function findListingIdForImage(imageUrl) {
    const urlMatch = window.location.pathname.match(/\/rooms\/(\d+)/);
    if (urlMatch) {
      return "listing_" + urlMatch[1];
    }

    const imgElements = document.querySelectorAll(`img[src="${imageUrl}"], img[data-original-uri="${imageUrl}"]`);
    for (const img of imgElements) {
      let element = img;
      let attempts = 0;
      while (element && attempts < 20) {
        if (element.matches && element.matches(CARD_SELECTOR)) {
          const listingId = getListingId(element);
          if (listingId) {
            return listingId;
          }
        }
        element = element.parentElement;
        attempts++;
      }
    }
    return null;
  }

  function extractBookingPeriodFromURL(urlString) {
    try {
      const url = new URL(urlString || window.location.href);
      let checkin = url.searchParams.get("check_in") || url.searchParams.get("checkin");
      let checkout = url.searchParams.get("check_out") || url.searchParams.get("checkout");
      if (checkin && checkout) {
        return { checkin, checkout };
      }
    } catch (e) {}
    return null;
  }

  function getListingUrlFromCard(card) {
    const link = card.querySelector("a[href*='/rooms/']");
    return link ? link.href : null;
  }

  function extractPropertyIdFromImageUrl(imgUrl) {
    if (!imgUrl) return null;
    const match = imgUrl.match(/\/(\d{10,})\//);
    return match ? match[1] : null;
  }

  function isPropertyImage(imgUrl, expectedPropertyId) {
    if (!imgUrl) return false;
    if (!imgUrl.includes("muscache")) return false;
    if (imgUrl.includes("/icons/") || imgUrl.includes("/static/")) return false;
    if (expectedPropertyId) {
      return imgUrl.includes("/" + expectedPropertyId + "/");
    }
    const extractedId = extractPropertyIdFromImageUrl(imgUrl);
    return extractedId && extractedId.length >= 10;
  }

  function extractImagesFromCard(card) {
    const images = [];
    const listingId = getListingId(card);
    const propertyId = listingId ? listingId.replace("listing_", "") : null;
    const imgElements = card.querySelectorAll("img");
    imgElements.forEach(img => {
      const imgUrl = img.getAttribute("data-original-uri") || img.src;
      if (isPropertyImage(imgUrl, propertyId) && !images.includes(imgUrl)) {
        images.push(imgUrl);
      }
    });
    return images;
  }

  function isStrikethrough(element) {
    try {
      const style = window.getComputedStyle(element);
      return (
        (style.textDecorationLine && style.textDecorationLine.includes("line-through")) ||
        (style.textDecoration && style.textDecoration.includes("line-through"))
      );
    } catch (e) {
      return false;
    }
  }

  function containsStrikethrough(element) {
    if (!element.children || element.children.length === 0) return false;
    const allDescendants = element.querySelectorAll("*");
    for (const descendant of allDescendants) {
      if (isStrikethrough(descendant)) return true;
    }
    return false;
  }

  const PRICE_TOKEN_SRC =
    "(?:[A-Z]{1,3}\\$|R\\$|[$€£¥￥₹₩₪฿₺₱₫]|CHF|Rp|RM|kr|zł|Kč|Ft|lei)\\s?\\d(?:[\\d.,\\u00a0\\u202f ]*\\d)?|\\d(?:[\\d.,\\u00a0\\u202f ]*\\d)?\\s?(?:€|£|kr|zł|Kč|Ft|lei|CHF|₺|₫|₪|SEK|NOK|DKK|HUF|PLN|CZK|EUR)";
  const PRICE_TOKEN = new RegExp(PRICE_TOKEN_SRC);
  const TOTAL_RE = new RegExp(`(${PRICE_TOKEN_SRC})\\s*(?:total|in total|for\\s+\\d+\\s+nights?|insgesamt|au total|en total|in totale|no total|totaal|összesen|łącznie|celkem)`, "i");

  const TOTAL_PREFIX_RE = new RegExp(`(?:^|\\s)total(?:\\s+before\\s+taxes)?\\s*(${PRICE_TOKEN_SRC})`, "i");

  function totalFromText(text) {
    if (!text) return null;
    const clean = text.replace(/[\u00a0\u202f]/g, " ");
    const m = clean.match(TOTAL_RE) || clean.match(TOTAL_PREFIX_RE);
    return m ? m[1].trim() : null;
  }

  function firstPlainPrice(scope) {
    for (const span of scope.querySelectorAll("span")) {
      const text = (span.textContent || "").trim();
      if (text.length > 24) continue;
      const m = text.match(PRICE_TOKEN);
      if (m && m.index === 0 && !isStrikethrough(span) && !containsStrikethrough(span)) return m[0].trim();
    }
    return null;
  }

  function shortTextNodes(scope, maxLen) {
    return Array.from(scope.querySelectorAll("span, div")).filter(el => {
      const len = (el.textContent || "").length;
      return len > 0 && len <= maxLen;
    });
  }

  function extractPriceFromCard(card) {
    for (const el of shortTextNodes(card, 140)) {
      const total = totalFromText(el.textContent);
      if (total && !isStrikethrough(el)) return total;
    }
    return firstPlainPrice(card);
  }

  function parseRatingText(text) {
    if (!text) return null;
    const t = text.replace(/[\u00a0\u202f]/g, " ");
    const num = s => parseFloat(String(s).replace(",", "."));
    const count = s => parseInt(String(s).replace(/[,.\s]/g, ""), 10);
    const valid = r => isFinite(r) && r > 0 && r <= 5;
    let m = t.match(/(\d[.,]\d{1,2})\s*out of 5[^\d]{0,40}?(\d[\d,.]*)\s*reviews?/i);
    if (m && valid(num(m[1]))) return { rating: num(m[1]), reviewCount: count(m[2]) };
    m = t.match(/(\d[.,]\d{1,2})\s*[·•]\s*(\d[\d,.]*)\s*(?:reviews?|Bewertungen|avis|reseñas|recensioni|avaliações|beoordelingen|értékelés|opinii|hodnocení|anmeldelser|omdömen|arvostelua|değerlendirme)/i);
    if (m && valid(num(m[1]))) return { rating: num(m[1]), reviewCount: count(m[2]) };
    m = t.match(/(?:^|[^\d$€£¥.,])(\d[.,]\d{1,2})\s*\((\d[\d,.]*)\)/);
    if (m && valid(num(m[1]))) return { rating: num(m[1]), reviewCount: count(m[2]) };
    m = t.match(/(?:Rated|★)\s*(\d[.,]\d{1,2})/i) || t.match(/(\d[.,]\d{1,2})\s*out of 5/i);
    if (m && valid(num(m[1]))) {
      const c = t.match(/(\d[\d,.]*)\s*reviews?/i);
      return { rating: num(m[1]), reviewCount: c ? count(c[1]) : null };
    }
    return null;
  }

  function scriptsForListing(listingId) {
    if (!listingId) return [];
    const numericId = listingId.replace("listing_", "");
    return getJsonScriptTexts().filter(t => t.includes(numericId));
  }

  function findNearListing(listingId, finder, after = 5000, before = 2500) {
    if (!listingId) return null;
    const numericId = listingId.replace("listing_", "");
    let encodedId = null;
    try {
      encodedId = btoa(`DemandStayListing:${numericId}`);
    } catch (e) {}
    const needles = [`"${numericId}"`, `:${numericId},`, encodedId].filter(Boolean);
    for (const text of getJsonScriptTexts()) {
      for (const needle of needles) {
        let idx = text.indexOf(needle);
        let guard = 0;
        while (idx !== -1 && guard < 6) {
          const found = finder(text.slice(idx, idx + after)) || finder(text.slice(Math.max(0, idx - before), idx));
          if (found) return found;
          idx = text.indexOf(needle, idx + needle.length);
          guard++;
        }
      }
    }
    return null;
  }

  function findRatingForListingInScripts(listingId) {
    return findNearListing(listingId, slice => {
      const m = slice.match(/"avgRatingLocalized"\s*:\s*"([^"]+)"/) || slice.match(/"avgRatingA11yLabel"\s*:\s*"([^"]+)"/);
      if (m) return parseRatingText(m[1]);
      const a = slice.match(/"avgRating"\s*:\s*([\d.]+)/);
      const c = slice.match(/"reviewsCount"\s*:\s*(\d+)/);
      if (a && parseFloat(a[1]) > 0) return { rating: parseFloat(a[1]), reviewCount: c ? parseInt(c[1], 10) : null };
      return null;
    });
  }

  function extractRatingFromCard(card) {
    const spans = Array.from(card.querySelectorAll("span")).filter(s => (s.textContent || "").length < 90);
    for (const sp of spans) {
      const r = parseRatingText(sp.textContent);
      if (r) return Object.assign(r, { hasReviews: true });
    }
    const whole = parseRatingText(card.innerText || card.textContent || "");
    if (whole) return Object.assign(whole, { hasReviews: true });
    return { rating: null, reviewCount: null, hasReviews: false };
  }

  function extractDetailsFromCard(card, listingId) {
    const id = listingId || getListingId(card);
    const listingUrl = getListingUrlFromCard(card);
    const bookingPeriod = extractBookingPeriodFromURL(listingUrl) || extractBookingPeriodFromURL(window.location.href);
    const images = extractImagesFromCard(card);
    let ratingInfo = extractRatingFromCard(card);
    if (ratingInfo.rating == null) {
      const fromScripts = findRatingForListingInScripts(id);
      if (fromScripts) ratingInfo = fromScripts;
    }
    return {
      url: cleanListingUrl(listingUrl),
      price: extractPriceFromCard(card),
      rating: ratingInfo.rating,
      reviewCount: ratingInfo.reviewCount,
      imageUrl: images.length > 0 ? images[0] : null,
      images,
      selfCheckin: null,
      freeCancellation: null,
      cancellation: null,
      bookingPeriod,
      amenityCodes: [],
      beds: {},
      extractedFromPage: false,
      position: findPositionForListingInScripts(id)
    };
  }

  function bookItScopes() {
    return Array.from(document.querySelectorAll(BOOK_IT_SELECTORS));
  }

  function extractPriceFromPage(listingId, period) {
    const id = listingId || getCurrentListingId();
    const p = period || extractBookingPeriodFromURL(window.location.href);
    for (const scope of bookItScopes()) {
      for (const el of shortTextNodes(scope, 160)) {
        const total = totalFromText(el.textContent);
        if (total && !isStrikethrough(el)) return total;
      }
    }
    const urlPeriod = extractBookingPeriodFromURL(window.location.href);
    if (p && urlPeriod && Model.samePeriod(p, urlPeriod)) {
      for (const text of scriptsForListing(id)) {
        const re = /"accessibilityLabel"\s*:\s*"([^"]{3,120})"/g;
        let m;
        while ((m = re.exec(text))) {
          const total = totalFromText(m[1]);
          if (total) return total;
        }
      }
    }
    for (const scope of bookItScopes()) {
      const plain = firstPlainPrice(scope);
      if (plain) return plain;
    }
    return null;
  }

  function extractRatingFromPage(listingId) {
    const id = listingId || getCurrentListingId();
    const numericId = id ? id.replace("listing_", "") : null;
    if (numericId) {
      for (const text of scriptsForListing(id)) {
        const re = new RegExp(`"(?:listingId|productId)"\\s*:\\s*"${numericId}"[^{}]*?"guestSatisfactionOverall"\\s*:\\s*([\\d.]+)[^{}]*?"visibleReviewCount"\\s*:\\s*"?(\\d+)`);
        const m = text.match(re);
        if (m && parseFloat(m[1]) > 0) return { rating: parseFloat(m[1]), reviewCount: parseInt(m[2], 10) };
        const s = text.match(/"overallRatingStats"\s*:\s*\{[^{}]*?"ratingAverage"\s*:\s*([\d.]+)[^{}]*?"ratingCount"\s*:\s*"?(\d+)/);
        if (s && parseFloat(s[1]) > 0 && text.includes(`Hosting-${numericId}`)) return { rating: parseFloat(s[1]), reviewCount: parseInt(s[2], 10) };
      }
    }

    const candidates = [
      '[data-testid="pdp-reviews-highlight-banner-host-rating"]',
      '[data-section-id="GUEST_FAVORITE_BANNER"]',
      '[data-section-id="OVERVIEW_DEFAULT_V2"]',
      '[data-section-id="OVERVIEW_DEFAULT"]',
      '[data-section-id="TITLE_DEFAULT"]',
      '[data-section-id="REVIEWS_DEFAULT"]',
      '[data-plugin-in-point-id="REVIEWS_DEFAULT"]'
    ];
    for (const sel of candidates) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const r = parseRatingText(el.innerText || el.textContent || "");
      if (r) return r;
    }

    const banner = document.querySelector('[data-testid="pdp-reviews-highlight-banner-host-rating"] div[aria-hidden="true"]');
    const reviewBanner = document.querySelector('[data-testid="pdp-reviews-highlight-banner-host-review"]');
    if (banner) {
      const val = parseFloat((banner.textContent || "").replace(",", "."));
      if (val > 0 && val <= 5) {
        const c = reviewBanner ? (reviewBanner.textContent || "").match(/(\d[\d,.]*)/) : null;
        return { rating: val, reviewCount: c ? parseInt(c[1].replace(/[,.]/g, ""), 10) : null };
      }
    }

    const metaTitle = (document.querySelector('meta[property="og:title"]') || {}).content || "";
    const fromTitle = parseRatingText(`${metaTitle} ${document.title}`);
    if (fromTitle) return fromTitle;
    return { rating: null, reviewCount: null };
  }

  function normalizeMuscacheUrl(raw) {
    if (!raw || typeof raw !== "string") return "";
    const cleaned = raw
      .replace(/\\u002[fF]/g, "/")
      .replace(/\\u0026/g, "&")
      .replace(/\\\//g, "/")
      .trim();
    if (!/^https:\/\/[a-z0-9.-]*muscache\.com\//i.test(cleaned)) return "";
    return cleaned;
  }

  function isListingPhotoUrl(url) {
    if (!url || !/^https:\/\/[a-z0-9.-]*muscache\.com\//i.test(url)) return false;
    if (!/\/im\/pictures\/|\/pictures\//i.test(url)) return false;
    if (/\/(?:icons|static|assets|users?|profile_pic|avatars?|airbnb-platform-assets|AirbnbPlatformAssets|badges?|lombard|search|category)\b/i.test(url)) return false;
    if (/aki_policy=profile|user_profile|\.svg(?:$|\?)|im_w=(?:32|48|64|72|96)\b/i.test(url)) return false;
    if (/\/pictures\/(?:users?|pro_pictures|host|avatars?)\//i.test(url)) return false;
    return /\/pictures\/(?:miso\/Hosting-|hosting\/Hosting-|prohost-api\/Hosting-|monet\/|[0-9a-f]{8}-[0-9a-f]{4}-|\d{6,}\/)/i.test(url);
  }

  function imageBaseKey(url) {
    return url.split("?")[0];
  }

  function pushUniqueImage(images, seen, candidate) {
    if (images.length >= 5) return;
    const url = normalizeMuscacheUrl(candidate);
    if (!url || !isListingPhotoUrl(url)) return;
    const key = imageBaseKey(url);
    if (seen.has(key)) return;
    seen.add(key);
    images.push(url);
  }

  function extractImagesFromText(text) {
    const source = String(text || "");
    if (!source || !source.includes("muscache")) return [];
    const images = [];
    const seen = new Set();
    const keyedRe = /"(?:baseUrl|pictureUrl|originalUrl|xlPicture|largeRo|picture|url)"\s*:\s*"(https:(?:\\\/|\\u002[fF]|\/){2}[^"\\]*(?:\\.[^"\\]*)*muscache\.com[^"]*)"/g;
    let m;
    while ((m = keyedRe.exec(source)) && images.length < 5) {
      pushUniqueImage(images, seen, m[1]);
    }
    if (images.length < 5) {
      const genericRe = /https:\/\/a\d\.muscache\.com\/im\/pictures\/[^"'\s<>\\)]+\.(?:jpe?g|png|webp)(?:\?[^"'\s<>\\)]*)?/gi;
      while ((m = genericRe.exec(source)) && images.length < 5) {
        pushUniqueImage(images, seen, m[0]);
      }
    }
    return images;
  }

  function firstUrlFromSrcset(srcset) {
    if (!srcset) return "";
    const parts = srcset.split(",").map(s => s.trim()).filter(Boolean);
    const last = parts[parts.length - 1] || "";
    return last.split(/\s+/)[0] || "";
  }

  function extractImagesFromPage() {
    const images = [];
    const seen = new Set();
    const heroSelectors = [
      "._skzmvy img",
      '[data-section-id="HERO_DEFAULT"] img',
      '[data-plugin-in-point-id="HERO_DEFAULT"] img',
      '[data-testid="photo-viewer"] img',
      'button[data-testid*="photo"] img',
      '[data-section-id="HERO_DEFAULT"] picture source'
    ];

    for (const selector of heroSelectors) {
      const nodes = document.querySelectorAll(selector);
      for (const el of nodes) {
        if (images.length >= 5) break;
        const raw =
          el.getAttribute("data-original-uri") ||
          el.getAttribute("src") ||
          firstUrlFromSrcset(el.getAttribute("srcset"));
        if (!raw) continue;
        const url = normalizeMuscacheUrl(raw);
        if (!url || !url.includes("muscache")) continue;
        if (/\/(?:icons|static|users?|avatars?|AirbnbPlatformAssets|airbnb-platform-assets)\b|aki_policy=profile|\.svg(?:$|\?)/i.test(url)) continue;
        const key = imageBaseKey(url);
        if (!seen.has(key)) {
          seen.add(key);
          images.push(url);
        }
      }
      if (images.length > 0) break;
    }

    if (images.length < 5) {
      document.querySelectorAll('img[src*="muscache"], img[data-original-uri*="muscache"]').forEach(imgEl => {
        if (images.length >= 5) return;
        pushUniqueImage(images, seen, imgEl.getAttribute("data-original-uri") || imgEl.getAttribute("src") || "");
      });
    }

    if (images.length < 5) {
      const scripts = getJsonScriptTexts();
      for (const text of scripts) {
        if (images.length >= 5) break;
        extractImagesFromText(text).forEach(url => pushUniqueImage(images, seen, url));
      }
    }

    if (images.length === 0) {
      const og = document.querySelector('meta[property="og:image"], meta[name="twitter:image"]');
      if (og) {
        const content = og.getAttribute("content") || "";
        pushUniqueImage(images, seen, content);
      }
    }

    return images;
  }

  const FULL_AMENITY_LIST_MIN = 12;
  const currentListingNumber = () => String(getCurrentListingId() || "").replace(/\D/g, "");
  const emptyAmenities = () => ({ available: new Set(), unavailable: new Set(), names: new Set(), hasNetflix: false, complete: false });

  function addAmenityName(names, text) {
    const name = Model.cleanAmenityName(text);
    if (name) names.add(name);
  }

  function amenitiesFromDom() {
    const found = emptyAmenities();
    found.hasNetflix = detectNetflix();
    const listing = currentListingNumber();
    document.querySelectorAll('[id^="pdp_"]').forEach(el => {
      const code = Model.amenityCode(el.id, listing);
      if (!code) return;
      const missing = /unavailable/i.test(el.id);
      (missing ? found.unavailable : found.available).add(code);
      if (!missing && !/subtitle$/i.test(el.id)) addAmenityName(found.names, el.textContent);
      if (!missing && el.closest('[role="dialog"], [data-testid="modal-container"]')) found.complete = true;
    });
    const onAmenitiesPage = window.location.pathname.includes("/amenities");
    if (onAmenitiesPage && found.available.size + found.unavailable.size >= FULL_AMENITY_LIST_MIN) found.complete = true;
    if (found.available.size === 0) {
      const inDialog = onAmenitiesPage ? ', [role="dialog"] li' : "";
      document.querySelectorAll(`[data-section-id*="AMENITIES"] li, [data-section-id*="AMENITIES"] [role="listitem"]${inDialog}`).forEach(el => {
        if (el.querySelector("del, s")) return;
        addAmenityName(found.names, String(el.innerText || el.textContent || "").split("\n")[0]);
      });
    }
    return found;
  }

  function jsonArrayAt(text, from) {
    let depth = 0;
    let inString = false;
    for (let i = from; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (ch === "\\") i++;
        else if (ch === '"') inString = false;
      } else if (ch === '"') {
        inString = true;
      } else if (ch === "[" || ch === "{") {
        depth++;
      } else if (ch === "]" || ch === "}") {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(text.slice(from, i + 1));
          } catch (e) {
            return null;
          }
        }
      }
    }
    return null;
  }

  const AMENITY_LIST_KEYS = [
    ["seeAllAmenitiesGroups", true],
    ["previewAmenitiesGroups", false]
  ];

  function readAmenityGroups(groups, found, listing) {
    (Array.isArray(groups) ? groups : []).forEach(group => {
      const items = group && Array.isArray(group.amenities) ? group.amenities : [];
      items.forEach(item => {
        if (!item || typeof item !== "object") return;
        const id = String(item.id == null ? "" : item.id);
        const isAvailable = item.available !== false && !/unavailable/i.test(id);
        const code = Model.amenityCode(id, listing);
        if (code) (isAvailable ? found.available : found.unavailable).add(code);
        if (!isAvailable) return;
        addAmenityName(found.names, item.title);
        if (/netflix/i.test(`${item.title || ""} ${item.subtitle || ""}`)) found.hasNetflix = true;
      });
    });
  }

  function amenitiesFromText(text) {
    const source = String(text || "");
    const found = emptyAmenities();
    const listing = currentListingNumber();
    const escaped = source.includes('\\"seeAllAmenitiesGroups') || source.includes('\\"previewAmenitiesGroups');
    const variants = escaped ? [source, source.replace(/\\\\/g, "\u0000").replace(/\\"/g, '"').replace(/\u0000/g, "\\")] : [source];
    variants.forEach(variant => {
      AMENITY_LIST_KEYS.forEach(([key, isFullList]) => {
        const pattern = new RegExp(`"${key}"\\s*:\\s*\\[`, "g");
        while (pattern.exec(variant)) {
          const before = found.available.size + found.names.size;
          readAmenityGroups(jsonArrayAt(variant, pattern.lastIndex - 1), found, listing);
          if (isFullList && found.available.size + found.names.size > before) found.complete = true;
        }
      });
    });
    return found.available.size + found.names.size > 0 ? found : null;
  }

  function mergeAmenitySources(sources) {
    const merged = emptyAmenities();
    sources.filter(Boolean).forEach(source => {
      source.available.forEach(code => merged.available.add(code));
      source.unavailable.forEach(code => merged.unavailable.add(code));
      source.names.forEach(name => merged.names.add(name));
      merged.hasNetflix = merged.hasNetflix || source.hasNetflix;
      merged.complete = merged.complete || source.complete;
    });
    return merged;
  }

  function amenitiesFromScripts() {
    const sources = getJsonScriptTexts()
      .filter(text => text.includes("AmenitiesGroups"))
      .map(amenitiesFromText)
      .filter(Boolean);
    return sources.length > 0 ? mergeAmenitySources(sources) : null;
  }

  function extractAmenities(embedded = amenitiesFromScripts()) {
    const all = mergeAmenitySources([amenitiesFromDom(), embedded]);
    return {
      codes: Array.from(all.available).filter(code => !all.unavailable.has(code)),
      names: Array.from(all.names).slice(0, Model.MAX_AMENITY_NAMES),
      hasNetflix: all.hasNetflix,
      complete: all.complete
    };
  }

  const amenityFields = amenities => ({
    amenityCodes: amenities.codes,
    amenityNames: amenities.names,
    selfCheckin: SELF_CHECKIN_CODES.some(code => amenities.codes.includes(code)),
    hasNetflix: amenities.hasNetflix,
    extractedFromPage: amenities.complete
  });

  const MONTH_LOOKUP = (() => {
    const map = new Map();
    const add = (name, idx) => {
      const k = String(name || "").toLowerCase().replace(/\.$/, "").trim();
      if (k && !/\d/.test(k) && !map.has(k)) map.set(k, idx);
    };
    const locales = ["en", "de", "fr", "es", "it", "pt", "nl", "hu", "pl", "cs", "sk", "da", "sv", "nb", "fi", "tr", "lt", "lv", "et", "is", "hr", "sr-Latn", "sr", "el", "bg", "sl", "ro", "he", "ar", "ru", "uk", "ca"];
    locales.forEach(loc => {
      for (let m = 0; m < 12; m++) {
        const d = new Date(Date.UTC(2026, m, 15, 12));
        ["long", "short"].forEach(style => {
          try {
            add(new Intl.DateTimeFormat(loc, { month: style, timeZone: "UTC" }).format(d), m);
            new Intl.DateTimeFormat(loc, { month: style, day: "numeric", timeZone: "UTC" }).formatToParts(d).forEach(p => {
              if (p.type === "month") add(p.value, m);
            });
          } catch (e) {}
        });
      }
    });
    add("sept", 8);
    return map;
  })();
  const MONTH_ALT = Array.from(MONTH_LOOKUP.keys()).sort((a, b) => b.length - a.length).map(escapeRe).join("|");
  const DATE_RE = new RegExp(
    `(\\d{1,2})\\.?\\s*(?:de\\s+)?(${MONTH_ALT})\\.?(?:\\s*,?\\s*(?:de\\s+)?(\\d{4}))?|(${MONTH_ALT})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?|(\\d{4})-(\\d{2})-(\\d{2})|\\b(today|tomorrow)\\b`,
    "i"
  );
  const RE_NONREF = /non-?refundable|not refundable|nicht erstattungsfähig|non remboursable|no reembolsable|non rimborsabile|não reembolsável|niet restitueerbaar|nem visszatéríthető|bezzwrotn|nevratn|no refund/i;
  const RE_PARTIAL = /partial refund|teilweise (?:rück)?erstattung|teilerstattung|remboursement partiel|reembolso parcial|rimborso parziale|gedeeltelijke terugbetaling|részleges visszatérítés|częściowy zwrot|částečn/i;
  const RE_FREE = /free cancell?ation|cancel for free|kostenlose? stornierung|kostenlos stornier|annulation gratuite|cancelación gratuita|cancellazione gratuita|cancelamento gratuito|gratis annuleren|ingyenes lemondás|bezpłatne anulowanie|zrušení zdarma|gratis afbestilling|avbokning utan kostnad|ilmainen peruutus|ücretsiz iptal/i;
  const RE_FULL = /full refund|volle (?:rück)?erstattung|vollständige (?:rück)?erstattung|remboursement intégral|reembolso total|rimborso totale|reembolso integral|volledige terugbetaling|teljes visszatérítés|pełny zwrot|plnou náhradu/i;
  const RE_HOURS = /(?:for|within|during|first|innerhalb von|pendant|durante|entro|binnen)\s+(?:the\s+first\s+)?(\d{1,3})\s*(?:hours?|hrs?|h\b|stunden|heures|horas|ore|uur|óra)/i;
  const RE_GENERIC = /change your mind|if your plans change|choose a cancellation policy|cancellation policy$/i;

  function resolveCancelDate(match, period) {
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (match[10]) {
      const d = new Date(today);
      if (/tomorrow/i.test(match[10])) d.setDate(d.getDate() + 1);
      return iso(d);
    }
    if (match[7]) return `${match[7]}-${match[8]}-${match[9]}`;
    let day, month, year;
    if (match[2]) {
      day = parseInt(match[1], 10);
      month = MONTH_LOOKUP.get(match[2].toLowerCase().replace(/\.$/, ""));
      year = match[3] ? parseInt(match[3], 10) : null;
    } else {
      month = MONTH_LOOKUP.get(match[4].toLowerCase().replace(/\.$/, ""));
      day = parseInt(match[5], 10);
      year = match[6] ? parseInt(match[6], 10) : null;
    }
    if (month == null || !(day >= 1 && day <= 31)) return null;
    if (!year) {
      const anchor = period && period.checkin ? new Date(`${period.checkin}T12:00:00`) : null;
      if (anchor && !isNaN(anchor)) {
        year = anchor.getFullYear();
        if (new Date(year, month, day, 12) > anchor) year -= 1;
      } else {
        year = today.getFullYear();
        if (new Date(year, month, day, 12) < new Date(today.getTime() - 2 * 86400000)) year += 1;
      }
    }
    return iso(new Date(year, month, day, 12));
  }

  function classifyCancellationText(text, period) {
    const sentences = String(text || "")
      .replace(/[\u00a0\u202f]/g, " ")
      .split(/(?<=[^\d\s][.!?])\s+|\n+|\s[·•|]\s|;\s/)
      .map(s => s.trim())
      .filter(s => s.length > 3 && s.length < 400);
    const found = { dated: null, hours: null, partial: null, none: null, undated: null };
    sentences.forEach(sentence => {
      if (RE_GENERIC.test(sentence)) return;
      const freeMatch = sentence.match(RE_FREE) || sentence.match(RE_FULL);
      const partialMatch = sentence.match(RE_PARTIAL);
      let clause = sentence;
      if (partialMatch) {
        if (!freeMatch || freeMatch.index > partialMatch.index) {
          if (!found.partial) found.partial = { status: "partial", text: sentence };
          return;
        }
        clause = sentence.slice(0, partialMatch.index);
      }
      if (freeMatch) {
        const hours = clause.match(RE_HOURS);
        const dateMatch = clause.slice(freeMatch.index).match(DATE_RE) || clause.match(DATE_RE);
        if (hours && (!dateMatch || hours.index < (dateMatch.index || 0))) {
          if (!found.hours) found.hours = { status: "hours", hours: parseInt(hours[1], 10), text: sentence };
          return;
        }
        if (dateMatch) {
          const until = resolveCancelDate(dateMatch, period);
          if (until && !found.dated) found.dated = { status: "free", until, text: sentence };
          return;
        }
        if (RE_FREE.test(clause) && !found.undated) found.undated = { status: "free", until: null, text: sentence };
        return;
      }
      if (RE_NONREF.test(sentence) && !found.none) found.none = { status: "none", text: sentence };
    });
    return found.dated || found.hours || found.partial || found.none || found.undated || null;
  }

  function cancellationSources(listingId) {
    const sources = [];
    const push = el => {
      if (el) sources.push(el.innerText || el.textContent || "");
    };
    document.querySelectorAll('[data-section-id="POLICIES_DEFAULT"], [data-plugin-in-point-id="POLICIES_DEFAULT"], [data-section-id*="CANCELLATION"], [data-testid*="cancellation"]').forEach(push);
    bookItScopes().forEach(push);
    [".cfdy3dj", ".cmrrfxs"].forEach(sel => push(document.querySelector(sel)));
    const urlPeriod = extractBookingPeriodFromURL(window.location.href);
    if (urlPeriod) {
      scriptsForListing(listingId).forEach(text => {
        const strings = [];
        const re = /"([^"\\]{0,240}(?:cancel|refund|Cancel|Refund|Stornier|annul|reembols|rimbors|visszatérít)[^"\\]{0,240})"/g;
        let m;
        while ((m = re.exec(text)) && strings.length < 60) strings.push(m[1]);
        if (strings.length) sources.push(strings.join("\n"));
      });
    }
    return sources;
  }

  function extractCancellationInfo(listingId, period) {
    const p = period || extractBookingPeriodFromURL(window.location.href);
    for (const text of cancellationSources(listingId || getCurrentListingId())) {
      const result = classifyCancellationText(text, p);
      if (result) return result;
    }
    return { status: "unknown" };
  }

  function legacyCancellationValue(c) {
    if (!c || !c.status || c.status === "unknown") return null;
    if (c.status === "free") return c.until ? Model.formatShortDate(c.until) : true;
    return false;
  }

  function extractBedData(listingId) {
    const id = listingId || getCurrentListingId();
    for (const text of getJsonScriptTexts()) {
      if (!text.includes("sleepingArrangements")) continue;
      const beds = Model.bedsFromText(text, id);
      if (beds) return beds;
    }
    const sections = document.querySelectorAll('[data-section-id^="SLEEPING_ARRANGEMENT"], [data-plugin-in-point-id^="SLEEPING_ARRANGEMENT"]');
    for (const section of sections) {
      const lines = (section.innerText || "").split(/\n+/).map(line => line.trim()).filter(Boolean);
      const beds = Model.bedsFromPhrases(lines);
      if (beds) return beds;
    }
    return Model.emptyBeds();
  }

  function detectAvailability(period) {
    const bodyTxt = (document.body.innerText || "").toLowerCase();
    if (/this place (?:isn't|is not) available|listing is no longer available|this listing is unavailable/.test(bodyTxt)) return false;
    if (!period) return null;
    const scopes = bookItScopes();
    if (scopes.length === 0) return null;
    const txt = scopes.map(s => s.innerText || s.textContent || "").join("\n").toLowerCase();
    if (
      /those dates are not available|dates? (?:are|is) not available|not available for (?:the|these|your) dates|sold out|no longer available|isn't available|is not available|unavailable/.test(txt)
    ) {
      return false;
    }
    const buttons = scopes.flatMap(s => Array.from(s.querySelectorAll("button, a[role='button']")));
    if (buttons.some(b => /^(reserve|request to book|book now|book)$/i.test((b.textContent || "").trim()))) return true;
    if (extractPriceFromPage(getCurrentListingId(), period)) return true;
    return null;
  }

  const MIN_STAY_PATTERNS = [
    /minimum (?:stay|of|booking)\D{0,24}?(\d{1,3})/gi,
    /(\d{1,3})[-\s]?nights? minimum/gi,
    /mindest(?:aufenthalt|dauer|buchungsdauer)\D{0,30}?(\d{1,3})/gi,
    /(?:séjour|durée de séjour|durée) minim(?:um|ale)\D{0,30}?(\d{1,3})/gi,
    /(?:estancia|estadía|estadia|permanencia|reserva) mínima\D{0,30}?(\d{1,3})/gi,
    /soggiorno minimo\D{0,30}?(\d{1,3})/gi,
    /minim(?:aal|um|ale)\s?verblijf\D{0,30}?(\d{1,3})/gi,
    /minimális (?:tartózkodás|foglalás|időtartam)\D{0,30}?(\d{1,3})/gi,
    /legalább (\d{1,3}) éj/gi,
    /minimalny (?:pobyt|okres pobytu)\D{0,30}?(\d{1,3})/gi,
    /minimální (?:pobyt|délka pobytu)\D{0,30}?(\d{1,3})/gi,
    /(?:minsta|minimum|minimal) (?:vistelse|opphold|ophold)\D{0,30}?(\d{1,3})/gi,
    /minimumsophold\D{0,30}?(\d{1,3})/gi,
    /vähimmäis\S*\D{0,30}?(\d{1,3})/gi,
    /minimum konaklama\D{0,30}?(\d{1,3})/gi,
    /最低宿泊数\D{0,10}?(\d{1,3})/g,
    /(\d{1,3})\s*泊以上/g,
    /최소\s*숙박\D{0,10}?(\d{1,3})/g,
    /最(?:短|少)入住\D{0,10}?(\d{1,3})/g
  ];
  const DATES_REJECTED_RE = /add dates for prices|add dates to see prices|enter dates for prices|check availability|verfügbarkeit prüfen|vérifier (?:la )?disponibilité|ajoutez des dates|comprobar disponibilidad|consultar disponibilidad|agrega fechas|añade (?:las )?fechas|verifica (?:la )?disponibilità|aggiungi (?:le )?date|elérhetőség ellenőrzése|add meg a dátumokat|beschikbaarheid controleren|voeg data toe|verificar disponibilidade|adicione (?:as )?datas|sprawdź dostępność|dodaj daty|zkontrolovat dostupnost|kontrollera tillgänglighet|sjekk tilgjengelighet|tjek tilgængelighed|tarkista saatavuus|müsaitlik durumunu kontrol/i;

  function stayNights(period) {
    const nights = Math.round((Date.parse(period.checkout) - Date.parse(period.checkin)) / 86400000);
    return nights > 0 ? nights : 0;
  }

  function minStayFromText(text) {
    let best = 0;
    MIN_STAY_PATTERNS.forEach(re => {
      re.lastIndex = 0;
      let match;
      while ((match = re.exec(text))) {
        const n = Number(match[1]);
        if (n > best && n < 400) best = n;
      }
    });
    return best;
  }

  function minStayFromScripts(texts, period) {
    const values = new Set();
    for (const text of texts) {
      if (!text || !/minNights|min_nights|minimumNights/.test(text)) continue;
      const at = text.indexOf(`"${period.checkin}"`);
      if (at !== -1) {
        const near = text.slice(Math.max(0, at - 300), at + 400).match(/"(?:minNights|min_nights|minimumNights)"\s*:\s*(\d{1,3})/);
        if (near) return Number(near[1]);
      }
      const re = /"(?:listingMinNights|minNights|min_nights|minimumNights)"\s*:\s*(\d{1,3})/g;
      let match;
      while ((match = re.exec(text)) && values.size < 8) values.add(Number(match[1]));
    }
    return values.size === 1 ? [...values][0] : 0;
  }

  function detectPriceIssue(period, deep, extraTexts) {
    if (!Model.validPeriod(period)) return null;
    const nights = stayNights(period);
    if (!nights) return null;
    const issue = { checkin: period.checkin, checkout: period.checkout, nights, at: new Date().toISOString() };
    const scopes = bookItScopes();
    document.querySelectorAll("[data-section-id*='AVAILABILITY'], [data-plugin-in-point-id*='AVAILABILITY'], [role='dialog']").forEach(el => scopes.push(el));
    const fromText = minStayFromText(scopes.map(el => el.innerText || el.textContent || "").join("\n"));
    if (fromText > nights) return Object.assign(issue, { reason: "minStay", minNights: fromText });
    if (!deep) return null;
    const fromScripts = minStayFromScripts(getJsonScriptTexts().concat(extraTexts || []), period);
    if (fromScripts > nights) return Object.assign(issue, { reason: "minStay", minNights: fromScripts });
    const bookIt = bookItScopes().map(el => el.innerText || el.textContent || "").join("\n");
    if (bookIt && DATES_REJECTED_RE.test(bookIt)) return Object.assign(issue, { reason: "datesRejected", minNights: null });
    return null;
  }

  const formatPosition = Model.formatPosition;
  const positionFromText = Model.positionFromText;

  function getJsonScriptTexts() {
    return Array.from(document.querySelectorAll("script[type='application/ld+json'], script[type='application/json'], script#data-deferred-state-0, script[id^='data-']"))
      .map(el => el.textContent || "")
      .filter(t => t.length > 0);
  }

  function positionFromUrl(href) {
    if (!href) return null;
    const decoded = decodeURIComponent(href);
    const patterns = [
      /[?&](?:ll|q|center|query|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
      /@(-?\d+\.\d+),(-?\d+\.\d+)/
    ];
    for (const re of patterns) {
      const m = decoded.match(re);
      if (m) {
        const pos = formatPosition(m[1], m[2]);
        if (pos) return pos;
      }
    }
    return null;
  }

  function extractPositionFromPage() {
    const onListingPage = /\/rooms\/\d+/.test(window.location.pathname);
    const scripts = getJsonScriptTexts();
    for (const text of scripts) {
      const isStructuredData = onListingPage && text.includes("schema.org") && text.includes('"latitude"');
      const pos = isStructuredData ? positionFromText(text) : text.includes("LOCATION_DEFAULT") ? Model.positionFromHtml(text) : null;
      if (pos) return pos;
    }

    const locationSection = document.querySelector("[data-section-id='LOCATION_DEFAULT'], [data-plugin-in-point-id='LOCATION_DEFAULT']") || document;
    const links = locationSection.querySelectorAll("a[href*='google.'][href*='maps'], a[href*='maps.google']");
    for (const a of links) {
      const pos = positionFromUrl(a.getAttribute("href"));
      if (pos) return pos;
    }
    const staticMaps = locationSection.querySelectorAll("img[src*='staticmap'], img[src*='center=']");
    for (const img of staticMaps) {
      const pos = positionFromUrl(img.getAttribute("src"));
      if (pos) return pos;
    }

    if (onListingPage) {
      for (const text of scripts) {
        const pos = positionFromText(text);
        if (pos) return pos;
      }
    }
    return null;
  }

  const hasListingContent = () => !!document.querySelector("[data-section-id], [data-plugin-in-point-id]");

  function detectRemoved() {
    const text = ((document.body && document.body.innerText) || "").slice(0, 8000).toLowerCase();
    if (/listing (?:is|was) no longer available|listing has been (?:removed|deleted|deactivated)|no longer (?:listed|hosted) on airbnb/.test(text)) return true;
    if (hasListingContent()) return false;
    return /^\s*4(?:04|10)\b/.test(document.title) || /we can.t seem to find the page|page you.re looking for (?:doesn.t|does not) exist|error code:? ?4(?:04|10)/.test(text);
  }

  const removedListingDetails = () => ({
    isRemoved: true,
    isUnavailable: true,
    price: null,
    images: [],
    amenityCodes: [],
    bookingPeriod: extractBookingPeriodFromURL(window.location.href),
    url: cleanListingUrl(window.location.href)
  });

  function detectTransientFailure() {
    if (hasListingContent()) return false;
    const text = ((document.body && document.body.innerText) || "").slice(0, 4000).toLowerCase();
    if (!text.trim()) return true;
    return /too many requests|something went wrong|temporarily unavailable|try again later|service unavailable|unusual traffic|access denied|error code:?\s*(?:429|500|502|503|504)/.test(text);
  }

  function ratingFromHtml(html) {
    if (!html) return null;
    const m = html.match(/"ratingValue"\s*:\s*"?([1-5](?:\.\d+)?)"?/i) || html.match(/"overallRating"\s*:\s*([1-5](?:\.\d+)?)/i) || html.match(/"starRating"\s*:\s*([1-5](?:\.\d+)?)/i);
    const rc = html.match(/"reviewCount"\s*:\s*"?(\d+)"?/i) || html.match(/"visibleReviewCount"\s*:\s*"?(\d+)"?/i);
    const rating = m ? parseFloat(m[1]) : null;
    const reviewCount = rc ? parseInt(rc[1], 10) : null;
    if (rating && isFinite(rating) && rating > 0 && rating <= 5) {
      return { rating, reviewCount: reviewCount != null && isFinite(reviewCount) ? reviewCount : null };
    }
    return null;
  }

  let lastSnapshot = null;
  function fetchListingSnapshot(listingId) {
    const key = `${listingId}|${cleanListingUrl(location.href)}`;
    if (lastSnapshot?.key === key && lastSnapshot.until > Date.now()) return lastSnapshot.promise;
    lastSnapshot = { key, until: Date.now() + 60000, promise: readListingSnapshot(listingId) };
    return lastSnapshot.promise;
  }

  async function readListingSnapshot(listingId) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const url = new URL(cleanListingUrl(location.href));
      url.pathname = `/rooms/${listingId.replace("listing_", "")}`;
      const res = await fetch(url.href, { credentials: "same-origin", signal: controller.signal });
      const path = new URL(res.url).pathname;
      const gone = res.status === 404 || res.status === 410;
      const transient = res.status === 429 || res.status === 403 || res.status >= 500;
      const failure = res.status === 403 ? { blocked: true, reason: "Access was declined. Open the listing manually." } : res.status === 429 || res.status === 503 ? { retryAt: WhereRecovery.retryAfter(res.headers.get("Retry-After")), reason: "Airbnb requested a pause" } : null;
      return { gone, transient, failure, url: res.url, html: res.ok && !gone && path.replace(/\/$/, "") === url.pathname ? await res.text() : "" };
    } catch (e) {
      return { gone: false, transient: true, html: "" };
    } finally {
      clearTimeout(timer);
    }
  }

  const findPositionForListingInScripts = listingId => findNearListing(listingId, positionFromText, 4000, 1500);
  function detectNetflix() {
    for (const el of document.querySelectorAll('[id^="pdp_"]')) {
      if (!el.id.includes("unavailable") && /netflix/i.test(el.textContent || "")) return true;
    }
    for (const section of document.querySelectorAll('[data-section-id*="AMENITIES"]')) {
      if (/netflix/i.test(section.textContent || "")) return true;
    }
    return false;
  }

  function extractFullDetailsFromPage() {
    const listingId = getCurrentListingId();
    const bookingPeriod = extractBookingPeriodFromURL(window.location.href);
    const availability = detectAvailability(bookingPeriod);
    const price = availability === false ? null : extractPriceFromPage(listingId, bookingPeriod);
    const ratingInfo = extractRatingFromPage(listingId);
    const images = extractImagesFromPage();
    const cancellation = bookingPeriod && availability !== false ? extractCancellationInfo(listingId, bookingPeriod) : null;
    const priceIssue = bookingPeriod && !price && availability !== false ? detectPriceIssue(bookingPeriod, false) : null;
    return {
      price,
      rating: ratingInfo.rating,
      reviewCount: ratingInfo.reviewCount,
      images,
      imageUrl: images[0] || null,
      cancellation,
      freeCancellation: legacyCancellationValue(cancellation),
      bookingPeriod,
      url: cleanListingUrl(window.location.href),
      ...amenityFields(extractAmenities()),
      beds: extractBedData(),
      isUnavailable: availability === false,
      isRemoved: detectRemoved(),
      availabilityKnown: availability !== null,
      priceIssue,
      position: extractPositionFromPage()
    };
  }

  function retainSample(previous, next) {
    if (!previous || next.isRemoved || next.url !== previous.url) return next;
    if (!next.images?.length && previous.images?.length) {
      next.images = previous.images;
      next.imageUrl = previous.imageUrl;
    }
    if (!next.price && !next.isUnavailable && Model.samePeriod(previous.bookingPeriod, next.bookingPeriod)) next.price = previous.price;
    if (next.price || next.isUnavailable) next.priceIssue = null;
    else if (!next.priceIssue && previous.priceIssue && Model.samePeriod(previous.bookingPeriod, next.bookingPeriod)) next.priceIssue = previous.priceIssue;
    next.amenityCodes = [...new Set([...(previous.amenityCodes || []), ...(next.amenityCodes || [])])];
    next.amenityNames = [...new Set([...(previous.amenityNames || []), ...(next.amenityNames || [])])].slice(0, Model.MAX_AMENITY_NAMES);
    next.extractedFromPage ||= previous.extractedFromPage;
    next.position ||= previous.position;
    next.rating ??= previous.rating;
    next.reviewCount ??= previous.reviewCount;
    if (!Model.bedTotal(next.beds)) next.beds = previous.beds;
    return next;
  }

  async function waitForPageDetails(timeoutMs) {
    if (detectRemoved()) return removedListingDetails();
    const onAmenitiesPage = window.location.pathname.includes("/amenities");
    const contentCutoff = Math.min(10000, Math.max(4500, Math.round(timeoutMs * 0.62)));
    const start = Date.now();
    let details = extractFullDetailsFromPage();
    let lastAmenityCount = -1;
    let lastImageCount = -1;
    while (Date.now() - start < timeoutMs && !details.isRemoved) {
      const elapsed = Date.now() - start;
      const hasContent = hasListingContent();
      if (elapsed > contentCutoff && !hasContent) break;
      const hasDates = !!details.bookingPeriod;
      const amenityCount = details.amenityCodes.length + details.amenityNames.length;
      const amenitiesStable = amenityCount === lastAmenityCount && (amenityCount > 0 || elapsed > 2000);
      lastAmenityCount = amenityCount;
      const imageCount = Array.isArray(details.images) ? details.images.length : 0;
      const imagesStable = imageCount > 0 && (imageCount >= 5 || imageCount === lastImageCount);
      lastImageCount = imageCount;
      const imagesReady = imagesStable || elapsed > contentCutoff;
      const amenitiesReady = (details.extractedFromPage && amenitiesStable) || elapsed > (onAmenitiesPage ? Math.min(12000, Math.round(timeoutMs * 0.72)) : 5000);
      const priceReady = !hasDates || !!details.price || details.isUnavailable || !!details.priceIssue || elapsed > Math.min(14000, Math.round(timeoutMs * 0.82));
      const cancelReady = !hasDates || details.isUnavailable || (details.cancellation && details.cancellation.status !== "unknown") || elapsed > 10000;
      const ratingReady = details.rating != null || elapsed > 7000;
      const positionReady = !!details.position || elapsed > 5500;
      if (hasContent && imagesReady && amenitiesReady && priceReady && cancelReady && ratingReady && positionReady) break;
      await sleep(600);
      details = retainSample(details, extractFullDetailsFromPage());
    }
    if (details.isRemoved) return removedListingDetails();
    const listingId = getCurrentListingId();
    const needsBeds = !Model.bedTotal(details.beds);
    const needsImages = !Array.isArray(details.images) || details.images.length === 0;
    const needsRating = details.rating == null;
    let snapshotTransient = false;
    const needsPrice = !!details.bookingPeriod && !details.price && !details.isUnavailable && !details.priceIssue;
    let snapshotHtml = "";
    if (listingId && (needsImages || needsPrice || !details.position || !details.extractedFromPage || !hasListingContent() || needsBeds || needsRating)) {
      const snapshot = await fetchListingSnapshot(listingId);
      if (snapshot.gone) return removedListingDetails();
      snapshotTransient = !!snapshot.transient;
      if (snapshot.failure) details.transportFailure = snapshot.failure;
      if (snapshot.html) {
        snapshotHtml = snapshot.html;
        if (needsPrice && Model.samePeriod(details.bookingPeriod, Model.periodFromUrl(snapshot.url))) {
          const document = new DOMParser().parseFromString(snapshot.html, "text/html");
          for (const scope of document.querySelectorAll(BOOK_IT_SELECTORS)) {
            for (const el of shortTextNodes(scope, 160)) {
              if (el.closest("del,s") || el.querySelector("del,s")) continue;
              const price = totalFromText(el.textContent);
              if (price) { details.price = price; break; }
            }
            if (details.price) break;
          }
        }
        if (needsImages) {
          const snapImages = extractImagesFromText(snapshot.html);
          if (snapImages.length > 0) {
            details.images = snapImages;
            details.imageUrl = snapImages[0];
          }
        }
        if (needsBeds) details.beds = Model.bedsFromText(snapshot.html, listingId) || details.beds;
        if (!details.position) details.position = Model.positionFromHtml(snapshot.html, true);
        if (!details.extractedFromPage) {
          const extracted = extractAmenities(amenitiesFromText(snapshot.html));
          if (extracted.codes.length > 0 || extracted.names.length > 0 || extracted.complete) {
            Object.assign(details, amenityFields(extracted));
          }
        }
        if (needsRating) {
          const rInfo = ratingFromHtml(snapshot.html);
          if (rInfo) {
            details.rating = rInfo.rating;
            if (details.reviewCount == null && rInfo.reviewCount != null) details.reviewCount = rInfo.reviewCount;
          }
        }
      }
    }
    if (details.bookingPeriod && !details.price && !details.isUnavailable) {
      details.priceIssue = details.priceIssue || detectPriceIssue(details.bookingPeriod, true, snapshotHtml ? [snapshotHtml] : []);
    } else {
      details.priceIssue = null;
    }
    const stillNoImages = !Array.isArray(details.images) || details.images.length === 0;
    const stillNoAmenities = !details.extractedFromPage && details.amenityCodes.length === 0 && details.amenityNames.length === 0;
    details.transientError = !!(snapshotTransient && stillNoImages && stillNoAmenities) || (stillNoImages && stillNoAmenities && detectTransientFailure());
    return details;
  }

  async function addToShortlist(listingId, card = null) {
    const fresh = await getStore([STORAGE_KEYS.SHORTLIST_DETAILS]);
    const all = fresh[STORAGE_KEYS.SHORTLIST_DETAILS] || {};
    const previous = all[listingId] || null;
    const extracted = card ? extractDetailsFromCard(card, listingId) : extractFullDetailsFromPage();
    const details = buildListingRecord(listingId, extracted, previous);
    const response = await chrome.runtime.sendMessage({ action: "commitListingChanges", addIds: [listingId], edits: [{ path: [listingId], value: details }] });
    if (!response?.success) throw new Error("The listing was not saved");
    return details;
  }

  function buildListingRecord(listingId, extracted, previous) {
    const details = Object.assign({}, extracted, {
      addedAt: new Date().toISOString(),
      url: extracted.url || `${location.origin}/rooms/${listingId.replace("listing_", "")}`,
      needsRefresh: true,
      priceTracker: null,
      price: null,
      priceAmount: null,
      priceStatus: "pending"
    });
    if (Model.validPeriod(details.bookingPeriod) && !Model.periodFromUrl(details.url)) details.url = Model.withPeriod(details.url, details.bookingPeriod);
    Model.normalize(details);
    if (extracted.isUnavailable) Model.markUnavailable(details);
    else if (extracted.price) Model.recordPrice(details, extracted.price, details.bookingPeriod, { force: true });

    if (previous && previous.manualOverrides && previous.manualOverrides.position && previous.position) {
      details.position = previous.position;
      details.manualOverrides = { position: true };
    }
    if (!details.position) delete details.position;
    if (previous && previous.customImage) {
      if (previous.images && previous.images.length) details.images = [...previous.images];
      details.imageUrl = previous.imageUrl;
      details.customImage = true;
    }

    return details;
  }

  function requestBackgroundRetrieval(listingId, url) {
    if (autoRetrieveOnShortlist && url) chrome.runtime.sendMessage({ action: "openHiddenTabForExtraction", listingId, url }).catch(() => {});
  }

  async function completeFromListingPage(listingId, url) {
    const details = await waitForPageDetails(6000);
    if (!shortlistedSet.has(listingId) || getCurrentListingId() !== listingId) return;
    await chrome.runtime.sendMessage({ action: "listingDetailsExtracted", listingId, details }).catch(() => {});
    if (!details.isRemoved && !details.extractedFromPage) requestBackgroundRetrieval(listingId, url);
  }

  async function toggleShortlist(listingId, card = null) {
    let added = null;
    if (shortlistedSet.has(listingId)) {
      shortlistedSet.delete(listingId);
      await removeFromShortlist(listingId);
    } else {
      shortlistedSet.add(listingId);
      added = await addToShortlist(listingId, card);
    }
    if (!added) return;
    if (card) requestBackgroundRetrieval(listingId, added.url);
    else completeFromListingPage(listingId, added.url);
  }

  async function removeFromShortlist(listingId) {
    const response = await chrome.runtime.sendMessage({ action: "commitListingChanges", removeIds: [listingId] });
    if (!response?.success) throw new Error("The listing could not be removed");
  }

  function updateGlowColorCSS(color) {
    let styleEl = document.getElementById("airbxb-glow-style");
    if (styleEl) {
      styleEl.remove();
    }

    styleEl = document.createElement("style");
    styleEl.id = "airbxb-glow-style";

    const hex = (color || "#FF8C00").replace("#", "");
    const r = parseInt(hex.substring(0, 2), 16) || 255;
    const g = parseInt(hex.substring(2, 4), 16) || 140;
    const b = parseInt(hex.substring(4, 6), 16) || 0;

    styleEl.textContent = `
      .airbxb-card-shortlisted {
        box-shadow:
          0 0 0 2px rgba(${r}, ${g}, ${b}, 0.8),
          0 0 8px 2px rgba(${r}, ${g}, ${b}, 0.6),
          0 0 16px 4px rgba(${r}, ${g}, ${b}, 0.4),
          0 0 24px 6px rgba(${r}, ${g}, ${b}, 0.2),
          0 0 32px 8px rgba(${r}, ${g}, ${b}, 0.1) !important;
        border-radius: 12px;
        transition: box-shadow 0.3s ease;
      }

      .airbxb-shortlist-btn.airbxb-active:not(.airbxb-map-btn) {
        background: rgba(${r}, ${g}, ${b}, 0.85) !important;
      }

      .airbxb-shortlist-btn.airbxb-active:hover:not(.airbxb-map-btn) {
        background: rgba(${r}, ${g}, ${b}, 0.95) !important;
      }

      .airbxb-map-btn.airbxb-shortlist-btn.airbxb-active {
        background: rgb(${r}, ${g}, ${b}) !important;
      }

      .airbxb-map-btn.airbxb-shortlist-btn.airbxb-active svg {
        stroke: rgb(255, 255, 255) !important;
      }

      .airbxb-listing-btn.shortlist-active,
      .airbxb-listing-btn.shortlist-active * {
        color: rgb(${r}, ${g}, ${b}) !important;
      }

      .airbxb-listing-btn.shortlist-active svg {
        stroke: rgb(${r}, ${g}, ${b}) !important;
      }

      .airbxb-new2me-badge.airbxb-new2me-new-listing {
        border: 1.5px solid rgba(${r}, ${g}, ${b}, 0.95) !important;
        box-shadow:
          0 0 0 1px rgba(${r}, ${g}, ${b}, 0.55),
          0 0 8px 2px rgba(${r}, ${g}, ${b}, 0.45),
          0 2px 8px rgba(0, 0, 0, 0.18) !important;
      }
    `;

    document.head.appendChild(styleEl);
  }

  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    setTimeout(() => {
      scanScheduled = false;
      scanAndEnhance();
    }, 120);
  }

  const HIRES_PARAMS = ["im_w", "im_h", "im_q"];
  const HIRES_TEST = /muscache\.com\/.*[?&]im_[whq]=/;
  let hiResObserver = null;
  let hiResQueued = false;
  const hiResPending = new Set();

  function hiResUrl(url) {
    if (!url || !HIRES_TEST.test(url)) return url;
    try {
      const parsed = new URL(url, location.href);
      if (!/(^|\.)muscache\.com$/.test(parsed.hostname)) return url;
      HIRES_PARAMS.forEach(key => parsed.searchParams.delete(key));
      const query = parsed.searchParams.toString();
      return `${parsed.origin}${parsed.pathname}${query ? `?${query}` : ""}${parsed.hash}`;
    } catch (e) {
      return url;
    }
  }

  function hiResSrcset(value) {
    if (!value || !HIRES_TEST.test(value)) return value;
    const seen = new Set();
    const parts = [];
    value.split(/,\s+(?=https?:|\/\/)/).forEach(item => {
      const trimmed = item.trim();
      if (!trimmed) return;
      const space = trimmed.search(/\s/);
      const url = space === -1 ? trimmed : trimmed.slice(0, space);
      const descriptor = space === -1 ? "" : trimmed.slice(space);
      const next = hiResUrl(url);
      const key = `${next}${descriptor}`;
      if (seen.has(key)) return;
      seen.add(key);
      parts.push(`${next}${descriptor}`);
    });
    return parts.join(", ");
  }

  function upgradeElement(el) {
    if (!el || el.nodeType !== 1) return;
    const tag = el.tagName;
    if (tag === "IMG" || tag === "SOURCE") {
      const src = el.getAttribute("src");
      if (src && HIRES_TEST.test(src)) {
        if (!el.dataset.wbOrigSrc) el.dataset.wbOrigSrc = src;
        el.setAttribute("src", hiResUrl(src));
      }
      const srcset = el.getAttribute("srcset");
      if (srcset && HIRES_TEST.test(srcset)) {
        if (!el.dataset.wbOrigSrcset) el.dataset.wbOrigSrcset = srcset;
        el.setAttribute("srcset", hiResSrcset(srcset));
      }
    }
    const style = el.getAttribute("style");
    if (style && style.includes("muscache") && HIRES_TEST.test(style)) {
      if (!el.dataset.wbOrigStyle) el.dataset.wbOrigStyle = style;
      el.setAttribute("style", style.replace(/url\((['"]?)([^'")]+)\1\)/g, (m, q, url) => `url(${q}${hiResUrl(url)}${q})`));
    }
  }

  function upgradeTree(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.nodeType === 1) upgradeElement(root);
    root.querySelectorAll('img[src*="im_"], img[srcset*="im_"], source[srcset*="im_"], [style*="muscache"]').forEach(upgradeElement);
  }

  function flushHiRes() {
    hiResQueued = false;
    if (!settings.enabled || !settings.hiResImages) {
      hiResPending.clear();
      return;
    }
    const nodes = Array.from(hiResPending);
    hiResPending.clear();
    nodes.forEach(node => {
      if (node.isConnected) upgradeTree(node);
    });
  }

  function queueHiRes(node) {
    hiResPending.add(node);
    if (hiResQueued) return;
    hiResQueued = true;
    requestAnimationFrame(flushHiRes);
  }

  function restoreLowRes() {
    document.querySelectorAll("[data-wb-orig-src], [data-wb-orig-srcset], [data-wb-orig-style]").forEach(el => {
      if (el.dataset.wbOrigSrcset) el.setAttribute("srcset", el.dataset.wbOrigSrcset);
      if (el.dataset.wbOrigSrc) el.setAttribute("src", el.dataset.wbOrigSrc);
      if (el.dataset.wbOrigStyle) el.setAttribute("style", el.dataset.wbOrigStyle);
      delete el.dataset.wbOrigSrc;
      delete el.dataset.wbOrigSrcset;
      delete el.dataset.wbOrigStyle;
    });
  }

  function updateHiResImages() {
    const active = settings.enabled && settings.hiResImages;
    if (!active) {
      if (hiResObserver) {
        hiResObserver.disconnect();
        hiResObserver = null;
        restoreLowRes();
      }
      return;
    }
    if (hiResObserver || !document.body) return;
    upgradeTree(document.body);
    hiResObserver = new MutationObserver(mutations => {
      mutations.forEach(mutation => {
        if (mutation.type === "attributes") {
          const value = mutation.target.getAttribute(mutation.attributeName);
          if (value && HIRES_TEST.test(value)) queueHiRes(mutation.target);
        } else {
          mutation.addedNodes.forEach(node => {
            if (node.nodeType === 1) queueHiRes(node);
          });
        }
      });
    });
    hiResObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "srcset", "style"] });
  }

  function scanAndEnhance() {
    const cards = document.querySelectorAll(CARD_SELECTOR);
    cards.forEach(card => {
      ensureButtons(card);
      if (cardIntersectionObserver && !card.__airbxbObserved) {
        card.__airbxbObserved = true;
        cardIntersectionObserver.observe(card);
      }
      applyActionToCard(card);
    });

    updateSimilarBlocks();
    updateSplitStays();
    updateHotelBlocks();
    updateHiResImages();
    initListingPageButtons();
  }

  function parseDeferredSectionTitles() {
    if (lastParsedUrl === location.href && deferredTitleMap.size > 0) return;
    lastParsedUrl = location.href;
    const scriptEl = document.getElementById("data-deferred-state-0");
    if (!scriptEl || !scriptEl.textContent) return;
    try {
      const json = JSON.parse(scriptEl.textContent);
      const walk = obj => {
        if (!obj || typeof obj !== "object") return;
        if (obj.sectionId && obj.sectionData && obj.sectionData.title) {
          const sid = String(obj.sectionId).toUpperCase();
          const title = String(obj.sectionData.title).trim().toLowerCase();
          if (sid.includes("PRICE")) {
            deferredTitleMap.set(title, "price");
          } else if (sid.includes("DATE") || sid.includes("TIME") || sid.includes("FLEX")) {
            deferredTitleMap.set(title, "time");
          }
        }
        for (const k of Object.keys(obj)) {
          walk(obj[k]);
        }
      };
      walk(json);
    } catch (e) {}
  }

  function resolveSimilarContainer(el) {
    if (!el) return null;
    const pageSlot = el.closest('[data-pageslot="true"]');
    if (pageSlot && !pageSlot.querySelector(".l14cupch")) {
      return pageSlot;
    }
    const fullBleed = el.closest(".f4kiyqs");
    if (fullBleed && !fullBleed.querySelector(".l14cupch")) {
      return fullBleed;
    }
    const carouselWrapper = el.closest(".c1jfrnnf");
    if (carouselWrapper) {
      return carouselWrapper;
    }
    const legacy = el.closest(".f1rykmw3");
    if (legacy) {
      return legacy;
    }
    if (el.matches(".s1papjnd, .c90er0x, [data-testid='content-scroller']")) {
      const parent = el.parentElement?.parentElement;
      if (parent && !parent.querySelector(".l14cupch")) {
        return parent;
      }
    }
    return null;
  }

  function classifySimilarContainer(container) {
    parseDeferredSectionTitles();

    const ctaLinks = container.querySelectorAll("a[href]");
    for (const a of ctaLinks) {
      const href = a.getAttribute("href") || "";
      if (
        href.includes("carousel_type=relaxed_price") ||
        href.includes("suggested_filters_applied=price_max") ||
        href.includes("price_relax")
      ) {
        return "price";
      }
      if (
        href.includes("carousel_type=flexible_dates") ||
        href.includes("carousel_type=relaxed_date") ||
        href.includes("date_relax") ||
        href.includes("flex_date")
      ) {
        return "time";
      }
    }

    const headings = container.querySelectorAll("h2, .t1r40nuc, .t1hd3tmt, #carousel-label");
    for (const h of headings) {
      const txt = (h.textContent || "").trim().toLowerCase();
      if (!txt) continue;
      if (deferredTitleMap.has(txt)) {
        return deferredTitleMap.get(txt);
      }
      if (PRICE_KEYWORDS_REGEX.test(txt)) {
        return "price";
      }
      if (TIME_KEYWORDS_REGEX.test(txt)) {
        return "time";
      }
    }

    const pagePeriod = extractBookingPeriodFromURL(window.location.href);
    if (pagePeriod && pagePeriod.checkin && pagePeriod.checkout) {
      const roomLinks = container.querySelectorAll("a[href*='/rooms/']");
      for (const link of roomLinks) {
        const cardPeriod = extractBookingPeriodFromURL(link.href);
        if (cardPeriod && cardPeriod.checkin && cardPeriod.checkout) {
          if (cardPeriod.checkin !== pagePeriod.checkin || cardPeriod.checkout !== pagePeriod.checkout) {
            return "time";
          }
          return "price";
        }
      }
    }

    const searchParams = new URLSearchParams(window.location.search);
    if (searchParams.has("price_max") || searchParams.has("price_min")) {
      return "price";
    }

    return "time";
  }

  function updateSimilarBlocks() {
    const candidates = document.querySelectorAll(SIMILAR_SELECTORS);
    const containers = new Set();

    candidates.forEach(el => {
      const container = resolveSimilarContainer(el);
      if (container) {
        const hasCards = container.querySelector(CARD_SELECTOR);
        const hasHeading = container.querySelector("h2, .t1r40nuc, .t1hd3tmt, #carousel-label");
        if (hasCards || hasHeading) {
          containers.add(container);
        }
      }
    });

    containers.forEach(container => {
      if (!settings.enabled) {
        container.classList.remove("airbxb-similar-hide");
        return;
      }
      const kind = classifySimilarContainer(container);
      const shouldHide =
        (kind === "price" && settings.hideSimilarPrice) ||
        (kind === "time" && settings.hideSimilarTime);

      if (shouldHide) {
        container.classList.add("airbxb-similar-hide");
      } else {
        container.classList.remove("airbxb-similar-hide");
      }
    });
  }

  function updateSplitStays() {
    const shouldHide = settings.enabled && settings.hideSplitStays;

    const splitStays = document.querySelectorAll(SPLIT_STAYS_SELECTOR);
    splitStays.forEach(splitStay => {
      splitStay.classList.toggle("airbxb-split-stays-hide", shouldHide);
    });

    const splitStayContainers = document.querySelectorAll('[data-section-id*="SPLIT_STAY"]');
    splitStayContainers.forEach(container => {
      container.classList.toggle("airbxb-split-stays-hide", shouldHide);
    });

    const ht87d5eElements = document.querySelectorAll(HT87D5E_SELECTOR);
    ht87d5eElements.forEach(element => {
      element.classList.toggle("airbxb-split-stays-hide", shouldHide);
    });
  }

  const HOTEL_BLOCK_SELECTOR = '.f5118dh, [data-section-id*="HOTEL"], [data-plugin-in-point-id*="HOTEL"]';

  function updateHotelBlocks() {
    const shouldHide = !!(settings.enabled && settings.hideHotelBlocks);
    document.querySelectorAll(".airbxb-hotel-hide").forEach(el => {
      if (!shouldHide) el.classList.remove("airbxb-hotel-hide");
    });
    if (!shouldHide) return;
    document.querySelectorAll(HOTEL_BLOCK_SELECTOR).forEach(block => {
      if (block.closest("main") === block || block === document.body) return;
      let target = block;
      for (let depth = 0; depth < 3; depth++) {
        const parent = target.parentElement;
        if (!parent || parent === document.body || parent.tagName === "MAIN" || parent.children.length !== 1) break;
        if (parent.querySelectorAll(CARD_SELECTOR).length !== target.querySelectorAll(CARD_SELECTOR).length) break;
        target = parent;
      }
      target.classList.add("airbxb-hotel-hide");
    });
  }

  function getCurrentListingId() {
    const urlMatch = window.location.pathname.match(/\/rooms\/(\d+)/);
    if (urlMatch) {
      currentListingId = "listing_" + urlMatch[1];
      return currentListingId;
    }
    return null;
  }

  const LISTING_ICONS = {
    shortlist: '<line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="16" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line>',
    hide: '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line>'
  };

  function findNativeShareButton(container) {
    const buttons = Array.from(container.querySelectorAll("button")).filter(b => !b.classList.contains("airbxb-listing-btn"));
    return (
      buttons.find(b => /share/i.test(b.getAttribute("aria-label") || "") || /share/i.test(b.textContent || "")) ||
      buttons[0] ||
      null
    );
  }

  function slotOf(el, container) {
    let node = el;
    while (node && node.parentElement !== container) node = node.parentElement;
    return node;
  }

  function initListingPageButtons() {
    const titleSection = document.querySelector(TITLE_SECTION_SELECTOR);
    if (!titleSection) return;
    if (titleSection.querySelector('[aria-busy="true"]')) return;
    if (titleSection.querySelector(".airbxb-listing-btn")) return;

    const listingId = getCurrentListingId();
    if (!listingId) return;

    const buttonContainer =
      titleSection.querySelector(".c1oqql2t") ||
      titleSection.querySelector(".so42a08") ||
      titleSection.querySelector(".s1fsx08p, ._4c6tf4");

    const nativeShare = buttonContainer ? findNativeShareButton(buttonContainer) : null;
    const shortlistBtn = createListingButton("shortlist", listingId, nativeShare);
    const hideBtn = createListingButton("hide", listingId, nativeShare);

    if (buttonContainer) {
      buttonContainer.style.display = "flex";
      buttonContainer.style.alignItems = "center";
      buttonContainer.style.flexDirection = "row";

      const shareSlot = nativeShare ? slotOf(nativeShare, buttonContainer) : null;
      if (shareSlot) {
        buttonContainer.insertBefore(shortlistBtn, shareSlot);
        buttonContainer.insertBefore(hideBtn, shareSlot);
        const tune = () => tuneListingButtonGaps(shortlistBtn, hideBtn, nativeShare, shareSlot);
        requestAnimationFrame(tune);
        setTimeout(tune, 600);
        if (!window.__airbxbGapResize) {
          window.__airbxbGapResize = true;
          window.addEventListener("resize", () => {
            const s = document.querySelector(".airbxb-listing-shortlist");
            const h = document.querySelector(".airbxb-listing-hide");
            const container = h && h.parentElement;
            const share = container ? findNativeShareButton(container) : null;
            if (s && h && share) tuneListingButtonGaps(s, h, share, slotOf(share, container));
          });
        }
      } else {
        buttonContainer.insertBefore(hideBtn, buttonContainer.firstChild);
        buttonContainer.insertBefore(shortlistBtn, buttonContainer.firstChild);
      }
    } else {
      const tuj3gk2 = titleSection.querySelector(".tuj3gk2");
      if (tuj3gk2) {
        const newContainer = document.createElement("div");
        newContainer.className = "so42a08 s1fsx08p";
        newContainer.style.display = "flex";
        newContainer.style.alignItems = "center";
        newContainer.style.flexDirection = "row";
        newContainer.appendChild(shortlistBtn);
        newContainer.appendChild(hideBtn);
        tuj3gk2.appendChild(newContainer);
      }
    }

    updateHeroSection(listingId);
  }

  function tuneListingButtonGaps(shortlistBtn, hideBtn, shareBtn, shareSlot) {
    if (!shareBtn || !shareSlot) return;
    const contentRect = btn => (btn.firstElementChild || btn).getBoundingClientRect();
    shortlistBtn.style.setProperty("margin-right", "0px", "important");
    hideBtn.style.setProperty("margin-right", "0px", "important");

    let nativeGap = null;
    let next = shareSlot.nextElementSibling;
    while (next && !next.querySelector("button") && !next.matches("button")) next = next.nextElementSibling;
    const saveBtn = next ? (next.matches("button") ? next : next.querySelector("button")) : null;
    if (saveBtn) {
      const gap = contentRect(saveBtn).left - contentRect(shareBtn).right;
      if (gap > 0 && gap < 80) nativeGap = gap;
    }
    if (nativeGap === null) {
      const cs = getComputedStyle(shareBtn);
      nativeGap = (parseFloat(cs.paddingLeft) || 8) + (parseFloat(cs.paddingRight) || 8);
    }

    const hideToShare = contentRect(shareBtn).left - contentRect(hideBtn).right;
    const shortlistToHide = contentRect(hideBtn).left - contentRect(shortlistBtn).right;
    const hideExtra = Math.max(0, nativeGap * 1.2 - hideToShare);
    const shortlistExtra = Math.max(0, nativeGap - shortlistToHide);
    hideBtn.style.setProperty("margin-right", `${hideExtra.toFixed(2)}px`, "important");
    shortlistBtn.style.setProperty("margin-right", `${shortlistExtra.toFixed(2)}px`, "important");
  }

  function buildListingButtonFromNative(nativeBtn, type, label) {
    const btn = nativeBtn.cloneNode(true);
    btn.querySelectorAll("[id], [data-testid]").forEach(el => {
      el.removeAttribute("id");
      el.removeAttribute("data-testid");
    });
    ["id", "data-testid", "aria-describedby", "aria-expanded", "aria-haspopup", "aria-pressed"].forEach(a => btn.removeAttribute(a));
    btn.setAttribute("aria-label", label);
    btn.type = "button";

    const nativeSvg = nativeBtn.querySelector("svg");
    const cloneSvg = btn.querySelector("svg");
    if (nativeSvg && cloneSvg) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      for (const attr of Array.from(cloneSvg.attributes)) {
        if (!["viewBox", "d", "fill", "stroke", "stroke-width"].includes(attr.name)) svg.setAttribute(attr.name, attr.value);
      }
      const vb = nativeSvg.viewBox && nativeSvg.viewBox.baseVal && nativeSvg.viewBox.baseVal.width ? nativeSvg.viewBox.baseVal.width : 32;
      const nativeStroke = parseFloat(getComputedStyle(nativeSvg).strokeWidth) || 2;
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      svg.innerHTML = LISTING_ICONS[type];
      svg.style.fill = "none";
      svg.style.stroke = "currentColor";
      svg.style.strokeWidth = String(Math.max(1.25, (nativeStroke * 24) / vb).toFixed(2));
      cloneSvg.replaceWith(svg);
    }

    const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT);
    let replaced = false;
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement && node.parentElement.closest("svg")) continue;
      if (node.textContent.trim()) {
        if (!replaced) {
          node.textContent = label;
          node.parentElement.classList.add("airbxb-listing-btn-label");
          replaced = true;
        } else {
          node.textContent = "";
        }
      }
    }
    if (!replaced) {
      const span = document.createElement("span");
      span.className = "airbxb-listing-btn-label";
      span.textContent = label;
      (btn.firstElementChild || btn).appendChild(span);
    }
    return btn;
  }

  function buildStandaloneListingButton(type, label) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.classList.add("airbxb-standalone");
    btn.innerHTML = `
      <div class="airbxb-listing-btn-inner">
        <span class="airbxb-listing-btn-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LISTING_ICONS[type]}</svg>
        </span>
        <span class="airbxb-listing-btn-label">${label}</span>
      </div>
    `;
    return btn;
  }

  function createListingButton(type, listingId, nativeBtn) {
    const isShortlist = type === "shortlist";
    const label = isShortlist ? "Shortlist" : "Hide";
    const btn = nativeBtn ? buildListingButtonFromNative(nativeBtn, type, label) : buildStandaloneListingButton(type, label);
    btn.classList.add("airbxb-listing-btn", `airbxb-listing-${type}`);
    btn.title = isShortlist ? "Add to or remove from your shortlist" : "Hide this listing from search results";

    if (isShortlist) {
      btn.classList.toggle("shortlist-active", shortlistedSet.has(listingId));
      btn.addEventListener("click", e => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.toggle("shortlist-active", !shortlistedSet.has(listingId));
        toggleShortlist(listingId);
      });
    } else {      btn.classList.toggle("hide-active", blockedSet.has(listingId));
      btn.addEventListener("click", async e => {
        e.preventDefault();
        e.stopPropagation();
        const heroSection = document.querySelector(HERO_SECTION_SELECTOR);
        const hide = !blockedSet.has(listingId);
        btn.classList.toggle("hide-active", hide);
        if (heroSection) heroSection.classList.toggle("airbxb-hero-greyed", hide);
        await saveBlocked(listingId, hide, null, "listing");
      });
    }

    return btn;
  }

  function updateListingPageButtons() {
    const listingId = getCurrentListingId();
    if (!listingId) return;

    const shortlistBtn = document.querySelector(".airbxb-listing-shortlist");
    const hideBtn = document.querySelector(".airbxb-listing-hide");

    if (shortlistBtn) {
      shortlistBtn.classList.toggle("shortlist-active", shortlistedSet.has(listingId));
    }

    if (hideBtn) {
      hideBtn.classList.toggle("hide-active", blockedSet.has(listingId));
    }

    updateHeroSection(listingId);
  }

  function updateHeroSection(listingId) {
    const heroSection = document.querySelector(HERO_SECTION_SELECTOR);
    if (!heroSection || !listingId) return;
    heroSection.classList.toggle("airbxb-hero-greyed", blockedSet.has(listingId));
  }

  function isMapCard(card) {
    const saveBtn = card.querySelector(SAVE_BTN_SELECTOR);
    if (!saveBtn) return false;
    const container = saveBtn.closest(".ts9x1g6") || saveBtn.closest(".t1r2duip");
    if (!container) return false;
    const closeBtn = card.querySelector('[data-testid="listing-card-close-button"]');
    return !!closeBtn;
  }

  function isCompactCard(card) {
    const saveBtn = card.querySelector(SAVE_BTN_SELECTOR);
    if (!saveBtn) return false;
    const container = saveBtn.closest(".t1r2duip");
    if (!container) return false;
    const closeBtn = card.querySelector('[data-testid="listing-card-close-button"]');
    return !closeBtn;
  }

  function matchAirbnbButtonSize(ourButton, airbnbButton) {
    if (!airbnbButton) return;
    const computedStyle = window.getComputedStyle(airbnbButton);
    ourButton.style.width = computedStyle.width;
    ourButton.style.height = computedStyle.height;

    const airbnbSvg = airbnbButton.querySelector("svg");
    const ourSvg = ourButton.querySelector("svg");

    if (airbnbSvg && ourSvg) {
      const svgStyle = window.getComputedStyle(airbnbSvg);
      ourSvg.style.width = svgStyle.width;
      ourSvg.style.height = svgStyle.height;
    }
  }

  function ensureButtons(card) {
    if (!card || card.nodeType !== 1) return;
    if (card.querySelector(".airbxb-dislike-btn")) return;

    const saveBtn = card.querySelector(SAVE_BTN_SELECTOR);
    const isMap = isMapCard(card);
    const isCompact = isCompactCard(card);

    if (saveBtn) {
      if (isMap) {
        injectButtons(card, "map", saveBtn);
      } else if (isCompact) {
        injectButtons(card, "compact", saveBtn);
      } else {
        injectButtons(card, "under-save", saveBtn);
      }
      return;
    }

    injectButtons(card, "fallback");

    if (!card.__airbxbSaveWatch) {
      const obs = new MutationObserver(() => {
        const sb = card.querySelector(SAVE_BTN_SELECTOR);
        const dislikeBtn = card.querySelector(".airbxb-dislike-btn");
        const shortlistBtn = card.querySelector(".airbxb-shortlist-btn");
        if (sb && dislikeBtn && shortlistBtn) {
          try {
            const isMapAfter = isMapCard(card);
            const isCompactAfter = isCompactCard(card);

            if (isMapAfter) {
              const container = sb.parentNode;
              container.insertBefore(shortlistBtn, sb);
              container.insertBefore(dislikeBtn, sb);

              shortlistBtn.classList.add("airbxb-map-btn");
              dislikeBtn.classList.add("airbxb-map-btn");

              matchAirbnbButtonSize(shortlistBtn, sb);
              matchAirbnbButtonSize(dislikeBtn, sb);
            } else if (isCompactAfter) {
              shortlistBtn.classList.add("airbxb-compact-btn");
              dislikeBtn.classList.add("airbxb-compact-btn");
            } else {
              const wrapper = document.createElement("div");
              wrapper.className = "airbxb-btn-wrapper";

              sb.parentNode.insertBefore(wrapper, sb);
              wrapper.appendChild(sb);
              wrapper.appendChild(shortlistBtn);
              wrapper.appendChild(dislikeBtn);

              shortlistBtn.classList.remove("airbxb-map-btn", "airbxb-compact-btn");
              dislikeBtn.classList.remove("airbxb-map-btn", "airbxb-compact-btn");
            }

            const slot = card.querySelector(".airbxb-slot");
            if (slot) slot.remove();
            dislikeBtn.classList.remove("airbxb-fallback");
            shortlistBtn.classList.remove("airbxb-fallback");
          } catch (e) {}
          obs.disconnect();
          card.__airbxbSaveWatch = null;
        }
      });
      obs.observe(card, { childList: true, subtree: true });
      card.__airbxbSaveWatch = obs;

      setTimeout(() => {
        if (card.__airbxbSaveWatch) {
          card.__airbxbSaveWatch.disconnect();
          card.__airbxbSaveWatch = null;
        }
      }, 20000);
    }
  }

  const cardButtonSvg = (type, isMap) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="${isMap ? "currentColor" : "white"}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LISTING_ICONS[type]}</svg>`;
  function injectButtons(card, mode, saveBtn) {
    if (card.querySelector(".airbxb-dislike-btn")) return;

    const isMap = mode === "map";
    const isCompact = mode === "compact";

    const shortlistBtn = document.createElement("button");
    shortlistBtn.className = isMap
      ? "airbxb-shortlist-btn airbxb-map-btn"
      : isCompact
      ? "airbxb-shortlist-btn airbxb-compact-btn"
      : "airbxb-shortlist-btn";
    shortlistBtn.type = "button";
    shortlistBtn.title = "Add to shortlist";
    shortlistBtn.setAttribute("aria-label", "Add to shortlist");
    shortlistBtn.innerHTML = cardButtonSvg("shortlist", isMap);

    shortlistBtn.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      const id = getListingId(card);
      if (id) toggleShortlist(id, card);
    });

    const dislikeBtn = document.createElement("button");
    dislikeBtn.className = isMap
      ? "airbxb-dislike-btn airbxb-map-btn"
      : isCompact
      ? "airbxb-dislike-btn airbxb-compact-btn"
      : "airbxb-dislike-btn";
    dislikeBtn.type = "button";
    dislikeBtn.title = "Hide this listing";
    dislikeBtn.setAttribute("aria-label", "Hide this listing");
    dislikeBtn.innerHTML = cardButtonSvg("hide", isMap);

    dislikeBtn.addEventListener("click", async e => {
      e.preventDefault();
      e.stopPropagation();
      const id = getListingId(card);
      if (!id) return;
      await saveBlocked(id, !blockedSet.has(id), card, "search");
    });

    if (isMap && saveBtn) {
      const container = saveBtn.parentNode;
      container.insertBefore(shortlistBtn, saveBtn);
      container.insertBefore(dislikeBtn, saveBtn);

      matchAirbnbButtonSize(shortlistBtn, saveBtn);
      matchAirbnbButtonSize(dislikeBtn, saveBtn);
    } else if (isCompact && saveBtn) {
      const container = saveBtn.parentNode;
      if (!container.style.position || container.style.position === "static") {
        container.style.position = "relative";
      }
      container.appendChild(shortlistBtn);
      container.appendChild(dislikeBtn);
    } else if (mode === "under-save" && saveBtn) {
      const wrapper = document.createElement("div");
      wrapper.className = "airbxb-btn-wrapper";

      saveBtn.parentNode.insertBefore(wrapper, saveBtn);
      wrapper.appendChild(saveBtn);
      wrapper.appendChild(shortlistBtn);
      wrapper.appendChild(dislikeBtn);
    } else {
      const slot = ensureFallbackSlot(card);
      slot.appendChild(shortlistBtn);
      slot.appendChild(dislikeBtn);
      shortlistBtn.classList.add("airbxb-fallback");
      dislikeBtn.classList.add("airbxb-fallback");
    }

    const id = getListingId(card);
    if (id) {
      if (blockedSet.has(id)) dislikeBtn.classList.add("airbxb-active");
      if (shortlistedSet.has(id)) shortlistBtn.classList.add("airbxb-active");
    }
  }

  function ensureFallbackSlot(card) {
    const cs = getComputedStyle(card);
    if (cs.position === "static") card.classList.add("airbxb-card-rel");
    let slot = card.querySelector(".airbxb-slot");
    if (!slot) {
      slot = document.createElement("div");
      slot.className = "airbxb-slot";
      card.appendChild(slot);
    }
    return slot;
  }

  function getListingId(card) {
    const a1 = card.querySelector("a[target^='listing_']");
    if (a1) return a1.getAttribute("target");
    const a2 = card.querySelector("a[href*='/rooms/']");
    if (a2) {
      const m = a2.getAttribute("href").match(/\/rooms\/(\d+)/);
      if (m) return "listing_" + m[1];
    }
    return null;
  }

  function findImageContainerInCard(card) {
    const mediaContainer = card.querySelector(".mz543g6");
    if (mediaContainer) return mediaContainer;
    const img = card.querySelector("img");
    if (img) {
      const container =
        img.closest('[data-testid="card-container"] > div > div:first-child') ||
        img.closest("picture")?.parentElement?.parentElement ||
        img.parentElement;
      if (container && card.contains(container)) return container;
    }
    return card;
  }

  function updateNew2MeBadge(card, id, ratingInfo, shouldShowBadge) {
    let badge = card.querySelector(".airbxb-new2me-badge");
    if (!shouldShowBadge) {
      if (badge) badge.remove();
      return;
    }

    const imageContainer = findImageContainerInCard(card);
    if (imageContainer) {
      const cs = window.getComputedStyle(imageContainer);
      if (cs.position === "static") {
        imageContainer.style.position = "relative";
      }
    }

    if (!badge) {
      badge = document.createElement("div");
      badge.className = "airbxb-new2me-badge";
      (imageContainer || card).appendChild(badge);
    } else if (imageContainer && badge.parentElement !== imageContainer) {
      imageContainer.appendChild(badge);
    }

    const isNewListing = !ratingInfo.hasReviews;
    badge.textContent = isNewListing ? "New Listing" : "New";
    badge.classList.toggle("airbxb-new2me-new-listing", isNewListing);
  }

  function applyActionToCard(card) {
    const id = getListingId(card);
    const isBlocked = !!(id && blockedSet.has(id));
    const isShortlisted = !!(id && shortlistedSet.has(id));

    const dislikeBtn = card.querySelector(".airbxb-dislike-btn");
    const shortlistBtn = card.querySelector(".airbxb-shortlist-btn");

    if (dislikeBtn) dislikeBtn.classList.toggle("airbxb-active", isBlocked);
    if (shortlistBtn) shortlistBtn.classList.toggle("airbxb-active", isShortlisted);

    card.classList.remove("airbxb-card-grey", "airbxb-card-grey-map", "airbxb-card-hide", "airbxb-card-shortlisted");

    const gridItem = card.closest(".c965t3n") || card.closest('[data-testid="card-container"]')?.parentElement;
    if (gridItem && gridItem !== document.body) {
      gridItem.classList.remove("airbxb-card-grey", "airbxb-card-grey-map", "airbxb-card-hide");
    }

    if (isShortlisted) {
      card.classList.add("airbxb-card-shortlisted");
      backfillPosition(id, () => findPositionForListingInScripts(id));
      const price = extractPriceFromCard(card);
      if (price) {
        const cardUrl = getListingUrlFromCard(card);
        const period = extractBookingPeriodFromURL(cardUrl) || extractBookingPeriodFromURL(window.location.href);
        recordPriceForShortlisted(id, price, period);
      }
    }

    const ratingInfo = extractRatingFromCard(card);

    if (!settings.enabled) {
      updateNew2MeBadge(card, id, ratingInfo, false);
      return;
    }

    const elapsedSec = id ? seenTimes[id] || 0 : 0;
    const limitSec = Number(settings.new2MeThresholdSec) || 180;
    const isUnderNew2MeLimit = elapsedSec < limitSec;

    if (settings.new2MeEnabled && id) {
      updateNew2MeBadge(card, id, ratingInfo, isUnderNew2MeLimit);
    } else {
      updateNew2MeBadge(card, id, ratingInfo, false);
    }

    const isMap = isMapCard(card);
    const targetEl = !isMap && gridItem && gridItem.classList.contains("c965t3n") ? gridItem : card;

    if (settings.filterLowRating && !isShortlisted) {
      const minRating = parseFloat(settings.minRating);
      if (!isNaN(minRating) && ratingInfo.rating !== null && ratingInfo.rating < minRating) {
        targetEl.classList.add("airbxb-card-hide");
        return;
      }
    }

    if (settings.new2MeEnabled && settings.new2MeMode === "hide" && !isUnderNew2MeLimit && !isShortlisted && !isMap) {
      targetEl.classList.add("airbxb-card-hide");
      return;
    }

    if (!isBlocked) return;

    if (isMap) {
      card.classList.add("airbxb-card-grey-map");
    } else {
      const mode = settings.mode;
      if (mode === "grey" || mode === "greyout") {
        targetEl.classList.add("airbxb-card-grey");
      } else {
        targetEl.classList.add("airbxb-card-hide");
      }
    }
  }

  function updateAllCards() {
    document.querySelectorAll(CARD_SELECTOR).forEach(applyActionToCard);
    postPinState(false);
  }

  let welcomeOverlay = null;
  let welcomeScheduled = false;
  let welcomeKeyHandler = null;
  let welcomeChecked = false;

  function isAirbnbHost(host) {
    return /(?:^|\.)airbnb\.[a-z]{2,}(?:\.[a-z]{2,})?$/i.test(String(host || ""));
  }

  function captureVisitInternalState() {
    let fromAirbnbRef = false;
    try {
      if (document.referrer) {
        fromAirbnbRef = isAirbnbHost(new URL(document.referrer).hostname);
      }
    } catch (e) {}
    let isNonNewNav = false;
    try {
      const entries = performance.getEntriesByType && performance.getEntriesByType("navigation");
      const navType = entries && entries[0] && entries[0].type;
      if (navType === "back_forward" || navType === "reload") isNonNewNav = true;
    } catch (e) {}
    let hasOpener = false;
    try {
      hasOpener = !!window.opener;
    } catch (e) {
      hasOpener = true;
    }
    return fromAirbnbRef || isNonNewNav || hasOpener;
  }

  function buildWelcomeTour() {
    const tutorial = self.WhereTutorial;
    const backdrop = document.createElement("div");
    backdrop.className = "wbb-tour-backdrop";
    backdrop.innerHTML = `
      <div class="wbb-tour-modal" role="dialog" aria-modal="true" aria-labelledby="wbbTourHeading">
        <div class="wbb-tour-head">
          <div class="wbb-tour-brand">
            <img src="${chrome.runtime.getURL('icons/vector_icon.svg')}" width="26" height="26" alt="WhereB&amp;B">
            <span class="wbb-tour-step-label" data-tour-step>Step 1 of 2</span>
          </div>
          <button type="button" class="wbb-tour-close" data-tour-close aria-label="Close tutorial" title="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
          </button>
        </div>
        <div class="wbb-tour-viewport">
          <div class="wbb-tour-track" data-tour-track>
            <section class="wbb-tour-slide" aria-label="Shortlist and hide properties">
              ${tutorial.page1Html("wbbTourHeading")}
            </section>
            <section class="wbb-tour-slide" aria-label="Pin extension and open your shortlist">
              <h2 class="wbb-tour-title">Pin the menu and open your shortlist</h2>
              <p class="wbb-tour-sub">Keep WhereB&amp;B in Chrome's toolbar so your filters, tools, and shortlist table are always one click away.</p>
              <div class="wbb-tour-stage">${tutorial.page2Art()}</div>
              <ul class="wbb-tour-points">
                <li class="wbb-tour-point">
                  <span class="wbb-tour-badge is-num" aria-hidden="true">1</span>
                  <span>Click Chrome's <b>Extensions</b> (puzzle) icon in the top-right corner, then click the <b>pin</b> icon next to <b>WhereB&amp;B</b>.</span>
                </li>
                <li class="wbb-tour-point">
                  <span class="wbb-tour-badge is-num" aria-hidden="true">2</span>
                  <span>Click the pinned <b>WhereB&amp;B</b> icon anytime to open the main menu for filters, or switch to <b>New2Me</b> and <b>Settings</b>.</span>
                </li>
                <li class="wbb-tour-point">
                  <span class="wbb-tour-badge is-num" aria-hidden="true">3</span>
                  <span>From the <b>WhereB&amp;B</b> main menu, click <b>Shortlisted Properties</b> to open your comparison table, trips, and map.</span>
                </li>
              </ul>
            </section>
          </div>
        </div>
        <div class="wbb-tour-foot">
          <div class="wbb-tour-foot-left">
            <div class="wbb-tour-dots" role="tablist" aria-label="Tutorial pages">
              <button type="button" class="wbb-tour-dot is-active" data-tour-dot="0" role="tab" aria-selected="true" aria-label="Page 1: Shortlist and hide properties"></button>
              <button type="button" class="wbb-tour-dot" data-tour-dot="1" role="tab" aria-selected="false" aria-label="Page 2: Pin extension and open shortlist"></button>
            </div>
            <button type="button" class="wbb-tour-skip" data-tour-dismiss>Don't show again</button>
          </div>
          <div class="wbb-tour-actions">
            <button type="button" class="wbb-tour-btn" data-tour-prev hidden>Back</button>
            <button type="button" class="wbb-tour-btn is-primary" data-tour-next>Next</button>
          </div>
        </div>
      </div>
    `;

    let page = 0;
    const total = 2;
    const track = backdrop.querySelector("[data-tour-track]");
    const stepLabel = backdrop.querySelector("[data-tour-step]");
    const prevBtn = backdrop.querySelector("[data-tour-prev]");
    const nextBtn = backdrop.querySelector("[data-tour-next]");
    const dots = Array.from(backdrop.querySelectorAll("[data-tour-dot]"));
    const slides = Array.from(backdrop.querySelectorAll(".wbb-tour-slide"));

    const goTo = index => {
      page = Math.max(0, Math.min(total - 1, index));
      track.style.transform = `translateX(-${page * 50}%)`;
      stepLabel.textContent = `Step ${page + 1} of ${total}`;
      prevBtn.hidden = page === 0;
      nextBtn.textContent = page === total - 1 ? "Get started" : "Next";
      dots.forEach((dot, i) => {
        dot.classList.toggle("is-active", i === page);
        dot.setAttribute("aria-selected", String(i === page));
      });
      slides.forEach((slide, i) => slide.setAttribute("aria-hidden", String(i !== page)));
    };

    goTo(0);

    backdrop.querySelector("[data-tour-close]").addEventListener("click", () => closeWelcomeTour(false));
    backdrop.querySelector("[data-tour-dismiss]").addEventListener("click", () => closeWelcomeTour(true));
    prevBtn.addEventListener("click", () => goTo(page - 1));
    nextBtn.addEventListener("click", () => {
      if (page < total - 1) goTo(page + 1);
      else closeWelcomeTour(false);
    });
    dots.forEach(dot => dot.addEventListener("click", () => goTo(Number(dot.dataset.tourDot))));

    let downOnBackdrop = false;
    backdrop.addEventListener("mousedown", e => {
      downOnBackdrop = e.target === backdrop;
    });
    backdrop.addEventListener("click", e => {
      if (e.target === backdrop && downOnBackdrop) closeWelcomeTour(false);
    });

    welcomeKeyHandler = e => {
      if (!welcomeOverlay) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeWelcomeTour(false);
      } else if (e.key === "ArrowRight" && page < total - 1) {
        e.preventDefault();
        goTo(page + 1);
      } else if (e.key === "ArrowLeft" && page > 0) {
        e.preventDefault();
        goTo(page - 1);
      }
    };
    document.addEventListener("keydown", welcomeKeyHandler, true);

    return backdrop;
  }

  function closeWelcomeTour(dismissForever) {
    if (dismissForever) {
      chrome.runtime.sendMessage({ action: "dismissWelcomeTour" }).catch(() => {
        setStore({
          [STORAGE_KEYS.SHOW_WELCOME]: false,
          [STORAGE_KEYS.WELCOME_SEEN]: true,
          [STORAGE_KEYS.WELCOME_DISMISSED]: true
        }).catch(() => {});
      });
    }
    if (!welcomeOverlay) return;
    const node = welcomeOverlay;
    welcomeOverlay = null;
    if (welcomeKeyHandler) {
      document.removeEventListener("keydown", welcomeKeyHandler, true);
      welcomeKeyHandler = null;
    }
    node.classList.remove("is-open");
    setTimeout(() => node.remove(), 220);
  }

  async function openWelcomeTour(internalNav) {
    if (welcomeChecked || welcomeOverlay || window !== window.top || document.visibilityState !== "visible" || !document.body) return;
    welcomeChecked = true;
    let res = null;
    try {
      res = await chrome.runtime.sendMessage({ action: "checkWelcomeVisit", internalNav: !!internalNav });
    } catch (e) {
      return;
    }
    if (!res || !res.show) return;
    if (welcomeOverlay || document.querySelector(".wbb-tour-backdrop") || !self.WhereTutorial) return;
    welcomeOverlay = buildWelcomeTour();
    document.body.appendChild(welcomeOverlay);
    requestAnimationFrame(() => {
      if (welcomeOverlay) welcomeOverlay.classList.add("is-open");
    });
  }

  function scheduleWelcomeTour(internalNav) {
    if (welcomeChecked || welcomeScheduled || welcomeOverlay || window !== window.top) return;
    welcomeScheduled = true;
    const trigger = () => {
      setTimeout(() => {
        welcomeScheduled = false;
        openWelcomeTour(internalNav);
      }, 650);
    };
    if (document.visibilityState === "visible") {
      trigger();
    } else {
      const onVis = () => {
        if (document.visibilityState !== "visible") return;
        document.removeEventListener("visibilitychange", onVis);
        trigger();
      };
      document.addEventListener("visibilitychange", onVis);
    }
  }

    function showTrackerToast(title, body) {
      if (document.visibilityState !== "visible") return;
      const existing = document.getElementById("wbb-tracker-toast");
      if (existing) existing.remove();
      const box = document.createElement("div");
      box.id = "wbb-tracker-toast";
      box.style.cssText =
        "position:fixed;right:20px;bottom:20px;z-index:2147483646;max-width:340px;background:#18181b;color:#ffffff;padding:13px 16px;border-radius:14px;box-shadow:0 16px 40px rgba(0,0,0,0.28);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;cursor:pointer;display:flex;align-items:flex-start;gap:12px;border:1px solid rgba(255,255,255,0.12);";
      const textWrap = document.createElement("div");
      textWrap.style.cssText = "flex:1;min-width:0;";
      const h = document.createElement("div");
      h.style.cssText = "font-size:13.5px;font-weight:700;line-height:1.35;margin-bottom:3px;";
      h.textContent = title || "New Airbnb matches found";
      const p = document.createElement("div");
      p.style.cssText = "font-size:12px;color:#d4d4d8;line-height:1.4;";
      p.textContent = body ? `${body}. Click to open tracker.` : "Click to open the Background Tracker.";
      textWrap.appendChild(h);
      textWrap.appendChild(p);
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.textContent = "×";
      closeBtn.style.cssText =
        "background:transparent;border:none;color:#a1a1aa;font-size:18px;line-height:1;padding:0 2px;cursor:pointer;";
      closeBtn.addEventListener("click", e => {
        e.stopPropagation();
        box.remove();
      });
      box.addEventListener("click", () => {
        chrome.runtime.sendMessage({ action: "wbbTrackerOpenPage" }).catch(() => {});
        box.remove();
      });
      box.appendChild(textWrap);
      box.appendChild(closeBtn);
      document.body.appendChild(box);
      setTimeout(() => {
        if (box.isConnected) box.remove();
      }, 10000);
    }

    const extractionReceipts = new Map();
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.action === "setCustomImage") {
        handleSetCustomImage(message.imageUrl);
        sendResponse({ success: true });
        return true;
      }
      if (message.action === "wbbExtractorReady") {
        sendResponse({ ready: true });
        return false;
      }
      if (message.action === "wbbTrackerFoundToast") {
        showTrackerToast(message.title, message.body);
        sendResponse({ ok: true });
        return false;
      }
      if (["extractForHiddenTab", "rebuildShortlistEntry"].includes(message.action)) {
        const run = async () => {
          const token = message.token;
          const text = (document.body?.innerText || "").slice(0, 3500);
          if (/captcha|verify (?:that )?you are human|access denied|unusual traffic/i.test(text) && !hasListingContent()) return { token, blocked: true, reason: "Airbnb requires a manual check. Open the property before refreshing again." };
          if (/too many requests|error code:?\s*429/i.test(text) && !hasListingContent()) return { token, retryAt: Date.now() + 900000, reason: "Airbnb requested a pause" };
          if (detectRemoved()) return { token, details: removedListingDetails() };
          if (getCurrentListingId() !== message.listingId) return { token, reason: "The page did not resolve to the requested property" };
          let details = await waitForPageDetails(message.timeout || 18000);
          if (getCurrentListingId() !== message.listingId) return { token, reason: "The property changed before extraction finished" };
          if (details.transportFailure) return { token, details, ...details.transportFailure };
          if (message.action === "rebuildShortlistEntry" && !details.isRemoved) {
            const rebuilt = buildListingRecord(message.listingId, details, null);
            details = { ...details, ...rebuilt, price: details.price, bookingPeriod: details.bookingPeriod };
          }
          return { token, details };
        };
        if (!extractionReceipts.has(message.token)) {
          if (extractionReceipts.size >= 4) extractionReceipts.delete(extractionReceipts.keys().next().value);
          extractionReceipts.set(message.token, run());
        }
        extractionReceipts.get(message.token).then(sendResponse).catch(error => sendResponse({ token: message.token, reason: error.message }));
        return true;
      }
      return false;
    });

  init();
})();
