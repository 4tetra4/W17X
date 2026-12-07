(function (root) {
  if (root.WhereTravelStore) return;

  const KEY = "airbxbTravel";
  const CLIENT_KEY = "whereBnbClientId";
  const MODES = ["drive", "walk", "transit"];
  const MAX_PLACES = 8;
  const MODE_LABELS = { drive: "Drive", walk: "Walk", transit: "Transit" };
  const PROVIDER_LABELS = {
    "osrm-de": "OSRM (FOSSGIS)",
    "osrm-demo": "OSRM",
    valhalla: "Valhalla (FOSSGIS)",
    brouter: "BRouter",
    transitous: "Transitous"
  };

  const ICONS = {
    transit: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><path d="M4.25 1.5 H9.75 C10.85 1.5 11.75 2.4 11.75 3.5 V9.25 C11.75 10.35 10.85 11.25 9.75 11.25 H4.25 C3.15 11.25 2.25 10.35 2.25 9.25 V3.5 C2.25 2.4 3.15 1.5 4.25 1.5 Z M4.1 3.25 C3.75 3.25 3.5 3.5 3.5 3.85 V6.25 C3.5 6.6 3.75 6.85 4.1 6.85 H9.9 C10.25 6.85 10.5 6.6 10.5 6.25 V3.85 C10.5 3.5 10.25 3.25 9.9 3.25 H4.1 Z M4 8.35 C3.65 8.35 3.4 8.6 3.4 8.95 C3.4 9.3 3.65 9.55 4 9.55 H5.15 C5.5 9.55 5.75 9.3 5.75 8.95 C5.75 8.6 5.5 8.35 5.15 8.35 H4 Z M8.85 8.35 C8.5 8.35 8.25 8.6 8.25 8.95 C8.25 9.3 8.5 9.55 8.85 9.55 H10 C10.35 9.55 10.6 9.3 10.6 8.95 C10.6 8.6 10.35 8.35 10 8.35 H8.85 Z" fill-rule="evenodd"/><rect x="1" y="4" width="0.85" height="2.25" rx="0.4"/><rect x="12.15" y="4" width="0.85" height="2.25" rx="0.4"/><rect x="3.35" y="11" width="1.85" height="1.5" rx="0.65"/><rect x="8.8" y="11" width="1.85" height="1.5" rx="0.65"/></svg>',
    walk: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="13" cy="3.8" r="2.1" fill="currentColor"/><path fill="currentColor" d="M10.8 8.2C11.1 7.2 12.1 6.7 13.1 7C14 7.3 14.5 8.3 14.2 9.3L12.9 13.8L16.1 16.8C16.5 17.1 16.7 17.6 16.7 18.1V20.8C16.7 21.5 16.1 22 15.4 22C14.7 22 14.2 21.5 14.2 20.8V18.6L10.3 15C9.8 14.5 9.6 13.8 9.8 13.1L10.8 8.2Z"/><path fill="currentColor" d="M9.2 16.6L6.8 20.6C6.4 21.2 6.6 22 7.2 22.3C7.8 22.7 8.6 22.5 8.9 21.9L11.2 18.1L9.2 16.6Z"/><path fill="currentColor" d="M15.2 9.2L17.9 11.2C18.5 11.6 18.6 12.4 18.2 12.9C17.8 13.5 17 13.6 16.5 13.2L14.5 11.7L15.2 9.2Z"/><path fill="currentColor" d="M9.6 8.3L6.6 10.8C6.1 11.2 6 12 6.4 12.5C6.9 13 7.7 13.1 8.2 12.7L9.1 11.9L9.6 8.3Z"/></svg>',
    drive: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M8.2 5.5C7.5 5.5 6.9 5.9 6.6 6.6L4.8 10.6C3.8 11 3 12 3 13.2V17C3 17.6 3.4 18 4 18H5V20C5 20.6 5.4 21 6 21H7.5C8.1 21 8.5 20.6 8.5 20V18H15.5V20C15.5 20.6 15.9 21 16.5 21H18C18.6 21 19 20.6 19 20V18H20C20.6 18 21 17.6 21 17V13.2C21 12 20.2 11 19.2 10.6L17.4 6.6C17.1 5.9 16.5 5.5 15.8 5.5H8.2ZM8.6 7.5H15.4L16.8 10.5H7.2L8.6 7.5ZM7.5 15.5C8.3 15.5 9 14.8 9 14C9 13.2 8.3 12.5 7.5 12.5C6.7 12.5 6 13.2 6 14C6 14.8 6.7 15.5 7.5 15.5ZM16.5 15.5C17.3 15.5 18 14.8 18 14C18 13.2 17.3 12.5 16.5 12.5C15.7 12.5 15 13.2 15 14C15 14.8 15.7 15.5 16.5 15.5Z"/></svg>'
  };

  const area = () => (root.chrome && root.chrome.storage && root.chrome.storage.local) || null;

  const read = keys =>
    new Promise((resolve, reject) => {
      const store = area();
      if (!store) return resolve({});
      store.get(keys).then(values => resolve(values || {}), reject);
    });

  const write = values =>
    new Promise((resolve, reject) => {
      const store = area();
      if (!store) return resolve();
      store.set(values).then(resolve, reject);
    });

  function defaultUnits() {
    const language = (root.navigator && root.navigator.language) || "";
    return /^en-(US|GB|LR)$|^my\b/i.test(language) ? "imperial" : "metric";
  }

  function normalizeSettings(raw) {
    const value = raw && typeof raw === "object" ? raw : {};
    const settings = {
      showTime: value.showTime !== false,
      showDistance: value.showDistance === true,
      units: value.units === "imperial" || value.units === "metric" ? value.units : defaultUnits()
    };
    if (!settings.showTime && !settings.showDistance) settings.showTime = true;
    return settings;
  }

  function normalizePlace(raw) {
    if (!raw || typeof raw !== "object") return null;
    const lat = Number(raw.lat);
    const lng = Number(raw.lng);
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    const id = String(raw.id || "").trim() || newPlaceId();
    return {
      id,
      name: String(raw.name || "").trim().slice(0, 40) || "Place",
      lat,
      lng,
      mode: MODES.includes(raw.mode) ? raw.mode : "drive",
      day: Number.isInteger(raw.day) && raw.day >= 0 && raw.day <= 6 ? raw.day : 6,
      time: /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(raw.time) ? raw.time : "13:00",
      zone: typeof raw.zone === "string" ? raw.zone.slice(0, 80) : "",
      address: String(raw.address || "").slice(0, 160)
    };
  }

  function normalizeEntry(raw) {
    if (!raw || typeof raw !== "object") return null;
    const metadata = { p: raw.p || "", at: raw.at || "", expiresAt: Number(raw.expiresAt) || 0, routeKey: String(raw.routeKey || "").slice(0, 200) };
    if (raw.pending) return { ...metadata, pending: true, retryAt: Number(raw.retryAt) || Date.now() + 300000, reason: String(raw.reason || "Timetable pending").slice(0, 150) };
    if (raw.none === true) return { ...metadata, none: true };
    if (raw.s == null) return null;
    const seconds = Number(raw.s);
    const meters = Number(raw.m);
    if (!isFinite(seconds) || seconds < 0 || (raw.p === "transitous" && seconds === 0)) return null;
    return { s: Math.round(seconds), m: raw.m != null && isFinite(meters) && meters >= 0 ? Math.round(meters) : null, ...metadata };
  }

  function normalizeTrip(raw) {
    const value = raw && typeof raw === "object" ? raw : {};
    const seen = new Set();
    const places = (Array.isArray(value.places) ? value.places : [])
      .map(normalizePlace)
      .filter(place => place && !seen.has(place.id) && seen.add(place.id))
      .slice(0, MAX_PLACES);
    const times = {};
    places.forEach(place => {
      const source = (value.times && value.times[place.id]) || {};
      const clean = {};
      Object.keys(source).forEach(listingId => {
        const entry = normalizeEntry(source[listingId]);
        if (entry) clean[listingId] = entry;
      });
      times[place.id] = clean;
    });
    const sources = value.sources && typeof value.sources === "object" ? Object.assign({}, value.sources) : {};
    return { places, times, sources };
  }

  function normalize(raw) {
    const value = raw && typeof raw === "object" ? raw : {};
    const trips = {};
    Object.keys(value.trips || {}).forEach(tripId => {
      const trip = normalizeTrip(value.trips[tripId]);
      if (trip.places.length > 0) trips[tripId] = trip;
    });
    return { version: 1, settings: normalizeSettings(value.settings), trips };
  }

  function newPlaceId() {
    return `place_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  }

  async function load() {
    const stored = await read([KEY]);
    return normalize(stored[KEY]);
  }

  function save(data) {
    return write({ [KEY]: normalize(data) });
  }

  async function clientId() {
    const stored = await read([CLIENT_KEY]);
    if (stored[CLIENT_KEY]) return stored[CLIENT_KEY];
    const result = await chrome.runtime.sendMessage({ action: "getWhereIdentity" });
    if (!result?.clientId) throw new Error("Provider identity is not ready");
    return result.clientId;
  }

  function formatDuration(seconds) {
    const total = Math.max(1, Math.round(Number(seconds) / 60));
    const hours = Math.floor(total / 60);
    const minutes = total % 60;
    if (hours === 0) return `${minutes}min`;
    return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}min`;
  }

  function formatDistance(meters, units) {
    const imperial = units === "imperial";
    const value = Number(meters) / (imperial ? 1609.344 : 1000);
    const rounded = Math.round(value * 10) / 10;
    const text = rounded >= 10 ? String(Math.round(value)) : String(Math.max(0.1, rounded));
    return `${text} ${imperial ? "mi" : "km"}`;
  }

  function describe(entry, settings) {
    if (!entry || entry.none || entry.pending) return [];
    const parts = [];
    if (settings.showTime) parts.push(formatDuration(entry.s));
    if (settings.showDistance && entry.m != null) parts.push(formatDistance(entry.m, settings.units));
    if (parts.length === 0) parts.push(formatDuration(entry.s));
    return parts;
  }

  function exportTrip(data, tripId, client, listingIds) {
    const trip = data && data.trips && data.trips[tripId];
    if (!trip || trip.places.length === 0) return null;
    const allowed = Array.isArray(listingIds) ? new Set(listingIds) : null;
    const times = {};
    trip.places.forEach(place => {
      const source = trip.times[place.id] || {};
      times[place.id] = {};
      Object.keys(source).forEach(listingId => {
        if (!allowed || allowed.has(listingId)) times[place.id][listingId] = source[listingId];
      });
    });
    return {
      v: 1,
      clientId: client || "",
      exportedAt: new Date().toISOString(),
      settings: data.settings,
      places: trip.places,
      times
    };
  }

  const samePoint = (a, b) => a.mode === b.mode && (a.mode !== "transit" || (a.day === b.day && a.time === b.time && a.zone === b.zone)) && Math.abs(a.lat - b.lat) < 0.00002 && Math.abs(a.lng - b.lng) < 0.00002;

  function importTrip(data, tripId, payload, options) {
    const opts = options || {};
    if (!data || !tripId || !payload || !Array.isArray(payload.places)) return 0;
    const incoming = normalizeTrip({ places: payload.places, times: payload.times });
    if (incoming.places.length === 0) return 0;
    const trip = opts.replace || !data.trips[tripId] ? { places: [], times: {}, sources: {} } : data.trips[tripId];
    let added = 0;
    incoming.places.forEach(place => {
      let target = trip.places.find(existing => existing.id === place.id && samePoint(existing, place)) || trip.places.find(existing => samePoint(existing, place));
      if (!target) {
        if (trip.places.length >= MAX_PLACES) return;
        target = trip.places.some(existing => existing.id === place.id) ? Object.assign({}, place, { id: newPlaceId() }) : place;
        trip.places.push(target);
        trip.times[target.id] = {};
        added++;
      }
      const known = trip.times[target.id] || (trip.times[target.id] = {});
      const shared = incoming.times[place.id] || {};
      Object.keys(shared).forEach(listingId => {
        if (!known[listingId]) known[listingId] = shared[listingId];
      });
    });
    if (payload.clientId) trip.sources[payload.clientId] = payload.exportedAt || new Date().toISOString();
    data.trips[tripId] = trip;
    if (opts.settings && payload.settings) data.settings = normalizeSettings(payload.settings);
    return added;
  }

  root.WhereTravelStore = {
    KEY,
    CLIENT_KEY,
    MODES,
    MODE_LABELS,
    PROVIDER_LABELS,
    MAX_PLACES,
    ICONS,
    load,
    save,
    normalize,
    newPlaceId,
    clientId,
    formatDuration,
    formatDistance,
    describe,
    exportTrip,
    importTrip
  };
})(typeof self !== "undefined" ? self : window);
