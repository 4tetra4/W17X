(function (root) {
  if (root.WhereTrackerModel) return;

  const STORAGE_KEYS = {
    TRACKERS: "wbbTrackers",
    ITEMS: "wbbTrackerItems",
    LOGS: "wbbTrackerLogs",
    META: "wbbTrackerMeta",
    PROGRESS: "wbbTrackerProgress"
  };

  const AREA_COLORS = [
    "#ef4444",
    "#2563eb",
    "#10b981",
    "#f59e0b",
    "#8b5cf6",
    "#ec4899",
    "#06b6d4",
    "#65a30d"
  ];

  const ROOM_TYPES = [
    { id: "Entire home/apt", label: "Entire home" },
    { id: "Private room", label: "Private room" },
    { id: "Shared room", label: "Shared room" },
    { id: "Hotel room", label: "Hotel room" }
  ];

  const PROPERTY_TYPES = [
    {
      id: "house",
      code: "1",
      label: "House",
      re: /\b(house|home|villa|cabin|cottage|bungalow|chalet|townhouse|tiny home|vacation home|holiday home|casa|maison|haus|moradia)\b/i
    },
    {
      id: "apartment",
      code: "3",
      label: "Apartment",
      re: /\b(apartment|apt|condo|condominium|loft|flat|rental unit|serviced apartment|studio|appartement|wohnung|piso|apartamento)\b/i
    },
    {
      id: "guesthouse",
      code: "2",
      label: "Guesthouse",
      re: /\b(guesthouse|guest house|guest suite|casita|annex|bed and breakfast|b&b)\b/i
    },
    {
      id: "hotel",
      code: "4",
      label: "Hotel",
      re: /\b(hotel|boutique hotel|aparthotel|hostel|resort)\b/i
    }
  ];

  const CURRENCY_OPTIONS = [
    { code: "", label: "Currency of the site", symbol: "" },
    { code: "EUR", label: "EUR (€)", symbol: "€" },
    { code: "USD", label: "USD ($)", symbol: "$" },
    { code: "GBP", label: "GBP (£)", symbol: "£" },
    { code: "CAD", label: "CAD (CA$)", symbol: "CA$" },
    { code: "AUD", label: "AUD (A$)", symbol: "A$" },
    { code: "CHF", label: "CHF", symbol: "CHF" },
    { code: "PLN", label: "PLN (zł)", symbol: "zł" },
    { code: "CZK", label: "CZK (Kč)", symbol: "Kč" },
    { code: "HUF", label: "HUF (Ft)", symbol: "Ft" },
    { code: "SEK", label: "SEK (kr)", symbol: "kr" },
    { code: "NOK", label: "NOK (kr)", symbol: "kr" },
    { code: "DKK", label: "DKK (kr)", symbol: "kr" },
    { code: "JPY", label: "JPY (¥)", symbol: "¥" },
    { code: "BRL", label: "BRL (R$)", symbol: "R$" },
    { code: "MXN", label: "MXN (MX$)", symbol: "MX$" }
  ];

  const MANAGED_PARAMS = new Set([
    "tab_id",
    "refinement_paths[]",
    "checkin",
    "check_in",
    "checkout",
    "check_out",
    "adults",
    "children",
    "infants",
    "pets",
    "room_types[]",
    "l2_property_type_ids[]",
    "property_type_id[]",
    "price_min",
    "price_max",
    "price_filter_input_type",
    "price_filter_num_nights",
    "currency",
    "display_currency",
    "ne_lat",
    "ne_lng",
    "sw_lat",
    "sw_lng",
    "search_by_map",
    "zoom",
    "zoom_level",
    "cursor",
    "items_offset",
    "section_offset",
    "pagination_search",
    "federated_search_session_id",
    "search_Id",
    "s_tag",
    "source"
  ]);

  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

  function uid(prefix) {
    const rand = Math.random().toString(36).slice(2, 8);
    return `${prefix || "trk"}_${Date.now().toString(36)}_${rand}`;
  }

  function isAirbnbHost(hostname) {
    return /(?:^|\.)airbnb\.[a-z]{2,}(?:\.[a-z]{2,})?$/i.test(String(hostname || ""));
  }

  function validDate(str) {
    return typeof str === "string" && DATE_RE.test(str);
  }

  function nightsBetween(checkin, checkout) {
    if (!validDate(checkin) || !validDate(checkout)) return 0;
    const a = Date.parse(`${checkin}T00:00:00Z`);
    const b = Date.parse(`${checkout}T00:00:00Z`);
    if (!isFinite(a) || !isFinite(b) || b <= a) return 0;
    return Math.round((b - a) / 86400000);
  }

  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  function normalizeBounds(raw) {
    if (!raw || typeof raw !== "object") return null;
    const lat1 = Number(raw.swLat);
    const lat2 = Number(raw.neLat);
    const lng1 = Number(raw.swLng);
    const lng2 = Number(raw.neLng);
    if (![lat1, lat2, lng1, lng2].every(isFinite)) return null;
    const swLat = clamp(Math.min(lat1, lat2), -85, 85);
    const neLat = clamp(Math.max(lat1, lat2), -85, 85);
    const swLng = clamp(Math.min(lng1, lng2), -180, 180);
    const neLng = clamp(Math.max(lng1, lng2), -180, 180);
    if (neLat - swLat < 0.0002 || neLng - swLng < 0.0002) return null;
    return { neLat, neLng, swLat, swLng };
  }

  function boundsToRing(b) {
    if (!b) return [];
    return [
      [b.swLng, b.swLat],
      [b.neLng, b.swLat],
      [b.neLng, b.neLat],
      [b.swLng, b.neLat],
      [b.swLng, b.swLat]
    ];
  }

  function boundsOfPoints(points) {
    if (!Array.isArray(points) || points.length < 2) return null;
    let swLat = Infinity;
    let neLat = -Infinity;
    let swLng = Infinity;
    let neLng = -Infinity;
    for (const pt of points) {
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const lng = Number(pt[0]);
      const lat = Number(pt[1]);
      if (!isFinite(lat) || !isFinite(lng)) continue;
      if (lat < swLat) swLat = lat;
      if (lat > neLat) neLat = lat;
      if (lng < swLng) swLng = lng;
      if (lng > neLng) neLng = lng;
    }
    return normalizeBounds({ neLat, neLng, swLat, swLng });
  }

  function rectAreaKm2(bounds) {
    const b = normalizeBounds(bounds);
    if (!b) return 0;
    const midLat = ((b.swLat + b.neLat) / 2) * (Math.PI / 180);
    const hKm = (b.neLat - b.swLat) * 111.32;
    const wKm = (b.neLng - b.swLng) * 111.32 * Math.max(0.05, Math.cos(midLat));
    return Math.max(0, hKm * wKm);
  }

  function polygonAreaKm2(points) {
    if (!Array.isArray(points) || points.length < 3) return 0;
    const b = boundsOfPoints(points);
    if (!b) return 0;
    const midLatRad = ((b.swLat + b.neLat) / 2) * (Math.PI / 180);
    const kx = 111.32 * Math.max(0.05, Math.cos(midLatRad));
    const ky = 111.32;
    let sum = 0;
    const n = points.length;
    for (let i = 0; i < n; i++) {
      const p1 = points[i];
      const p2 = points[(i + 1) % n];
      const x1 = Number(p1[0]) * kx;
      const y1 = Number(p1[1]) * ky;
      const x2 = Number(p2[0]) * kx;
      const y2 = Number(p2[1]) * ky;
      sum += x1 * y2 - x2 * y1;
    }
    return Math.abs(sum) / 2;
  }

  function formatAreaKm2(km2) {
    const v = Number(km2) || 0;
    if (v <= 0) return "0 km²";
    if (v < 0.1) return `${v.toFixed(2)} km²`;
    if (v < 10) return `${v.toFixed(1)} km²`;
    return `${Math.round(v)} km²`;
  }

  function pointInRect(lat, lng, bounds) {
    if (!bounds || !isFinite(lat) || !isFinite(lng)) return false;
    return lat >= bounds.swLat && lat <= bounds.neLat && lng >= bounds.swLng && lng <= bounds.neLng;
  }

  function pointInPolygon(lat, lng, points) {
    if (!Array.isArray(points) || points.length < 3) return false;
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const xi = Number(points[i][0]);
      const yi = Number(points[i][1]);
      const xj = Number(points[j][0]);
      const yj = Number(points[j][1]);
      const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function pointInArea(lat, lng, area) {
    if (!area || !area.bounds) return true;
    if (!pointInRect(lat, lng, area.bounds)) return false;
    if (area.type === "freeform" && Array.isArray(area.points) && area.points.length >= 3) {
      return pointInPolygon(lat, lng, area.points);
    }
    return true;
  }

  function ccw(ax, ay, bx, by, cx, cy) {
    return (cy - ay) * (bx - ax) > (by - ay) * (cx - ax);
  }

  function segmentsIntersect(a, b, c, d) {
    return ccw(a[0], a[1], c[0], c[1], d[0], d[1]) !== ccw(b[0], b[1], c[0], c[1], d[0], d[1]) &&
      ccw(a[0], a[1], b[0], b[1], c[0], c[1]) !== ccw(a[0], a[1], b[0], b[1], d[0], d[1]);
  }

  function rectIntersectsPolygon(bounds, points) {
    if (!bounds) return false;
    if (!Array.isArray(points) || points.length < 3) return true;
    for (const pt of points) {
      if (pointInRect(pt[1], pt[0], bounds)) return true;
    }
    const corners = [
      [bounds.swLng, bounds.swLat],
      [bounds.neLng, bounds.swLat],
      [bounds.neLng, bounds.neLat],
      [bounds.swLng, bounds.neLat]
    ];
    for (const c of corners) {
      if (pointInPolygon(c[1], c[0], points)) return true;
    }
    const rectEdges = [
      [corners[0], corners[1]],
      [corners[1], corners[2]],
      [corners[2], corners[3]],
      [corners[3], corners[0]]
    ];
    for (let i = 0; i < points.length; i++) {
      const p1 = points[i];
      const p2 = points[(i + 1) % points.length];
      for (const [r1, r2] of rectEdges) {
        if (segmentsIntersect(p1, p2, r1, r2)) return true;
      }
    }
    return false;
  }

  function subdivideBounds(bounds, area) {
    const b = normalizeBounds(bounds);
    if (!b) return [];
    const midLat = (b.swLat + b.neLat) / 2;
    const midLng = (b.swLng + b.neLng) / 2;
    if (b.neLat - b.swLat < 0.0012 && b.neLng - b.swLng < 0.0012) return [b];
    const quads = [
      { swLat: midLat, neLat: b.neLat, swLng: b.swLng, neLng: midLng },
      { swLat: midLat, neLat: b.neLat, swLng: midLng, neLng: b.neLng },
      { swLat: b.swLat, neLat: midLat, swLng: b.swLng, neLng: midLng },
      { swLat: b.swLat, neLat: midLat, swLng: midLng, neLng: b.neLng }
    ].map(normalizeBounds).filter(Boolean);
    if (area && area.type === "freeform" && Array.isArray(area.points) && area.points.length >= 3) {
      const filtered = quads.filter(q => rectIntersectsPolygon(q, area.points));
      return filtered.length > 0 ? filtered : quads;
    }
    return quads;
  }

  function normalizeArea(raw, idx) {
    if (!raw || typeof raw !== "object") return null;
    const type = raw.type === "freeform" ? "freeform" : "rectangle";
    let points = Array.isArray(raw.points)
      ? raw.points
          .filter(p => Array.isArray(p) && p.length >= 2 && isFinite(Number(p[0])) && isFinite(Number(p[1])))
          .map(p => [Number(Number(p[0]).toFixed(6)), Number(Number(p[1]).toFixed(6))])
      : [];
    let bounds = normalizeBounds(raw.bounds) || boundsOfPoints(points);
    if (!bounds) return null;
    if (type === "rectangle") {
      points = boundsToRing(bounds);
    } else if (points.length < 3) {
      points = boundsToRing(bounds);
    }
    const km2 = type === "freeform" ? polygonAreaKm2(points) : rectAreaKm2(bounds);
    const learnedSubBoxes = Array.isArray(raw.learnedSubBoxes)
      ? raw.learnedSubBoxes.map(normalizeBounds).filter(Boolean)
      : [];
    return {
      id: raw.id || uid("area"),
      name: String(raw.name || `${type === "freeform" ? "Freeform" : "Area"} ${(idx || 0) + 1}`).trim() || `Area ${(idx || 0) + 1}`,
      type,
      color: raw.color || AREA_COLORS[(idx || 0) % AREA_COLORS.length],
      bounds,
      points,
      areaKm2: Number(km2.toFixed(2)),
      learnedSubBoxes
    };
  }

  function unionBounds(a, b) {
    return normalizeBounds({
      swLat: Math.min(a.swLat, b.swLat),
      neLat: Math.max(a.neLat, b.neLat),
      swLng: Math.min(a.swLng, b.swLng),
      neLng: Math.max(a.neLng, b.neLng)
    });
  }

  function buildQueryPlan(tracker) {
    const areas = Array.isArray(tracker.areas) ? tracker.areas.map(normalizeArea).filter(Boolean) : [];
    if (areas.length === 0) {
      return [
        {
          id: "url_root",
          label: tracker.name || "Search URL",
          areaId: null,
          areaIds: [],
          bounds: normalizeBounds(tracker.urlBounds) || null,
          depth: 0
        }
      ];
    }
    const unsplit = [];
    const queries = [];
    for (const area of areas) {
      if (tracker.autoSplitCrowded !== false && Array.isArray(area.learnedSubBoxes) && area.learnedSubBoxes.length > 1) {
        area.learnedSubBoxes.forEach((sub, idx) => {
          queries.push({
            id: `${area.id}_sub_${idx + 1}`,
            label: `${area.name} (${idx + 1}/${area.learnedSubBoxes.length})`,
            areaId: area.id,
            areaIds: [area.id],
            bounds: sub,
            depth: 1,
            fromLearned: true
          });
        });
      } else {
        unsplit.push(area);
      }
    }

    if (tracker.areaGrouping === "auto" && unsplit.length > 1) {
      const used = new Set();
      for (let i = 0; i < unsplit.length; i++) {
        if (used.has(i)) continue;
        let groupBounds = unsplit[i].bounds;
        const groupIds = [unsplit[i].id];
        const groupNames = [unsplit[i].name];
        used.add(i);
        for (let j = i + 1; j < unsplit.length; j++) {
          if (used.has(j)) continue;
          const candidate = unionBounds(groupBounds, unsplit[j].bounds);
          const sumArea = rectAreaKm2(groupBounds) + rectAreaKm2(unsplit[j].bounds);
          const mergedArea = rectAreaKm2(candidate);
          if (mergedArea <= Math.max(sumArea * 1.4, 8) && mergedArea <= 28) {
            groupBounds = candidate;
            groupIds.push(unsplit[j].id);
            groupNames.push(unsplit[j].name);
            used.add(j);
          }
        }
        queries.push({
          id: groupIds.join("+"),
          label: groupNames.join(" + "),
          areaId: groupIds.length === 1 ? groupIds[0] : null,
          areaIds: groupIds,
          bounds: groupBounds,
          depth: 0
        });
      }
    } else {
      for (const area of unsplit) {
        queries.push({
          id: area.id,
          label: area.name,
          areaId: area.id,
          areaIds: [area.id],
          bounds: area.bounds,
          depth: 0
        });
      }
    }
    return queries;
  }

  function defaultTracker(overrides) {
    const base = {
      id: uid("trk"),
      name: "",
      enabled: true,
      sourceUrl: "",
      origin: "https://www.airbnb.com",
      searchPath: "/s/homes",
      extraParams: [],
      urlBounds: null,
      watchNew: true,
      watchAvailable: true,
      watchPriceDrop: true,
      priceDropPercent: 15,
      checkin: "",
      checkout: "",
      adults: 2,
      children: 0,
      infants: 0,
      pets: 0,
      roomTypes: [],
      propertyTypes: [],
      priceMode: "total",
      priceMin: null,
      priceMax: null,
      currency: "",
      intervalDays: 0,
      intervalHours: 6,
      windowEnabled: true,
      windowStart: "19:00",
      windowEnd: "23:00",
      pauseMinMs: 2500,
      pauseMaxMs: 7000,
      areaGrouping: "auto",
      maxPages: 15,
      autoSplitCrowded: true,
      desktopNotify: true,
      areas: [],
      baselineDone: false,
      known: {},
      createdAt: new Date().toISOString(),
      lastCheckedAt: null,
      lastStatus: "idle",
      lastError: "",
      lastStats: null
    };
    return normalizeTracker(Object.assign(base, overrides || {}));
  }

  function normalizeTracker(raw) {
    const t = Object.assign({}, raw || {});
    t.id = String(t.id || uid("trk"));
    t.name = String(t.name || "").trim() || "Untitled search";
    t.enabled = t.enabled !== false;
    t.sourceUrl = String(t.sourceUrl || "").trim();
    try {
      const u = new URL(t.origin || "https://www.airbnb.com");
      t.origin = isAirbnbHost(u.hostname) ? u.origin : "https://www.airbnb.com";
    } catch (e) {
      t.origin = "https://www.airbnb.com";
    }
    t.searchPath = typeof t.searchPath === "string" && t.searchPath.startsWith("/s/") ? t.searchPath : "/s/homes";
    t.extraParams = Array.isArray(t.extraParams)
      ? t.extraParams.filter(pair => Array.isArray(pair) && pair.length === 2 && typeof pair[0] === "string" && !MANAGED_PARAMS.has(pair[0]))
      : [];
    t.urlBounds = normalizeBounds(t.urlBounds);

    t.watchNew = t.watchNew !== false;
    t.watchAvailable = t.watchAvailable !== false;
    t.watchPriceDrop = t.watchPriceDrop !== false;
    const dropPct = Number(t.priceDropPercent);
    t.priceDropPercent = isFinite(dropPct) ? clamp(Math.round(dropPct * 10) / 10, 1, 95) : 15;

    t.checkin = validDate(t.checkin) ? t.checkin : "";
    t.checkout = validDate(t.checkout) && (!t.checkin || t.checkout > t.checkin) ? t.checkout : "";
    if (!t.checkout) t.checkin = "";

    t.adults = clamp(Math.round(Number(t.adults) || 0), 1, 16);
    t.children = clamp(Math.round(Number(t.children) || 0), 0, 15);
    t.infants = clamp(Math.round(Number(t.infants) || 0), 0, 5);
    t.pets = clamp(Math.round(Number(t.pets) || 0), 0, 5);

    const validRooms = new Set(ROOM_TYPES.map(r => r.id));
    t.roomTypes = Array.from(new Set((Array.isArray(t.roomTypes) ? t.roomTypes : []).filter(r => validRooms.has(r))));

    const validProps = new Set(PROPERTY_TYPES.map(p => p.id));
    t.propertyTypes = Array.from(new Set((Array.isArray(t.propertyTypes) ? t.propertyTypes : []).filter(p => validProps.has(p))));

    t.priceMode = t.priceMode === "night" ? "night" : "total";
    const pMin = t.priceMin === "" || t.priceMin == null ? null : Number(t.priceMin);
    const pMax = t.priceMax === "" || t.priceMax == null ? null : Number(t.priceMax);
    t.priceMin = pMin != null && isFinite(pMin) && pMin > 0 ? Math.round(pMin) : null;
    t.priceMax = pMax != null && isFinite(pMax) && pMax > 0 ? Math.round(pMax) : null;
    if (t.priceMin != null && t.priceMax != null && t.priceMin > t.priceMax) {
      const swap = t.priceMin;
      t.priceMin = t.priceMax;
      t.priceMax = swap;
    }
    t.currency = typeof t.currency === "string" ? t.currency.toUpperCase().trim() : "";

    const days = Math.max(0, Math.floor(Number(t.intervalDays) || 0));
    const hoursRaw = Number(t.intervalHours);
    let hours = isFinite(hoursRaw) && hoursRaw >= 0 ? Math.round(hoursRaw * 100) / 100 : 6;
    if (days === 0 && hours <= 0) hours = 1;
    t.intervalDays = days;
    t.intervalHours = hours;

    t.windowEnabled = !!t.windowEnabled;
    t.windowStart = TIME_RE.test(String(t.windowStart || "")) ? t.windowStart : "19:00";
    t.windowEnd = TIME_RE.test(String(t.windowEnd || "")) ? t.windowEnd : "23:00";

    const minPause = Math.round(Number(t.pauseMinMs));
    const maxPause = Math.round(Number(t.pauseMaxMs));
    t.pauseMinMs = isFinite(minPause) ? clamp(minPause, 500, 120000) : 2500;
    t.pauseMaxMs = isFinite(maxPause) ? clamp(maxPause, 500, 180000) : 7000;
    if (t.pauseMinMs > t.pauseMaxMs) {
      const tmp = t.pauseMinMs;
      t.pauseMinMs = t.pauseMaxMs;
      t.pauseMaxMs = tmp;
    }

    t.areaGrouping = t.areaGrouping === "separate" ? "separate" : "auto";
    t.maxPages = clamp(Math.round(Number(t.maxPages) || 15), 1, 15);
    t.autoSplitCrowded = t.autoSplitCrowded !== false;
    t.desktopNotify = t.desktopNotify !== false;

    t.areas = (Array.isArray(t.areas) ? t.areas : []).map((a, idx) => normalizeArea(a, idx)).filter(Boolean);
    t.baselineDone = !!t.baselineDone;
    t.known = t.known && typeof t.known === "object" && !Array.isArray(t.known) ? t.known : {};
    t.createdAt = t.createdAt || new Date().toISOString();
    t.lastCheckedAt = t.lastCheckedAt || null;
    t.lastStatus = t.lastStatus || "idle";
    t.lastError = t.lastError || "";
    t.lastStats = t.lastStats || null;
    return t;
  }

  function placeNameFromPath(pathname) {
    const m = String(pathname || "").match(/^\/s\/([^/]+)\//);
    if (!m || !m[1] || m[1].toLowerCase() === "homes") return "";
    try {
      return decodeURIComponent(m[1])
        .replace(/--/g, ", ")
        .replace(/-/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    } catch (e) {
      return "";
    }
  }

  function parseAirbnbSearchUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") {
      throw new Error("Please enter a valid Airbnb search URL.");
    }
    let u;
    try {
      u = new URL(rawUrl.trim());
    } catch (e) {
      throw new Error("The URL format is invalid.");
    }
    if ((u.protocol !== "https:" && u.protocol !== "http:") || !isAirbnbHost(u.hostname)) {
      throw new Error("Please paste a URL from an Airbnb domain.");
    }

    const sp = u.searchParams;
    const checkin = sp.get("checkin") || sp.get("check_in") || "";
    const checkout = sp.get("checkout") || sp.get("check_out") || "";
    const adults = sp.has("adults") ? clamp(parseInt(sp.get("adults"), 10) || 1, 1, 16) : 2;
    const children = sp.has("children") ? clamp(parseInt(sp.get("children"), 10) || 0, 0, 15) : 0;
    const infants = sp.has("infants") ? clamp(parseInt(sp.get("infants"), 10) || 0, 0, 5) : 0;
    const pets = sp.has("pets") ? clamp(parseInt(sp.get("pets"), 10) || 0, 0, 5) : 0;

    const roomTypes = sp.getAll("room_types[]").filter(v => ROOM_TYPES.some(r => r.id === v));
    const codeToProp = Object.fromEntries(PROPERTY_TYPES.map(p => [p.code, p.id]));
    const propertyTypes = sp
      .getAll("l2_property_type_ids[]")
      .map(code => codeToProp[String(code)])
      .filter(Boolean);

    const inputType = sp.get("price_filter_input_type");
    const priceMode = inputType === "0" ? "night" : "total";
    const priceMin = sp.get("price_min") ? Number(sp.get("price_min")) : null;
    const priceMax = sp.get("price_max") ? Number(sp.get("price_max")) : null;
    const currency = (sp.get("display_currency") || sp.get("currency") || "").toUpperCase();

    const bounds = normalizeBounds({
      neLat: sp.get("ne_lat"),
      neLng: sp.get("ne_lng"),
      swLat: sp.get("sw_lat"),
      swLng: sp.get("sw_lng")
    });

    const extraParams = [];
    sp.forEach((value, key) => {
      if (!MANAGED_PARAMS.has(key) && value !== "") {
        extraParams.push([key, value]);
      }
    });

    const placeName = placeNameFromPath(u.pathname) || sp.get("query") || "";
    const searchPath = u.pathname.startsWith("/s/") ? u.pathname : "/s/homes";

    return {
      sourceUrl: u.toString(),
      origin: u.origin,
      searchPath,
      name: placeName,
      checkin: validDate(checkin) ? checkin : "",
      checkout: validDate(checkout) ? checkout : "",
      adults,
      children,
      infants,
      pets,
      roomTypes,
      propertyTypes,
      priceMode,
      priceMin: priceMin != null && isFinite(priceMin) && priceMin > 0 ? Math.round(priceMin) : null,
      priceMax: priceMax != null && isFinite(priceMax) && priceMax > 0 ? Math.round(priceMax) : null,
      currency,
      bounds,
      extraParams
    };
  }

  function zoomForBounds(bounds) {
    if (!bounds) return null;
    const span = Math.max(bounds.neLat - bounds.swLat, bounds.neLng - bounds.swLng);
    if (span <= 0) return 13;
    const z = Math.floor(Math.log2(360 / span)) + 1;
    return clamp(z, 4, 17);
  }

  function buildSearchPageUrl(tracker, queryBox, pageIndex, cursor) {
    const t = normalizeTracker(tracker);
    const hasBounds = !!(queryBox && queryBox.bounds);
    const path = hasBounds ? "/s/homes" : t.searchPath || "/s/homes";
    const u = new URL(`${t.origin}${path}`);
    const sp = u.searchParams;

    sp.set("tab_id", "home_tab");
    sp.append("refinement_paths[]", "/homes");

    for (const [key, val] of t.extraParams) {
      if (hasBounds && (key === "place_id" || key === "query")) continue;
      sp.append(key, val);
    }

    if (t.checkin && t.checkout) {
      sp.set("checkin", t.checkin);
      sp.set("checkout", t.checkout);
    }

    if (t.adults > 0) sp.set("adults", String(t.adults));
    if (t.children > 0) sp.set("children", String(t.children));
    if (t.infants > 0) sp.set("infants", String(t.infants));
    if (t.pets > 0) sp.set("pets", String(t.pets));

    t.roomTypes.forEach(rt => sp.append("room_types[]", rt));
    const propToCode = Object.fromEntries(PROPERTY_TYPES.map(p => [p.id, p.code]));
    t.propertyTypes.forEach(pt => {
      if (propToCode[pt]) sp.append("l2_property_type_ids[]", propToCode[pt]);
    });

    const nights = nightsBetween(t.checkin, t.checkout);
    if (t.priceMin != null || t.priceMax != null) {
      sp.set("price_filter_input_type", t.priceMode === "night" ? "0" : "2");
      if (nights > 0) sp.set("price_filter_num_nights", String(nights));
      if (t.priceMin != null) sp.set("price_min", String(t.priceMin));
      if (t.priceMax != null) sp.set("price_max", String(t.priceMax));
    }

    if (t.currency) {
      sp.set("currency", t.currency);
      sp.set("display_currency", t.currency);
    }

    if (hasBounds) {
      const b = queryBox.bounds;
      sp.set("ne_lat", b.neLat.toFixed(6));
      sp.set("ne_lng", b.neLng.toFixed(6));
      sp.set("sw_lat", b.swLat.toFixed(6));
      sp.set("sw_lng", b.swLng.toFixed(6));
      sp.set("search_by_map", "true");
      const z = zoomForBounds(b);
      if (z) {
        sp.set("zoom", String(z));
        sp.set("zoom_level", String(z));
      }
    }

    if (pageIndex > 0) {
      sp.set("pagination_search", "true");
      sp.set("section_offset", "0");
      if (cursor) {
        sp.set("cursor", cursor);
      } else {
        sp.set("items_offset", String(pageIndex * 18));
      }
    }

    return u.toString();
  }

  function buildRoomUrl(origin, rawId, tracker) {
    const cleanOrigin = origin && /^https?:\/\//i.test(origin) ? origin : "https://www.airbnb.com";
    const digits = String(rawId || "").replace(/^listing_/, "");
    const u = new URL(`${cleanOrigin}/rooms/${digits}`);
    if (tracker) {
      if (tracker.checkin && tracker.checkout) {
        u.searchParams.set("check_in", tracker.checkin);
        u.searchParams.set("check_out", tracker.checkout);
      }
      if (tracker.adults > 0) u.searchParams.set("adults", String(tracker.adults));
      if (tracker.children > 0) u.searchParams.set("children", String(tracker.children));
      if (tracker.infants > 0) u.searchParams.set("infants", String(tracker.infants));
      if (tracker.pets > 0) u.searchParams.set("pets", String(tracker.pets));
      if (tracker.currency) u.searchParams.set("currency", tracker.currency);
    }
    return u.toString();
  }

  function intervalMsOf(tracker) {
    const days = Math.max(0, Number(tracker && tracker.intervalDays) || 0);
    const hours = Math.max(0, Number(tracker && tracker.intervalHours) || 0);
    const totalHours = Math.max(0.25, days * 24 + hours);
    return Math.round(totalHours * 3600000);
  }

  function parseMinutes(hhmm) {
    const m = String(hhmm || "").match(TIME_RE);
    if (!m) return 0;
    return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  }

  function isWithinWindow(nowDate, startStr, endStr) {
    const date = nowDate instanceof Date ? nowDate : new Date(nowDate || Date.now());
    const start = parseMinutes(startStr);
    const end = parseMinutes(endStr);
    if (start === end) return true;
    const cur = date.getHours() * 60 + date.getMinutes();
    if (start < end) {
      return cur >= start && cur <= end;
    }
    return cur >= start || cur <= end;
  }

  function isTrackerDue(tracker, nowMs) {
    if (!tracker || !tracker.enabled) return false;
    const now = nowMs || Date.now();
    if (tracker.windowEnabled && !isWithinWindow(new Date(now), tracker.windowStart, tracker.windowEnd)) {
      return false;
    }
    if (!tracker.lastCheckedAt) return true;
    const last = Date.parse(tracker.lastCheckedAt);
    if (!isFinite(last)) return true;
    return now - last >= intervalMsOf(tracker);
  }

  function randomPauseMs(tracker) {
    const min = Math.max(500, Number(tracker && tracker.pauseMinMs) || 2500);
    const max = Math.max(min, Number(tracker && tracker.pauseMaxMs) || 7000);
    return Math.round(min + Math.random() * (max - min));
  }

  function matchesRoomType(item, roomTypes) {
    if (!Array.isArray(roomTypes) || roomTypes.length === 0) return true;
    const cat = String(item.roomTypeCategory || "").toLowerCase();
    const title = String(item.title || "").toLowerCase();
    for (const rt of roomTypes) {
      if (rt === "Entire home/apt") {
        if (cat.includes("entire") || (!cat && !/\b(private room|shared room|hotel room|room in)\b/i.test(title))) return true;
      } else if (rt === "Private room") {
        if (cat.includes("private") || /\b(private room|room in)\b/i.test(title)) return true;
      } else if (rt === "Shared room") {
        if (cat.includes("shared") || /\bshared room\b/i.test(title)) return true;
      } else if (rt === "Hotel room") {
        if (cat.includes("hotel") || /\b(hotel|boutique hotel|resort)\b/i.test(title)) return true;
      }
    }
    return !cat && !title;
  }

  function matchesPropertyType(item, propertyTypes) {
    if (!Array.isArray(propertyTypes) || propertyTypes.length === 0) return true;
    const text = `${item.title || ""} ${item.propertyType || ""}`;
    if (!text.trim()) return true;
    const matchedKnown = PROPERTY_TYPES.filter(pt => pt.re.test(text)).map(pt => pt.id);
    if (matchedKnown.length === 0) return true;
    return matchedKnown.some(id => propertyTypes.includes(id));
  }

  function effectivePriceOf(item, tracker) {
    const nights = nightsBetween(tracker && tracker.checkin, tracker && tracker.checkout) || item.nights || 1;
    if (tracker && tracker.priceMode === "night") {
      if (item.nightlyPrice != null && item.nightlyPrice > 0) return item.nightlyPrice;
      if (item.totalPrice != null && item.totalPrice > 0 && nights > 0) return Math.round((item.totalPrice / nights) * 100) / 100;
      return null;
    }
    if (item.totalPrice != null && item.totalPrice > 0) return item.totalPrice;
    if (item.nightlyPrice != null && item.nightlyPrice > 0) return Math.round(item.nightlyPrice * nights * 100) / 100;
    return null;
  }

  function matchesPriceRange(item, tracker) {
    if (!tracker || (tracker.priceMin == null && tracker.priceMax == null)) return true;
    const val = effectivePriceOf(item, tracker);
    if (val == null || !isFinite(val)) return true;
    if (tracker.priceMin != null && val < tracker.priceMin - 0.5) return false;
    if (tracker.priceMax != null && val > tracker.priceMax + 0.5) return false;
    return true;
  }

  function formatInterval(tracker) {
    const d = Math.max(0, Number(tracker && tracker.intervalDays) || 0);
    const h = Math.max(0, Number(tracker && tracker.intervalHours) || 0);
    const parts = [];
    if (d > 0) parts.push(`${d} ${d === 1 ? "day" : "days"}`);
    if (h > 0) parts.push(`${h} ${h === 1 ? "hour" : "hours"}`);
    return parts.length ? `Every ${parts.join(" ")}` : "Every 1 hour";
  }

  function formatStaySummary(checkin, checkout) {
    if (!validDate(checkin) || !validDate(checkout)) return "Any dates";
    const fmt = iso => {
      const d = new Date(`${iso}T12:00:00`);
      return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    };
    const nights = nightsBetween(checkin, checkout);
    return `${fmt(checkin)} - ${fmt(checkout)}${nights > 0 ? ` (${nights}n)` : ""}`;
  }

  function formatRelativeTime(iso, nowMs) {
    if (!iso) return "Never";
    const t = typeof iso === "number" ? iso : Date.parse(iso);
    if (!isFinite(t)) return "Never";
    const diffSec = Math.max(0, Math.round(((nowMs || Date.now()) - t) / 1000));
    if (diffSec < 45) return "Just now";
    const min = Math.floor(diffSec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    const days = Math.floor(hr / 24);
    return `${days}d ago`;
  }

  function formatGuestsSummary(tracker) {
    const total = (Number(tracker.adults) || 0) + (Number(tracker.children) || 0);
    const parts = [`${total} ${total === 1 ? "guest" : "guests"}`];
    if (tracker.infants > 0) parts.push(`${tracker.infants} ${tracker.infants === 1 ? "infant" : "infants"}`);
    if (tracker.pets > 0) parts.push(`${tracker.pets} ${tracker.pets === 1 ? "pet" : "pets"}`);
    return parts.join(", ");
  }

  root.WhereTrackerModel = {
    STORAGE_KEYS,
    AREA_COLORS,
    ROOM_TYPES,
    PROPERTY_TYPES,
    CURRENCY_OPTIONS,
    uid,
    isAirbnbHost,
    validDate,
    nightsBetween,
    normalizeBounds,
    boundsToRing,
    boundsOfPoints,
    rectAreaKm2,
    polygonAreaKm2,
    formatAreaKm2,
    pointInRect,
    pointInPolygon,
    pointInArea,
    rectIntersectsPolygon,
    subdivideBounds,
    normalizeArea,
    buildQueryPlan,
    defaultTracker,
    normalizeTracker,
    parseAirbnbSearchUrl,
    buildSearchPageUrl,
    buildRoomUrl,
    intervalMsOf,
    isWithinWindow,
    isTrackerDue,
    randomPauseMs,
    matchesRoomType,
    matchesPropertyType,
    effectivePriceOf,
    matchesPriceRange,
    formatInterval,
    formatStaySummary,
    formatRelativeTime,
    formatGuestsSummary
  };
})(typeof self !== "undefined" ? self : window);
