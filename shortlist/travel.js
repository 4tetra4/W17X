(function () {
  "use strict";

  const Store = window.WhereTravelStore;
  const Routing = window.WhereRouting;
  if (!Store || !Routing) return;

  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const scheduleFields = place => `<div class="wt-transit-schedule"${place.mode === "transit" ? "" : " hidden"}><label>Departure day<select data-transit-day>${DAYS.map((day, index) => `<option value="${index}"${index === (place.day ?? 6) ? " selected" : ""}>${day}</option>`).join("")}</select></label><label>Time<input data-transit-time type="time" required value="${escapeHtml(place.time || "13:00")}"></label><small>Local time at the destination. Includes walking and waiting.</small></div>`;
  const readSchedule = el => ({ day: Number(el.querySelector("[data-transit-day]")?.value ?? 6), time: el.querySelector("[data-transit-time]")?.value || "13:00" });
  const ENSURE_DELAY_MS = 700;
  const RETRY_AFTER_MS = 5 * 60000;
  const MAX_ROUNDS = 5;
  const MARKER_OFFSET = [-14, 0];

  const stroke = body => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const ICON = {
    gear: stroke('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    close: stroke('<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>'),
    up: stroke('<polyline points="18 15 12 9 6 15"/>'),
    down: stroke('<polyline points="6 9 12 15 18 9"/>'),
    trash: stroke('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/>'),
    pin: stroke('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
    search: stroke('<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.5" y2="16.5"/>'),
    check: stroke('<polyline points="20 6 9 17 4 12"/>'),
    chevron: stroke('<polyline points="9 18 15 12 9 6"/>'),
    info: stroke('<circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16.5"/><line x1="12" y1="7.6" x2="12.01" y2="7.6"/>'),
    pencil: stroke('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>'),
    target: stroke('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/>'),
    cursor: stroke('<path d="M5 3l14 7-6.2 1.8L10.5 18z"/><line x1="13" y1="12" x2="19" y2="18"/>'),
    grip: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>'
  };

  let data = Store.normalize(null);
  let context = () => ({ trips: [], propertyTrips: {}, shortlistedIds: [], positionOf: () => null });
  let onChange = () => {};
  let savedJson = "";
  let ensureTimer = null;
  let retryTimer = null;
  let computing = false;
  let rerun = false;
  let progress = { active: false, done: 0, total: 0 };
  const failed = new Map();
  const listeners = new Set();

  const escapeHtml = value => String(value == null ? "" : value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tripOf = tripId => (tripId && data.trips[tripId]) || null;
  const placesOf = tripId => (tripOf(tripId) ? tripOf(tripId).places : []);
  const signature = place => `${place.lat.toFixed(5)},${place.lng.toFixed(5)},${place.mode}${place.mode === "transit" ? `,${place.day ?? 6},${place.time || "13:00"},${WhereTransitTime.zoneFor(place)}` : ""}`;
  const failKey = (tripId, place, listingId) => `${tripId}|${place.id}|${signature(place)}|${listingId}`;
  const modeWord = mode => mode === "transit" ? "public transport" : mode === "walk" ? "walking" : "driving";

  function ensureTrip(tripId) {
    if (!data.trips[tripId]) data.trips[tripId] = { places: [], times: {}, sources: {} };
    return data.trips[tripId];
  }

  function notify(kind) {
    listeners.forEach(listener => {
      try {
        listener(kind);
      } catch (e) {}
    });
    if (kind === "status") return;
    try {
      onChange(kind);
    } catch (e) {}
  }

  async function persist() {
    data = Store.normalize(data);
    savedJson = JSON.stringify(data);
    await Store.save(data);
  }

  async function init(options) {
    context = options.context;
    onChange = options.onChange || onChange;
    data = await Store.load();
    savedJson = JSON.stringify(data);
    Store.clientId()
      .then(id => Routing.setIdentity(id))
      .catch(() => {});
    if (chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "local" || !changes[Store.KEY]) return;
        const next = Store.normalize(changes[Store.KEY].newValue);
        const json = JSON.stringify(next);
        if (json === savedJson) return;
        data = next;
        savedJson = json;
        notify("places");
        ensure();
      });
    }
  }

  function hasPlaces(activeTrip) {
    if (activeTrip === "unassigned") return false;
    if (activeTrip) return placesOf(activeTrip).length > 0;
    const ctx = context();
    const used = new Set(ctx.shortlistedIds.map(id => ctx.propertyTrips[id]).filter(Boolean));
    return ctx.trips.some(trip => used.has(trip.id) && placesOf(trip.id).length > 0);
  }

  const isSortable = activeTrip => !!activeTrip && activeTrip !== "unassigned" && placesOf(activeTrip).length === 1;

  function tripForListing(listingId) {
    const ctx = context();
    const tripId = ctx.propertyTrips[listingId];
    return tripId && ctx.trips.some(trip => trip.id === tripId) && tripOf(tripId) ? tripId : null;
  }

  function willRetry(tripId, place, listingId) {
    const failedAt = failed.get(failKey(tripId, place, listingId));
    return !failedAt || Date.now() - failedAt > RETRY_AFTER_MS;
  }

  function lineHtml(tripId, place, listingId, located) {
    const entry = (tripOf(tripId).times[place.id] || {})[listingId];
    const verb = Store.MODE_LABELS[place.mode];
    let value;
    let title;
    let muted = true;
    if (entry?.pending) {
      value = "Queued";
      title = `${entry.reason}. Saved for the next shortlist visit after ${new Date(entry.retryAt).toLocaleString()}.`;
    } else if (entry && !entry.none) {
      const parts = Store.describe(entry, data.settings);
      const provider = Store.PROVIDER_LABELS[entry.p];
      value = `<span class="travel-main">${escapeHtml(parts[0])}</span>${parts[1] ? `<span class="travel-extra">${escapeHtml(parts[1])}</span>` : ""}`;
      title = `${verb} to ${place.name}: ${Store.formatDuration(entry.s)}${entry.m != null ? `, ${Store.formatDistance(entry.m, data.settings.units)}` : ""}${provider ? `. Route by ${provider}.` : ""}`;
      if (place.mode === "transit") title += ` Depart ${DAYS[place.day ?? 6]} at ${place.time || "13:00"} (${WhereTransitTime.zoneFor(place)}). Estimate includes the initial wait.`;
      muted = false;
    } else if (entry) {
      value = "No route";
      title = `No ${modeWord(place.mode)} route to ${place.name} was found.`;
    } else if (!located) {
      value = "No location";
      title = "Set the location of this property in the Map column to see its travel times.";
    } else if (willRetry(tripId, place, listingId)) {
      value = '<span class="travel-dots" aria-label="Calculating"><i></i><i></i><i></i></span>';
      title = "Calculating the travel time";
    } else {
      value = "Not available";
      title = "The routing services could not be reached. The extension tries again in a few minutes.";
    }
    return `<div class="travel-line${muted ? " is-muted" : ""}" title="${escapeHtml(title)}"><span class="travel-icon">${Store.ICONS[place.mode]}</span><span class="travel-name">${escapeHtml(place.name)}</span><span class="travel-value">${value}</span></div>`;
  }

  function cellHtml(listingId) {
    const tripId = tripForListing(listingId);
    if (!tripId) return "";
    const located = !!context().positionOf(listingId);
    return `<div class="travel-cell">${placesOf(tripId)
      .map(place => lineHtml(tripId, place, listingId, located))
      .join("")}</div>`;
  }

  function sortValue(listingId) {
    const tripId = tripForListing(listingId);
    const place = tripId && placesOf(tripId)[0];
    const entry = place && (tripOf(tripId).times[place.id] || {})[listingId];
    if (!entry || entry.pending) return 1e12;
    if (entry.none) return 1e11;
    return data.settings.showTime || entry.m == null ? entry.s : entry.m;
  }

  function collectJobs() {
    const ctx = context();
    const known = new Set(ctx.trips.map(trip => trip.id));
    const jobs = [];
    Object.keys(data.trips).forEach(tripId => {
      if (!known.has(tripId)) return;
      const trip = data.trips[tripId];
      const listings = ctx.shortlistedIds
        .filter(id => ctx.propertyTrips[id] === tripId)
        .map(id => ({ id, point: ctx.positionOf(id) }))
        .filter(listing => listing.point);
      Store.MODES.forEach(mode => {
        if (mode === "transit") {
          if (ctx.activeTrip && ctx.activeTrip !== tripId) return;
          for (const place of trip.places.filter(p => p.mode === "transit")) {
            const departure = WhereTransitTime.departure(place);
            const sources = listings.filter(source => {
              const entry = trip.times[place.id]?.[source.id];
              const key = WhereTransitTime.key(source.point, place, departure);
              return !entry || entry.routeKey !== key || (entry.pending ? entry.retryAt <= Date.now() : entry.expiresAt <= Date.now());
            });
            if (sources.length) jobs.push({ tripId, mode, sources, targets: [{ ...place, key: signature(place), departure }] });
          }
          return;
        }
        const missing = (place, listing) => !(trip.times[place.id] || {})[listing.id] && willRetry(tripId, place, listing.id);
        const targets = trip.places.filter(place => place.mode === mode && listings.some(listing => missing(place, listing)));
        const sources = listings.filter(listing => targets.some(place => missing(place, listing)));
        if (targets.length === 0 || sources.length === 0) return;
        jobs.push({ tripId, mode, sources, targets: targets.map(place => ({ id: place.id, key: signature(place), lat: place.lat, lng: place.lng })) });
      });
    });
    return jobs;
  }

  async function runTransitJob(job, offset) {
    const target = job.targets[0];
    let blocked = null;
    for (let start = 0; start < job.sources.length; start += 4) {
      const sources = job.sources.slice(start, start + 4);
      const routes = sources.map(source => ({ from: source.point, to: { lat: target.lat, lng: target.lng }, departure: target.departure }));
      const trip = tripOf(job.tripId);
      const place = trip?.places.find(p => p.id === target.id);
      if (!place || signature(place) !== target.key) { rerun = true; break; }
      let cells;
      if (blocked) cells = sources.map(() => blocked);
      else {
        try { cells = (await chrome.runtime.sendMessage({ action: "wbbTransitBatch", routes })).cells; } catch {}
      }
      const live = tripOf(job.tripId);
      const current = live?.places.find(p => p.id === target.id);
      if (!current || signature(current) !== target.key) { rerun = true; break; }
      const ctx = context();
      sources.forEach((source, i) => {
        const point = ctx.positionOf(source.id);
        if (ctx.propertyTrips[source.id] !== job.tripId || !ctx.shortlistedIds.includes(source.id) || !point || WhereTransitTime.coordinates(point) !== WhereTransitTime.coordinates(source.point)) return;
        const cell = cells?.[i] || { pending: true, retryAt: Date.now() + 300000, reason: "Connection interrupted", p: "transitous" };
        if (cell.pending) blocked = cell;
        live.times[target.id][source.id] = { ...cell, routeKey: WhereTransitTime.key(point, current, target.departure) };
      });
      await persist();
      progress = { ...progress, done: offset + start + sources.length };
      notify("times");
    }
    return false;
  }

  async function runJob(job, offset) {
    if (job.mode === "transit") return runTransitJob(job, offset);
    const cells = await Routing.matrix(
      job.mode,
      job.sources.map(source => source.point),
      job.targets,
      done => {
        progress = Object.assign({}, progress, { done: offset + done });
        notify("status");
      }
    );
    const trip = tripOf(job.tripId);
    if (!trip) return false;
    const ctx = context();
    const at = new Date().toISOString();
    let changed = false;
    job.targets.forEach((target, j) => {
      const place = trip.places.find(item => item.id === target.id);
      if (!place || signature(place) !== target.key) {
        rerun = true;
        return;
      }
      const times = trip.times[place.id] || (trip.times[place.id] = {});
      job.sources.forEach((source, i) => {
        if (times[source.id]) return;
        const current = ctx.positionOf(source.id);
        if (!current || current.lat !== source.point.lat || current.lng !== source.point.lng) {
          rerun = true;
          return;
        }
        const cell = cells[i][j];
        if (cell) {
          times[source.id] = Object.assign({ at }, cell);
          changed = true;
        } else {
          failed.set(failKey(job.tripId, place, source.id), Date.now());
        }
      });
    });
    return changed;
  }

  async function compute() {
    if (computing) {
      rerun = true;
      return;
    }
    computing = true;
    let worked = false;
    try {
      let rounds = 0;
      do {
        rerun = false;
        const jobs = collectJobs();
        if (jobs.length === 0) break;
        worked = true;
        progress = { active: true, done: 0, total: jobs.reduce((sum, job) => sum + job.sources.length, 0) };
        notify("status");
        let offset = 0;
        for (const job of jobs) {
          const changed = await runJob(job, offset);
          offset += job.sources.length;
          if (changed) await persist();
          notify("times");
        }
      } while (rerun && ++rounds < MAX_ROUNDS);
    } catch (e) {
    } finally {
      computing = false;
      progress = { active: false, done: 0, total: 0 };
      if (worked) notify("times");
      clearTimeout(retryTimer);
      const pending = Object.values(data.trips).flatMap(trip => Object.values(trip.times).flatMap(times => Object.values(times))).filter(entry => entry.pending);
      const waits = pending.map(entry => Math.max(1000, entry.retryAt - Date.now() + 1000));
      if (failed.size) waits.push(RETRY_AFTER_MS + 2000);
      if (waits.length) retryTimer = setTimeout(ensure, Math.min(2147483647, ...waits));
    }
  }

  function ensure() {
    clearTimeout(ensureTimer);
    ensureTimer = setTimeout(compute, ENSURE_DELAY_MS);
  }

  async function commit(kind) {
    await persist();
    notify(kind);
    if (kind === "places") ensure();
  }

  function addPlace(tripId, place) {
    const trip = ensureTrip(tripId);
    if (trip.places.length >= Store.MAX_PLACES) return Promise.resolve();
    const id = Store.newPlaceId();
    trip.places.push({ id, name: place.name, lat: place.lat, lng: place.lng, mode: place.mode, day: place.day ?? 6, time: place.time || "13:00", zone: place.zone || "", address: place.address || "" });
    trip.times[id] = {};
    return commit("places");
  }

  function updatePlace(tripId, placeId, patch) {
    const trip = tripOf(tripId);
    const place = trip && trip.places.find(item => item.id === placeId);
    if (!place) return Promise.resolve();
    const before = signature(place);
    Object.assign(place, patch);
    if (signature(place) === before) return commit("names");
    trip.times[placeId] = {};
    return commit("places");
  }

  function removePlace(tripId, placeId) {
    const trip = tripOf(tripId);
    if (!trip) return Promise.resolve();
    trip.places = trip.places.filter(place => place.id !== placeId);
    delete trip.times[placeId];
    return commit("places");
  }

  function reorderPlaces(tripId, orderedIds) {
    const trip = tripOf(tripId);
    if (!trip) return Promise.resolve();
    const rank = new Map(orderedIds.map((id, index) => [id, index]));
    trip.places.sort((a, b) => (rank.has(a.id) ? rank.get(a.id) : 99) - (rank.has(b.id) ? rank.get(b.id) : 99));
    return commit("places");
  }

  function setSettings(patch) {
    Object.assign(data.settings, patch);
    return commit("settings");
  }

  async function invalidateListing(listingId) {
    let changed = false;
    Object.values(data.trips).forEach(trip =>
      Object.values(trip.times).forEach(times => {
        if (times[listingId]) {
          delete times[listingId];
          changed = true;
        }
      })
    );
    Array.from(failed.keys()).forEach(key => {
      if (key.endsWith(`|${listingId}`)) failed.delete(key);
    });
    if (changed) {
      await persist();
      notify("times");
    }
    ensure();
  }

  function retry() {
    failed.clear();
    notify("times");
    ensure();
  }

  function hasUnavailable(tripId) {
    const ctx = context();
    const trip = tripOf(tripId);
    if (!trip) return false;
    return ctx.shortlistedIds.some(id => ctx.propertyTrips[id] === tripId && ctx.positionOf(id) && trip.places.some(place => !(trip.times[place.id] || {})[id] && !willRetry(tripId, place, id)));
  }

  const GUIDE_KEY = "whereBnbTripGuideViews";
  const GUIDE_LIMIT = 5;
  const TRIP_PLACEHOLDER = "e.g. New York, Bali, Honeymoon...";

  function guideViews() {
    try {
      return Number(localStorage.getItem(GUIDE_KEY)) || 0;
    } catch (e) {
      return GUIDE_LIMIT;
    }
  }

  function countGuideView() {
    try {
      localStorage.setItem(GUIDE_KEY, String(guideViews() + 1));
    } catch (e) {}
  }

  const countText = (count, one, many) => `${count} ${count === 1 ? one : many}`;

  const HOWTO_ART = `
    <svg class="wt-howto-art" viewBox="0 0 320 172" role="img" aria-label="Hold Ctrl or Shift and click rows in the table, then choose Add to trip in the bar at the bottom">
      <rect x="6" y="6" width="200" height="126" rx="9" class="wt-art-card"/>
      <text x="18" y="21" class="wt-art-head">#</text>
      <text x="46" y="21" class="wt-art-head">PROPERTY</text>
      <text x="158" y="21" class="wt-art-head">PRICE</text>
      <line x1="6" y1="27" x2="206" y2="27" class="wt-art-line"/>
      <g class="wt-art-row"><rect x="11" y="32" width="190" height="21" rx="5" class="wt-art-row-bg"/><rect x="17" y="37" width="20" height="11" rx="5.5" class="wt-art-num"/><text x="27" y="45.5" class="wt-art-num-text">1</text><rect x="45" y="36" width="28" height="13" rx="3" class="wt-art-thumb"/><rect x="79" y="38" width="54" height="4" rx="2" class="wt-art-text"/><rect x="79" y="45" width="34" height="3.5" rx="1.75" class="wt-art-text-light"/><rect x="158" y="40" width="30" height="5" rx="2.5" class="wt-art-price"/></g>
      <g class="wt-art-row wt-art-selected wt-art-sel-1"><rect x="11" y="56" width="190" height="21" rx="5" class="wt-art-row-bg"/><rect x="11" y="56" width="3" height="21" rx="1.5" class="wt-art-accent"/><rect x="17" y="61" width="20" height="11" rx="5.5" class="wt-art-num"/><text x="27" y="69.5" class="wt-art-num-text">2</text><rect x="45" y="60" width="28" height="13" rx="3" class="wt-art-thumb"/><rect x="79" y="62" width="60" height="4" rx="2" class="wt-art-text"/><rect x="79" y="69" width="40" height="3.5" rx="1.75" class="wt-art-text-light"/><rect x="158" y="64" width="26" height="5" rx="2.5" class="wt-art-price"/></g>
      <g class="wt-art-row"><rect x="11" y="80" width="190" height="21" rx="5" class="wt-art-row-bg"/><rect x="17" y="85" width="20" height="11" rx="5.5" class="wt-art-num"/><text x="27" y="93.5" class="wt-art-num-text">3</text><rect x="45" y="84" width="28" height="13" rx="3" class="wt-art-thumb"/><rect x="79" y="86" width="48" height="4" rx="2" class="wt-art-text"/><rect x="79" y="93" width="30" height="3.5" rx="1.75" class="wt-art-text-light"/><rect x="158" y="88" width="32" height="5" rx="2.5" class="wt-art-price"/></g>
      <g class="wt-art-row wt-art-selected wt-art-sel-2"><rect x="11" y="104" width="190" height="21" rx="5" class="wt-art-row-bg"/><rect x="11" y="104" width="3" height="21" rx="1.5" class="wt-art-accent"/><rect x="17" y="109" width="20" height="11" rx="5.5" class="wt-art-num"/><text x="27" y="117.5" class="wt-art-num-text">4</text><rect x="45" y="108" width="28" height="13" rx="3" class="wt-art-thumb"/><rect x="79" y="110" width="58" height="4" rx="2" class="wt-art-text"/><rect x="79" y="117" width="36" height="3.5" rx="1.75" class="wt-art-text-light"/><rect x="158" y="112" width="28" height="5" rx="2.5" class="wt-art-price"/></g>
      <circle cx="124" cy="115" r="7" class="wt-art-ripple"/>
      <path d="M124 109 L124 123 L127.6 119.8 L130.2 125.4 L132.4 124.4 L129.9 118.9 L134.6 118.9 Z" class="wt-art-cursor"/>
      <g transform="translate(222 10)">
        <rect width="42" height="24" rx="5" class="wt-art-key wt-art-key-ctrl"/>
        <text x="21" y="16" class="wt-art-key-text">Ctrl</text>
        <text x="52" y="16.5" class="wt-art-plus">+</text>
        <path d="M66 4 L66 18 L69.6 14.8 L72.2 20.4 L74.4 19.4 L71.9 13.9 L76.6 13.9 Z" class="wt-art-cursor-small"/>
        <text x="84" y="16" class="wt-art-key-caption">click</text>
      </g>
      <g transform="translate(222 40)">
        <rect width="42" height="24" rx="5" class="wt-art-key wt-art-key-shift"/>
        <text x="21" y="16" class="wt-art-key-text">Shift</text>
        <text x="52" y="16.5" class="wt-art-plus">+</text>
        <path d="M66 4 L66 18 L69.6 14.8 L72.2 20.4 L74.4 19.4 L71.9 13.9 L76.6 13.9 Z" class="wt-art-cursor-small"/>
        <text x="84" y="16" class="wt-art-key-caption">range</text>
      </g>
      <g transform="translate(226 78)">
        <rect width="88" height="56" rx="8" class="wt-art-menu"/>
        <text x="9" y="14" class="wt-art-menu-title">ADD TO TRIP</text>
        <rect x="5" y="20" width="78" height="15" rx="4" class="wt-art-menu-active"/>
        <text x="11" y="30.5" class="wt-art-menu-item">Bali</text>
        <path d="M70 27.5 l2.6 2.6 l5 -5.2" class="wt-art-check"/>
        <text x="11" y="48" class="wt-art-menu-item wt-art-muted">New York</text>
      </g>
      <path d="M226 158 C 262 158, 270 150, 270 138" class="wt-art-arrow"/>
      <path d="M266.5 141.5 L270 136 L273.5 141.5" class="wt-art-arrow wt-art-arrow-head"/>
      <g transform="translate(30 146)" class="wt-art-bar">
        <rect width="192" height="22" rx="11" class="wt-art-bar-bg"/>
        <circle cx="13" cy="11" r="7.5" class="wt-art-bar-count"/>
        <text x="13" y="14.2" class="wt-art-bar-count-text">2</text>
        <text x="26" y="14.6" class="wt-art-bar-label">selected</text>
        <rect x="88" y="3" width="98" height="16" rx="8" class="wt-art-bar-btn"/>
        <text x="137" y="14.2" class="wt-art-bar-btn-text">Add to trip</text>
      </g>
    </svg>`;

  function whyHtml() {
    return `
      <div class="wt-guide">
        <div class="wt-guide-title">${ICON.info}<span>Why do travel times need a trip?</span></div>
        <p>Each trip has its own places, and travel times are only calculated between the properties and the places of the same trip. A drive from a villa in Bali to JFK Airport would make no sense, so give every destination its own trip.</p>
      </div>`;
  }

  function howtoHtml(withTitle) {
    return `
      <div class="wt-howto">
        ${withTitle ? `<div class="wt-guide-title">${ICON.cursor}<span>How to add properties to a trip</span></div>` : ""}
        ${HOWTO_ART}
        <ol class="wt-steps">
          <li>Close the map. In the table, hold <kbd>Ctrl</kbd> (<kbd>Cmd</kbd> on a Mac) and click the rows you want.</li>
          <li>Hold <kbd>Shift</kbd> and click a second row to select every row in between.</li>
          <li>Click <b>Add to trip</b> in the bar at the bottom and choose the trip.</li>
        </ol>
      </div>`;
  }

  function createPlaceLayer(map, getTripId, hooks) {
    const markers = new Map();
    let card = null;
    let lastDragEnd = 0;

    const placeById = id => placesOf(getTripId()).find(place => place.id === id) || null;
    const canDrag = placeId => (hooks.draggable && hooks.draggable()) || (!!card && card.editing && card.placeId === placeId);
    const markerHtml = place => `<span class="wt-marker-dot">${Store.ICONS[place.mode]}</span><span class="wt-marker-label">${escapeHtml(place.name)}</span>`;

    function sync() {
      const places = placesOf(getTripId());
      const ids = new Set(places.map(place => place.id));
      markers.forEach((marker, id) => {
        if (ids.has(id)) return;
        marker.remove();
        markers.delete(id);
      });
      places.forEach(place => {
        let marker = markers.get(place.id);
        if (!marker) {
          const placeId = place.id;
          const el = document.createElement("div");
          el.className = "wt-marker";
          el.tabIndex = 0;
          el.setAttribute("role", "button");
          marker = new maplibregl.Marker({ element: el, anchor: "left", offset: MARKER_OFFSET, draggable: false }).setLngLat([place.lng, place.lat]).addTo(map);
          marker.on("dragstart", () => el.classList.add("is-dragging"));
          marker.on("dragend", () => {
            el.classList.remove("is-dragging");
            lastDragEnd = Date.now();
            const point = marker.getLngLat();
            if (card && card.editing && card.placeId === placeId) {
              card.pending = { lat: point.lat, lng: point.lng };
              card.popup.setLngLat([point.lng, point.lat]);
              renderCard();
              return;
            }
            updatePlace(getTripId(), placeId, { lat: point.lat, lng: point.lng, address: "" });
          });
          el.addEventListener("click", event => {
            event.stopPropagation();
            if (Date.now() - lastDragEnd < 350) return;
            openCard(placeId, true);
          });
          el.addEventListener("keydown", event => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            openCard(placeId, true);
          });
          markers.set(place.id, marker);
        }
        const el = marker.getElement();
        const active = !!card && card.placeId === place.id;
        el.innerHTML = markerHtml(place);
        el.classList.toggle("is-active", active);
        el.title = `${place.name} (${modeWord(place.mode)}). Click to edit.${canDrag(place.id) ? " Drag to move." : ""}`;
        el.setAttribute("aria-label", `${place.name}, ${modeWord(place.mode)}. Edit this location.`);
        if (!(active && card.pending)) marker.setLngLat([place.lng, place.lat]);
        marker.setDraggable(!!canDrag(place.id));
      });
    }

    function cardHead(icon, title) {
      return `
        <div class="wt-card-head">
          <span class="wt-card-icon">${icon}</span>
          <span class="wt-card-name">${escapeHtml(title)}</span>
          <button type="button" class="wt-card-x" data-card="close" aria-label="Close" title="Close">${ICON.close}</button>
        </div>`;
    }

    const confirmHtml = `<span class="wt-card-confirm">Remove this location?</span><button type="button" class="wt-btn wt-btn-sm wt-btn-danger" data-card="confirm-remove">Remove</button><button type="button" class="wt-btn wt-btn-sm" data-card="cancel-remove">Keep</button>`;

    function renderCard() {
      if (!card) return;
      const place = placeById(card.placeId);
      if (!place) {
        closeCard();
        return;
      }
      const el = card.el;
      const modeButton = mode => `<button type="button" role="radio" data-card-mode="${mode}" class="${card.mode === mode ? "active" : ""}" aria-checked="${card.mode === mode}">${Store.ICONS[mode]}<span>${Store.MODE_LABELS[mode]}</span></button>`;
      const moved = !!card.pending;
      el.innerHTML = `
        ${cardHead(Store.ICONS[card.mode] || ICON.pin, "Edit location")}
        <div class="wt-card-body wt-card-form">
          <label class="wt-field"><span class="wt-field-label">Name</span><input type="text" class="wt-input wt-card-input" maxlength="40" spellcheck="false" placeholder="For example: Office, Ski lift, Beach"></label>
          <div class="wt-field"><span class="wt-field-label">How do you get there?</span><div class="wt-segment wt-segment-full" role="radiogroup" aria-label="How do you get there?">${Store.MODES.map(modeButton).join("")}</div></div>
          ${scheduleFields(card)}
          <div class="wt-card-move${moved ? " is-moved" : ""}">
            <span class="wt-card-move-icon">${ICON.pin}</span>
            <span class="wt-card-move-text">${moved ? "<strong>New position set.</strong> Save to update the travel times." : "<strong>Wrong spot?</strong> Drag the pin on the map to move this location."}</span>
          </div>
        </div>
        <div class="wt-card-foot">${
          card.confirmRemove
            ? confirmHtml
            : `<button type="button" class="wt-btn wt-btn-sm wt-btn-icon-only is-danger" data-card="remove" title="Remove this location" aria-label="Remove this location">${ICON.trash}</button><span class="wt-card-spacer"></span><button type="button" class="wt-btn wt-btn-sm" data-card="cancel">Cancel</button><button type="button" class="wt-btn wt-btn-sm wt-btn-primary" data-card="save">Save</button>`
        }</div>`;
      const input = el.querySelector(".wt-card-input");
      input.value = card.name;
      if (card.popup && card.popup.isOpen()) card.popup._update();
    }

    function focusName() {
      if (!card) return;
      const input = card.el.querySelector(".wt-card-input");
      if (!input) return;
      setTimeout(() => {
        input.focus({ preventScroll: true });
        input.select();
      }, 30);
    }

    function startEdit() {
      const place = card && placeById(card.placeId);
      if (!place) return;
      Object.assign(card, { editing: true, name: place.name, mode: place.mode, day: place.day, time: place.time, pending: null, confirmRemove: false });
      renderCard();
      sync();
      focusName();
    }

    function cancelEdit() {
      if (!card) return;
      closeCard();
    }

    async function saveEdit() {
      const place = card && placeById(card.placeId);
      if (!place) return;
      const input = card.el.querySelector(".wt-card-input");
      const name = String((input && input.value) || "").trim().slice(0, 40) || place.name;
      const patch = { name, mode: card.mode, ...readSchedule(card.el) };
      if (card.pending) Object.assign(patch, { lat: card.pending.lat, lng: card.pending.lng, address: "" });
      closeCard();
      await updatePlace(getTripId(), place.id, patch);
    }

    function onCardClick(event) {
      if (!card) return;
      const control = event.target instanceof Element && event.target.closest("[data-card], [data-card-mode], [data-listing]");
      if (!control) return;
      if (control.dataset.cardMode) {
        const input = card.el.querySelector(".wt-card-input");
        if (input) card.name = input.value;
        Object.assign(card, readSchedule(card.el));
        card.mode = control.dataset.cardMode;
        renderCard();
        return;
      }
      if (control.dataset.listing) {
        if (!hooks.onFocusListing) return;
        const listingId = control.dataset.listing;
        closeCard();
        hooks.onFocusListing(listingId);
        return;
      }
      switch (control.dataset.card) {
        case "close":
          closeCard();
          break;
        case "edit":
          startEdit();
          break;
        case "cancel":
          cancelEdit();
          break;
        case "save":
          saveEdit();
          break;
        case "remove":
          if (card.editing) {
            const input = card.el.querySelector(".wt-card-input");
            if (input) card.name = input.value;
          }
          card.confirmRemove = true;
          renderCard();
          break;
        case "cancel-remove":
          card.confirmRemove = false;
          renderCard();
          break;
        case "confirm-remove": {
          const placeId = card.placeId;
          closeCard();
          removePlace(getTripId(), placeId);
          break;
        }
        default:
          break;
      }
    }

    function onCardKey(event) {
      if (!card || !card.editing) return;
      if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
        event.preventDefault();
        saveEdit();
      }
    }

    function onCardInput(event) {
      if (card && event.target instanceof HTMLInputElement && event.target.classList.contains("wt-card-input")) card.name = event.target.value;
    }

    function openCard(placeId, edit) {
      const place = placeById(placeId);
      if (!place) return;
      if (card && card.placeId === placeId) {
        if (edit && !card.editing) startEdit();
        return;
      }
      closeCard();
      const el = document.createElement("div");
      el.className = "wt-card";
      el.addEventListener("click", onCardClick);
      el.addEventListener("keydown", onCardKey);
      el.addEventListener("input", onCardInput);
      ["mousedown", "dblclick", "wheel"].forEach(type => el.addEventListener(type, event => event.stopPropagation()));
      const rawPopup = new maplibregl.Popup({ offset: 22, closeButton: false, closeOnClick: true, maxWidth: "340px", className: "wt-popup", focusAfterOpen: false });
      const popup = window.WhereMapKit && typeof window.WhereMapKit.crispPopup === "function" ? window.WhereMapKit.crispPopup(rawPopup, map) : rawPopup;
      card = { popup, placeId, el, editing: false, name: place.name, mode: place.mode, day: place.day, time: place.time, pending: null, confirmRemove: false };
      renderCard();
      popup.setLngLat([place.lng, place.lat]).setDOMContent(el).addTo(map);
      popup.on("close", () => {
        if (!card || card.popup !== popup) return;
        card = null;
        sync();
        if (hooks.onCardClose) hooks.onCardClose(placeId);
      });
      sync();
      if (hooks.onCardOpen) hooks.onCardOpen(placeId);
      if (edit) startEdit();
    }

    function closeCard() {
      if (!card) return;
      const popup = card.popup;
      card = null;
      popup.remove();
      sync();
    }

    function refresh(kind) {
      if (kind === "places" || kind === "names") sync();
      if (!card) return;
      if (!placeById(card.placeId)) {
        closeCard();
        return;
      }
    }

    function handleEscape() {
      if (!card) return false;
      if (card.confirmRemove) {
        card.confirmRemove = false;
        renderCard();
      } else if (card.editing) {
        cancelEdit();
      } else {
        closeCard();
      }
      return true;
    }

    function destroy() {
      closeCard();
      markers.forEach(marker => marker.remove());
      markers.clear();
    }

    return {
      sync,
      refresh,
      openCard,
      closeCard,
      handleEscape,
      destroy,
      isOpen: () => !!card,
      activeId: () => (card ? card.placeId : null),
      points: () => placesOf(getTripId()).map(place => ({ lat: place.lat, lng: place.lng }))
    };
  }

  function attachPlaces(options) {
    const { map, tripId, labelFor } = options || {};
    const inert = { destroy() {}, points: () => [], handleEscape: () => false, count: () => 0, isCardOpen: () => false };
    if (!map || !tripId || !window.maplibregl || !tripOf(tripId)) return inert;
    const layer = createPlaceLayer(map, () => tripId, { draggable: () => false, labelFor });
    const listener = kind => {
      if (kind !== "status") layer.refresh(kind);
    };
    listeners.add(listener);
    layer.sync();
    return {
      destroy() {
        listeners.delete(listener);
        layer.destroy();
      },
      points: () => layer.points(),
      handleEscape: () => layer.handleEscape(),
      count: () => placesOf(tripId).length,
      isCardOpen: () => layer.isOpen()
    };
  }

  function attachToMap(options) {
    const { map, mapEl, button, center } = options;
    const tripId = options.tripId || null;
    const tripName = options.tripName || "";
    const tripsList = Array.isArray(options.trips) ? options.trips : [];
    const inert = { destroy() {}, handleEscape: () => false, open() {}, points: () => [] };
    if (!button) return inert;
    if (!map || !window.maplibregl) {
      button.disabled = true;
      return inert;
    }
    button.disabled = false;
    button.title = tripId
      ? "Add the places you want to be close to and see the travel time from every property"
      : "Choose or create a trip, then add the places you want to be close to, such as the beach or the airport";

    let panel = null;
    let panelMode = null;
    let refs = null;
    let draft = null;
    let draftMarker = null;
    let picking = false;
    let mode = "drive";
    let dragging = null;
    let created = null;
    let busy = false;

    const layer = tripId
      ? createPlaceLayer(map, () => tripId, {
          draggable: () => panelMode === "trip",
          labelFor: options.labelFor,
          onFocusListing: options.onFocusListing,
          onCardOpen: placeId => highlightRow(placeId, true),
          onCardClose: placeId => highlightRow(placeId, false)
        })
      : null;

    function highlightRow(placeId, on) {
      if (!refs || !refs.list) return;
      refs.list.querySelectorAll(".wt-row").forEach(row => row.classList.toggle("is-focus", on && row.dataset.id === placeId));
      const row = on && refs.list.querySelector(`.wt-row[data-id="${CSS.escape(placeId)}"]`);
      if (row) row.scrollIntoView({ block: "nearest" });
    }

    function setPicking(value) {
      picking = value;
      map.getCanvas().style.cursor = picking ? "crosshair" : "";
      if (refs && refs.pick) {
        refs.pick.classList.toggle("active", picking);
        refs.pick.lastElementChild.textContent = picking ? "Click the map to set the point" : "Pick on the map";
      }
    }

    function setDraft(next, fly) {
      draft = next;
      if (draftMarker) {
        draftMarker.remove();
        draftMarker = null;
      }
      if (draft) {
        const el = document.createElement("div");
        el.className = "wt-marker is-draft";
        el.innerHTML = `<span class="wt-marker-dot">${ICON.pin}</span><span class="wt-marker-label">New place</span>`;
        el.title = "Drag to adjust the position";
        draftMarker = new maplibregl.Marker({ element: el, anchor: "left", offset: MARKER_OFFSET, draggable: true }).setLngLat([draft.lng, draft.lat]).addTo(map);
        draftMarker.on("dragend", () => {
          const point = draftMarker.getLngLat();
          draft = { lat: point.lat, lng: point.lng, label: "Point picked on the map", name: draft.name || "" };
          renderDraft();
        });
        if (fly) map.flyTo({ center: [draft.lng, draft.lat], zoom: Math.max(map.getZoom(), 12), duration: 800 });
      }
      renderDraft();
    }

    function renderDraft() {
      if (!refs || !refs.point) return;
      const full = placesOf(tripId).length >= Store.MAX_PLACES;
      refs.point.textContent = full
        ? `A trip can have up to ${Store.MAX_PLACES} places. Remove one to add another.`
        : draft
          ? `${draft.label} (${draft.lat.toFixed(5)}, ${draft.lng.toFixed(5)})`
          : "Search for a place or pick a point on the map.";
      refs.point.classList.toggle("is-set", !!draft && !full);
      refs.add.disabled = !draft || full;
    }

    function renderList() {
      if (!refs || !refs.list) return;
      const places = placesOf(tripId);
      const active = layer ? layer.activeId() : null;
      refs.list.innerHTML = places
        .map(
          (place, index) => `
        <div class="wt-row${place.id === active ? " is-focus" : ""}" data-id="${escapeHtml(place.id)}">
          <span class="wt-grip" draggable="true" title="Drag to reorder">${ICON.grip}</span>
          <button type="button" class="wt-mode-btn" data-action="mode" title="${Store.MODE_LABELS[place.mode]}. Click to change travel mode." aria-label="Change ${Store.MODE_LABELS[place.mode]} travel mode">${Store.ICONS[place.mode]}</button>
          <input type="text" class="wt-row-name" value="${escapeHtml(place.name)}" maxlength="40" spellcheck="false" aria-label="Name of the place" title="Click to rename">
          <button type="button" class="wt-row-btn" data-action="locate" title="Show on the map" aria-label="Show on the map">${ICON.target}</button>
          <button type="button" class="wt-row-btn" data-action="up" ${index === 0 ? "disabled" : ""} title="Move up" aria-label="Move up">${ICON.up}</button>
          <button type="button" class="wt-row-btn" data-action="down" ${index === places.length - 1 ? "disabled" : ""} title="Move down" aria-label="Move down">${ICON.down}</button>
          <button type="button" class="wt-row-btn is-danger" data-action="remove" title="Remove this place" aria-label="Remove this place">${ICON.trash}</button>
        </div>`
        )
        .join("");
      refs.empty.hidden = places.length > 0;
      renderDraft();
    }

    function renderSettings() {
      if (!refs || !refs.settings) return;
      refs.settings.querySelectorAll("[data-setting]").forEach(box => {
        box.checked = !!data.settings[box.dataset.setting];
      });
      refs.settings.querySelectorAll("[data-units]").forEach(option => {
        const active = option.dataset.units === data.settings.units;
        option.classList.toggle("active", active);
        option.setAttribute("aria-checked", String(active));
      });
    }

    function renderStatus(message) {
      if (!refs || !refs.status) return;
      if (refs.retry) refs.retry.hidden = true;
      if (message) refs.status.textContent = message;
      else if (panelMode !== "trip") refs.status.textContent = "";
      else if (progress.active) refs.status.textContent = `Calculating travel times (${Math.min(progress.done, progress.total)} of ${progress.total})`;
      else if (hasUnavailable(tripId)) {
        refs.status.textContent = "Some travel times are not available yet.";
        refs.retry.hidden = false;
      } else refs.status.textContent = "";
    }

    function renderMode() {
      if (!refs || !refs.modes) return;
      const schedule = panel.querySelector(".wt-transit-schedule");
      if (schedule) schedule.hidden = mode !== "transit";
      refs.modes.querySelectorAll("[data-mode]").forEach(option => {
        const active = option.dataset.mode === mode;
        option.classList.toggle("active", active);
        option.setAttribute("aria-checked", String(active));
      });
    }

    async function search() {
      const query = refs.query.value.trim();
      if (!query) return;
      refs.results.innerHTML = "";
      refs.searchBtn.disabled = true;
      renderStatus("Searching...");
      try {
        const found = await Routing.geocode(query, center || null);
        if (!refs || !refs.results) return;
        renderStatus(found.length === 0 ? "No place was found. Try a different name or pick the point on the map." : "");
        if (found.length === 1) choose(found[0]);
        else
          found.forEach(item => {
            const option = document.createElement("button");
            option.type = "button";
            option.className = "wt-result";
            option.textContent = item.label;
            option.title = item.label;
            option.addEventListener("click", () => choose(item));
            refs.results.appendChild(option);
          });
      } catch (error) {
        renderStatus("The place search is not available right now. You can still pick the point on the map.");
      } finally {
        if (refs && refs.searchBtn) refs.searchBtn.disabled = false;
      }
    }

    function choose(item) {
      refs.results.innerHTML = "";
      setPicking(false);
      if (!refs.name.value.trim() && item.name) refs.name.value = item.name.slice(0, 40);
      setDraft({ lat: item.lat, lng: item.lng, label: item.label.split(",").slice(0, 3).join(","), name: item.name || "" }, true);
    }

    async function add() {
      if (!draft) return;
      const name = refs.name.value.trim() || draft.name || `Place ${placesOf(tripId).length + 1}`;
      const place = { name: name.slice(0, 40), lat: draft.lat, lng: draft.lng, mode, ...readSchedule(panel), address: draft.label };
      refs.name.value = "";
      refs.query.value = "";
      refs.results.innerHTML = "";
      setPicking(false);
      setDraft(null);
      await addPlace(tripId, place);
    }

    function onListClick(event) {
      const control = event.target instanceof Element && event.target.closest("[data-action]");
      const row = control && control.closest(".wt-row");
      if (!row) return;
      const places = placesOf(tripId);
      const index = places.findIndex(place => place.id === row.dataset.id);
      if (index === -1) return;
      const action = control.dataset.action;
      if (action === "remove") removePlace(tripId, row.dataset.id);
      else if (action === "mode") updatePlace(tripId, row.dataset.id, { mode: Store.MODES[(Store.MODES.indexOf(places[index].mode) + 1) % Store.MODES.length] });
      else if (action === "locate") {
        const place = places[index];
        map.flyTo({ center: [place.lng, place.lat], zoom: Math.max(map.getZoom(), 13), duration: 700 });
        if (layer) layer.openCard(place.id, true);
      } else {
        const target = index + (action === "up" ? -1 : 1);
        if (target < 0 || target >= places.length) return;
        const ids = places.map(place => place.id);
        ids.splice(target, 0, ids.splice(index, 1)[0]);
        reorderPlaces(tripId, ids);
      }
    }

    function onListChange(event) {
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || !input.classList.contains("wt-row-name")) return;
      const row = input.closest(".wt-row");
      const place = placesOf(tripId).find(item => item.id === row.dataset.id);
      if (!place) return;
      const name = input.value.trim().slice(0, 40);
      if (!name) {
        input.value = place.name;
        return;
      }
      if (name !== place.name) updatePlace(tripId, place.id, { name });
    }

    function wireDragging() {
      refs.list.addEventListener("dragstart", event => {
        const grip = event.target instanceof Element && event.target.closest(".wt-grip");
        const row = grip && grip.closest(".wt-row");
        if (!row) return;
        dragging = row;
        row.classList.add("dragging");
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", row.dataset.id);
        event.dataTransfer.setDragImage(row, 12, 16);
      });
      refs.list.addEventListener("dragover", event => {
        if (!dragging) return;
        event.preventDefault();
        const row = event.target instanceof Element && event.target.closest(".wt-row");
        if (!row || row === dragging) return;
        const box = row.getBoundingClientRect();
        refs.list.insertBefore(dragging, event.clientY > box.top + box.height / 2 ? row.nextSibling : row);
      });
      refs.list.addEventListener("drop", event => event.preventDefault());
      refs.list.addEventListener("dragend", () => {
        if (!dragging) return;
        dragging.classList.remove("dragging");
        dragging = null;
        reorderPlaces(
          tripId,
          Array.from(refs.list.querySelectorAll(".wt-row")).map(row => row.dataset.id)
        );
      });
    }

    function panelShell(title, sub, extraHead) {
      return `
        <div class="wt-head">
          <div class="wt-head-text">
            <span class="wt-title">${escapeHtml(title)}</span>
            <span class="wt-sub">${escapeHtml(sub)}</span>
          </div>
          ${extraHead || ""}
          <button type="button" class="wt-icon-btn wt-close-btn" title="Close" aria-label="Close">${ICON.close}</button>
        </div>`;
    }

    function buildTripPanel() {
      const canSwitch = tripsList.length > 1 && typeof options.onSelectTrip === "function";
      panel.innerHTML = `
        ${panelShell(
          "Travel times",
          tripName,
          `${canSwitch ? '<button type="button" class="wt-link-btn wt-switch-btn" title="Plan travel times for a different trip">Change trip</button>' : ""}<button type="button" class="wt-icon-btn wt-settings-btn" title="Choose what the table shows" aria-label="Display settings" aria-expanded="false">${ICON.gear}</button>`
        )}
        <div class="wt-settings" hidden>
          <div class="wt-settings-title">Show in the table</div>
          <div class="wt-settings-row">
            <label class="wt-check"><input type="checkbox" data-setting="showTime"><span>Travel time</span></label>
            <label class="wt-check"><input type="checkbox" data-setting="showDistance"><span>Distance</span></label>
            <div class="wt-segment wt-units" role="radiogroup" aria-label="Distance unit">
              <button type="button" role="radio" data-units="metric" title="Kilometers">km</button>
              <button type="button" role="radio" data-units="imperial" title="Miles">mi</button>
            </div>
          </div>
        </div>
        <div class="wt-body">
          <div class="wt-list"></div>
          <p class="wt-empty">No places yet. Add the beach, the airport or any other place you want to be close to, and every property in this trip shows how far away it is.</p>
          <div class="wt-form">
            <div class="wt-form-title">Add a place</div>
            <input type="text" class="wt-input wt-name" maxlength="40" placeholder="Name, for example Beach or Airport">
            <div class="wt-search-row">
              <input type="text" class="wt-input wt-query" spellcheck="false" placeholder="Address, place or airport code (LAX, JFK)">
              <button type="button" class="wt-btn wt-search-btn">${ICON.search}<span>Search</span></button>
            </div>
            <div class="wt-results"></div>
            <button type="button" class="wt-btn wt-pick-btn">${ICON.pin}<span>Pick on the map</span></button>
            <p class="wt-point"></p>
            <div class="wt-form-row">
              <div class="wt-segment wt-modes" role="radiogroup" aria-label="How you get there">
                <button type="button" role="radio" data-mode="drive">${Store.ICONS.drive}<span>Drive</span></button>
                <button type="button" role="radio" data-mode="walk">${Store.ICONS.walk}<span>Walk</span></button>
                <button type="button" role="radio" data-mode="transit">${Store.ICONS.transit}<span>Transit</span></button>
              </div>
              <button type="button" class="wt-btn wt-btn-primary wt-add-btn" disabled>Add place</button>
            </div>
            ${scheduleFields({ mode, day: 6, time: "13:00" })}
          </div>
        </div>
        <div class="wt-foot">
          <div class="wt-status-row"><span class="wt-status" role="status"></span><button type="button" class="wt-link wt-retry" hidden>Try again</button></div>
          <span class="wt-credit">Routes by OSRM, Valhalla and BRouter. Transit: <a href="https://transitous.org/sources/" target="_blank" rel="noopener">Transitous and its data providers</a>. Search by Nominatim and Photon. <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">&copy; OpenStreetMap contributors</a>.</span>
        </div>`;
      const find = selector => panel.querySelector(selector);
      refs = {
        settings: find(".wt-settings"),
        settingsBtn: find(".wt-settings-btn"),
        list: find(".wt-list"),
        empty: find(".wt-empty"),
        name: find(".wt-name"),
        query: find(".wt-query"),
        searchBtn: find(".wt-search-btn"),
        results: find(".wt-results"),
        pick: find(".wt-pick-btn"),
        point: find(".wt-point"),
        modes: find(".wt-modes"),
        add: find(".wt-add-btn"),
        status: find(".wt-status"),
        retry: find(".wt-retry")
      };
      find(".wt-close-btn").addEventListener("click", closePanel);
      const switchBtn = find(".wt-switch-btn");
      if (switchBtn) switchBtn.addEventListener("click", () => openPanel("chooser"));
      refs.settingsBtn.addEventListener("click", () => {
        refs.settings.hidden = !refs.settings.hidden;
        refs.settingsBtn.classList.toggle("active", !refs.settings.hidden);
        refs.settingsBtn.setAttribute("aria-expanded", String(!refs.settings.hidden));
      });
      refs.settings.addEventListener("change", event => {
        const box = event.target;
        if (!(box instanceof HTMLInputElement) || !box.dataset.setting) return;
        const patch = { [box.dataset.setting]: box.checked };
        const other = box.dataset.setting === "showTime" ? "showDistance" : "showTime";
        if (!box.checked && !data.settings[other]) patch[other] = true;
        setSettings(patch);
      });
      refs.settings.addEventListener("click", event => {
        const option = event.target instanceof Element && event.target.closest("[data-units]");
        if (option) setSettings({ units: option.dataset.units });
      });
      refs.list.addEventListener("click", onListClick);
      refs.list.addEventListener("change", onListChange);
      refs.list.addEventListener("keydown", event => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.target.blur();
      });
      wireDragging();
      refs.searchBtn.addEventListener("click", search);
      refs.query.addEventListener("keydown", event => {
        if (event.key === "Enter") search();
      });
      refs.name.addEventListener("keydown", event => {
        if (event.key === "Enter" && draft) add();
      });
      refs.pick.addEventListener("click", () => setPicking(!picking));
      refs.modes.addEventListener("click", event => {
        const option = event.target instanceof Element && event.target.closest("[data-mode]");
        if (!option) return;
        mode = option.dataset.mode;
        renderMode();
      });
      refs.add.addEventListener("click", add);
      refs.retry.addEventListener("click", retry);
      renderSettings();
      renderList();
      renderMode();
      renderStatus();
    }

    function chooserTrips() {
      return tripsList.map(trip => {
        const places = placesOf(trip.id).length;
        const parts = [trip.count > 0 ? countText(trip.count, "property", "properties") : "No properties yet"];
        if (places > 0) parts.push(countText(places, "place", "places"));
        return { id: trip.id, name: trip.name, meta: parts.join(", "), empty: !(trip.count > 0) };
      });
    }

    function renderChooser() {
      if (!refs || !refs.chooser) return;
      const trips = chooserTrips();
      const hasTrips = trips.length > 0;
      let html = "";
      if (created) {
        const unassigned = Array.isArray(options.unassignedIds) ? options.unassignedIds.length : 0;
        const total = Math.max(Number(options.totalCount) || 0, unassigned);
        html += `
          <div class="wt-created">
            <div class="wt-created-head">
              <span class="wt-created-check">${ICON.check}</span>
              <div class="wt-created-text"><span class="wt-created-title">${escapeHtml(created.name)} is ready</span><span class="wt-created-sub">Add properties to it, then plan the travel times.</span></div>
            </div>
            ${unassigned > 0 ? `<button type="button" class="wt-btn wt-btn-primary wt-btn-block" data-chooser="assign">${unassigned === 1 ? "Add the unassigned property" : `Add all ${unassigned} unassigned properties`} to ${escapeHtml(created.name)}</button>` : ""}
            <button type="button" class="wt-btn wt-btn-block${unassigned > 0 ? "" : " wt-btn-primary"}" data-chooser="unassigned">${unassigned > 0 ? "Take me to the unassigned properties list" : "Show me how to shortlist properties"}</button>
          </div>
          ${total > 0 ? howtoHtml(true) : ""}`;
      } else {
        html += `<p class="wt-lead">${
          hasTrips
            ? "Travel times are planned for one trip at a time. Choose the trip you want to work on:"
            : "Travel times belong to a trip. Create your first trip here, then add the places you want to be close to, such as the beach or the airport."
        }</p>`;
        if (hasTrips) {
          html += `<div class="wt-trip-list">${trips
            .map(
              trip => `<button type="button" class="wt-trip${trip.empty ? " is-empty" : ""}${trip.id === tripId ? " is-current" : ""}" data-trip="${escapeHtml(trip.id)}"><span class="wt-trip-text"><span class="wt-trip-name">${escapeHtml(trip.name)}</span><span class="wt-trip-meta">${escapeHtml(trip.meta)}</span></span>${ICON.chevron}</button>`
            )
            .join("")}</div>
            <div class="wt-divider"><span>or create a new trip</span></div>`;
        }
        html += `
          <form class="wt-new-trip" novalidate>
            <input type="text" class="wt-input wt-new-trip-input" maxlength="60" placeholder="${TRIP_PLACEHOLDER}" aria-label="Name of the new trip" spellcheck="false">
            <button type="submit" class="wt-btn wt-btn-primary">${hasTrips ? "Create" : "Create trip"}</button>
          </form>
          <p class="wt-form-error" hidden></p>`;
        if (refs.showWhy) html += whyHtml();
        html += hasTrips ? `<details class="wt-howto-toggle"><summary>How do I add properties to a trip?</summary>${howtoHtml(false)}</details>` : howtoHtml(true);
      }
      refs.chooser.innerHTML = html;
    }

    function chooserError(text) {
      const el = refs && refs.chooser && refs.chooser.querySelector(".wt-form-error");
      if (!el) return;
      el.textContent = text || "";
      el.hidden = !text;
    }

    async function runBusy(task, message) {
      if (busy) return;
      busy = true;
      if (panel) panel.classList.add("is-busy");
      renderStatus(message || "");
      try {
        await task();
      } catch (error) {
        renderStatus("Something went wrong. Please try again.");
      } finally {
        busy = false;
        if (panel) panel.classList.remove("is-busy");
      }
    }

    function selectTrip(id) {
      if (typeof options.onSelectTrip !== "function") return;
      const trip = tripsList.find(item => item.id === id) || (created && created.id === id ? created : null);
      runBusy(() => options.onSelectTrip(id), trip ? `Opening ${trip.name}...` : "Opening the trip...");
    }

    function onChooserClick(event) {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const tripButton = target.closest("[data-trip]");
      if (tripButton) {
        selectTrip(tripButton.dataset.trip);
        return;
      }
      const action = target.closest("[data-chooser]");
      if (!action || !created) return;
      if (action.dataset.chooser === "assign") {
        const ids = (options.unassignedIds || []).slice();
        runBusy(async () => {
          if (typeof options.onAssign === "function") await options.onAssign(ids, created.id);
          if (typeof options.onSelectTrip === "function") await options.onSelectTrip(created.id);
        }, `Adding ${countText(ids.length, "property", "properties")} to ${created.name}...`);
      } else if (action.dataset.chooser === "unassigned") {
        const tripToShow = created.id;
        const hasUnassigned = Array.isArray(options.unassignedIds) && options.unassignedIds.length > 0;
        if (typeof options.onShowUnassigned === "function") {
          runBusy(() => options.onShowUnassigned(tripToShow), hasUnassigned ? "Opening the unassigned properties..." : "Closing the map...");
        } else {
          selectTrip(tripToShow);
        }
      } else if (action.dataset.chooser === "open") {
        selectTrip(created.id);
      }
    }

    function onChooserSubmit(event) {
      const form = event.target instanceof Element && event.target.closest(".wt-new-trip");
      if (!form) return;
      event.preventDefault();
      const input = form.querySelector(".wt-new-trip-input");
      const name = String(input.value || "").trim();
      if (!name) {
        chooserError("Type a name for the trip, for example the destination.");
        input.focus();
        return;
      }
      if (typeof options.onCreateTrip !== "function") return;
      chooserError("");
      runBusy(async () => {
        const trip = await options.onCreateTrip(name);
        if (!trip) {
          chooserError("The trip could not be created.");
          return;
        }
        if (tripsList.some(item => item.id === trip.id)) {
          await options.onSelectTrip(trip.id);
          return;
        }
        created = { id: trip.id, name: trip.name };
        renderStatus("");
        renderChooser();
      }, "Creating the trip...");
    }

    function buildChooserPanel() {
      panel.classList.add("is-chooser");
      panel.innerHTML = `
        ${panelShell("Travel times", tripId ? "Choose a different trip" : "Choose a trip first")}
        <div class="wt-body wt-chooser"></div>
        <div class="wt-foot wt-foot-compact">
          <div class="wt-status-row"><span class="wt-status" role="status"></span></div>
        </div>`;
      refs = { chooser: panel.querySelector(".wt-chooser"), status: panel.querySelector(".wt-status"), showWhy: false };
      if (!tripId) {
        refs.showWhy = guideViews() < GUIDE_LIMIT;
        countGuideView();
      }
      panel.querySelector(".wt-close-btn").addEventListener("click", closePanel);
      refs.chooser.addEventListener("click", onChooserClick);
      refs.chooser.addEventListener("submit", onChooserSubmit);
      renderChooser();
      const input = refs.chooser.querySelector(".wt-new-trip-input");
      if (input && tripsList.length === 0) setTimeout(() => input.focus({ preventScroll: true }), 60);
    }

    function openPanel(kind) {
      const wanted = kind || (tripId ? "trip" : "chooser");
      if (panel && panelMode === wanted) return;
      if (panel) closePanel();
      panel = document.createElement("div");
      panel.className = "wt-panel";
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-label", "Travel times");
      panelMode = wanted;
      ["mousedown", "dblclick", "wheel", "touchstart"].forEach(type => panel.addEventListener(type, event => event.stopPropagation(), { passive: true }));
      if (wanted === "trip") buildTripPanel();
      else buildChooserPanel();
      mapEl.appendChild(panel);
      button.classList.add("active");
      if (layer) layer.sync();
    }

    function closePanel() {
      if (!panel) return;
      setPicking(false);
      setDraft(null);
      panel.remove();
      panel = null;
      panelMode = null;
      refs = null;
      created = null;
      button.classList.remove("active");
      if (layer) layer.sync();
    }

    const onMapClick = event => {
      if (!picking || !panel || panelMode !== "trip") return;
      setPicking(false);
      setDraft({ lat: event.lngLat.lat, lng: event.lngLat.lng, label: "Point picked on the map", name: "" }, false);
    };

    const listener = kind => {
      if (layer && kind !== "status") layer.refresh(kind);
      if (panelMode === "trip") {
        if (kind === "places") renderList();
        else if (kind === "settings") renderSettings();
        if (kind !== "status" || !refs || !/^Searching|^No place|^The place search/.test(refs.status.textContent)) renderStatus();
      }
    };

    const onButtonClick = () => (panel ? closePanel() : openPanel());

    listeners.add(listener);
    map.on("click", onMapClick);
    button.addEventListener("click", onButtonClick);
    if (layer) layer.sync();

    return {
      destroy() {
        listeners.delete(listener);
        button.removeEventListener("click", onButtonClick);
        button.classList.remove("active");
        try {
          map.off("click", onMapClick);
        } catch (e) {}
        closePanel();
        if (layer) layer.destroy();
      },
      open() {
        openPanel();
      },
      points() {
        return layer ? layer.points() : [];
      },
      handleEscape() {
        if (picking) {
          setPicking(false);
          return true;
        }
        if (layer && layer.handleEscape()) return true;
        if (panel) {
          closePanel();
          return true;
        }
        return false;
      }
    };
  }

  window.WhereTravel = {
    TRIP_PLACEHOLDER,
    init,
    hasPlaces,
    isSortable,
    cellHtml,
    sortValue,
    ensure,
    invalidateListing,
    placesFor: tripId => placesOf(tripId).map(place => Object.assign({}, place)),
    attachToMap,
    attachPlaces
  };
})();
