(function (root) {
  if (root.WhereWbnb) return;

  const FORMAT = "wbnb";
  const VERSION = 1;
  const EXTENSION = ".wbnb";
  const MIME = "application/x-ndjson";
  const SPACE_KEY = "whereBnbSpaceId";
  const KEYS = {
    settings: "airbxbSettings",
    viewer: "airbxbViewerSettings",
    columns: "airbxbColumnConfig",
    shortlisted: "airbxbShortlisted",
    details: "airbxbShortlistDetails",
    notes: "airbxbShortlistComments",
    trips: "airbxbTrips",
    blocked: "airbxbBlocked",
    blockedMeta: "airbxbBlockedMeta",
    seen: "airbxbSeenTimes",
    seenMeta: "airbxbSeenMeta",
    votes: "airbxbVotes"
  };
  const CATEGORIES = ["shortlist", "trips", "hidden", "seen", "settings"];
  const TYPE_CATEGORY = { settings: "settings", trip: "trips", place: "trips", shortlist: "shortlist", vote: "shortlist", hidden: "hidden", seen: "seen" };
  const TYPE_ORDER = ["settings", "trip", "place", "shortlist", "vote", "hidden", "seen"];
  const SETTINGS_ORDER = ["extension", "viewer", "columns", "travel"];

  const History = () => root.WhereHistory;
  const Travel = () => root.WhereTravelStore || null;
  const area = () => (root.chrome && root.chrome.storage && root.chrome.storage.local) || null;
  const read = keys => new Promise(resolve => (area() ? area().get(keys, values => resolve(values || {})) : resolve({})));
  const write = values => new Promise(resolve => (area() ? area().set(values, () => resolve()) : resolve()));
  const obj = value => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
  const arr = value => (Array.isArray(value) ? value : []);
  const msOf = value => History().toMs(value);
  const iso = ms => (ms ? new Date(ms).toISOString() : null);

  function appVersion() {
    try {
      return root.chrome.runtime.getManifest().version;
    } catch (e) {
      return "";
    }
  }

  function randomHex(bytes) {
    const values = new Uint8Array(bytes);
    if (root.crypto && root.crypto.getRandomValues) root.crypto.getRandomValues(values);
    else values.forEach((_, index) => (values[index] = Math.floor(Math.random() * 256)));
    return Array.from(values, value => value.toString(16).padStart(2, "0")).join("");
  }

  async function ensureSpaceId() {
    const stored = await read([SPACE_KEY]);
    if (stored[SPACE_KEY]) return stored[SPACE_KEY];
    const id = `wbs-${randomHex(8)}`;
    await write({ [SPACE_KEY]: id });
    return id;
  }

  function tripCreatedAt(tripId) {
    const match = String(tripId || "").match(/^trip_(\d{12,13})/);
    return match ? Number(match[1]) : null;
  }

  const detailsUpdatedAt = details => (details ? Math.max(msOf(details.updatedAt) || 0, msOf(details.lastRetrievedAt) || 0, msOf(details.addedAt) || 0) || null : null);

  function normalizeTrips(raw) {
    const value = obj(raw);
    return {
      trips: arr(value.trips).filter(trip => trip && trip.id && trip.name),
      propertyTrips: obj(value.propertyTrips),
      activeTrip: value.activeTrip || null
    };
  }

  async function snapshot() {
    const stored = await read(Object.values(KEYS));
    const store = Travel();
    const travel = store ? await store.load() : { version: 1, settings: {}, trips: {} };
    const clientId = store ? await store.clientId() : "";
    const spaceId = await ensureSpaceId();
    return {
      settings: stored[KEYS.settings] && typeof stored[KEYS.settings] === "object" ? stored[KEYS.settings] : null,
      viewer: stored[KEYS.viewer] && typeof stored[KEYS.viewer] === "object" ? stored[KEYS.viewer] : null,
      columns: Array.isArray(stored[KEYS.columns]) ? stored[KEYS.columns] : null,
      shortlisted: arr(stored[KEYS.shortlisted]).slice(),
      details: Object.assign({}, obj(stored[KEYS.details])),
      notes: Object.assign({}, obj(stored[KEYS.notes])),
      trips: normalizeTrips(stored[KEYS.trips]),
      travel,
      blocked: arr(stored[KEYS.blocked]).slice(),
      blockedMeta: Object.assign({}, obj(stored[KEYS.blockedMeta])),
      seen: Object.assign({}, obj(stored[KEYS.seen])),
      seenMeta: Object.assign({}, obj(stored[KEYS.seenMeta])),
      votes: Object.assign({}, obj(stored[KEYS.votes])),
      clientId,
      spaceId
    };
  }

  function localCounts(snap) {
    const known = new Set(snap.trips.trips.map(trip => trip.id));
    const places = Object.keys(snap.travel.trips || {})
      .filter(id => known.has(id))
      .reduce((sum, id) => sum + snap.travel.trips[id].places.length, 0);
    return {
      shortlist: snap.shortlisted.length,
      trips: snap.trips.trips.length,
      places,
      hidden: snap.blocked.length,
      seen: Object.keys(snap.seen).filter(id => Number(snap.seen[id]) > 0).length,
      settings: [snap.settings, snap.viewer, snap.columns].filter(Boolean).length + 1
    };
  }

  function sortRecords(records) {
    const rank = record => TYPE_ORDER.indexOf(record.type);
    const settingsRank = record => (record.type === "settings" ? SETTINGS_ORDER.indexOf(record.id) : 0);
    return records.sort((a, b) => rank(a) - rank(b) || settingsRank(a) - settingsRank(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  function buildRecords(snap, options) {
    const opts = options || {};
    const include = Object.assign({ shortlist: true, trips: true, hidden: true, seen: true, settings: true }, opts.include);
    const H = History();
    const now = Date.now();
    const by = snap.clientId || "";
    const records = [];
    const push = (type, id, updatedAt, data) => records.push({ type, id: String(id), updatedAt: iso(updatedAt || now), by, data });
    const listingFilter = Array.isArray(opts.listingIds) ? new Set(opts.listingIds) : null;
    const tripFilter = Array.isArray(opts.tripIds) ? new Set(opts.tripIds) : null;
    const withNotes = opts.notes !== false;
    const tripNames = new Map(snap.trips.trips.map(trip => [trip.id, trip.name]));

    if (include.settings) {
      if (snap.settings) push("settings", "extension", null, snap.settings);
      if (snap.viewer) push("settings", "viewer", null, snap.viewer);
      if (snap.columns) push("settings", "columns", null, { columns: snap.columns });
      push("settings", "travel", null, Object.assign({}, snap.travel.settings));
    }

    if (include.trips) {
      snap.trips.trips.forEach((trip, order) => {
        if (tripFilter && !tripFilter.has(trip.id)) return;
        push("trip", trip.id, msOf(trip.updatedAt) || tripCreatedAt(trip.id), { name: trip.name, order });
      });
      Object.keys(snap.travel.trips || {}).forEach(tripId => {
        if (!tripNames.has(tripId) || (tripFilter && !tripFilter.has(tripId))) return;
        const trip = snap.travel.trips[tripId];
        trip.places.forEach((place, order) => {
          const source = trip.times[place.id] || {};
          const times = {};
          let latest = 0;
          Object.keys(source).forEach(listingId => {
            if (listingFilter && !listingFilter.has(listingId)) return;
            times[listingId] = source[listingId];
            latest = Math.max(latest, msOf(source[listingId].at) || 0);
          });
          push("place", `${tripId}/${place.id}`, msOf(place.updatedAt) || latest || null, {
            trip: tripId,
            place: place.id,
            name: place.name,
            lat: place.lat,
            lng: place.lng,
            mode: place.mode,
            day: place.day ?? 6,
            time: place.time || "13:00",
            zone: place.zone || "",
            address: place.address || "",
            order,
            times
          });
        });
      });
    }

    if (include.shortlist) {
      snap.shortlisted.forEach((id, rank) => {
        if (listingFilter && !listingFilter.has(id)) return;
        const details = snap.details[id] || {};
        const tripId = snap.trips.propertyTrips[id];
        const data = { rank, details };
        if (tripNames.has(tripId) && (!tripFilter || tripFilter.has(tripId))) {
          data.trip = tripId;
          data.tripName = tripNames.get(tripId);
        }
        if (withNotes && snap.notes[id]) data.notes = snap.notes[id];
        push("shortlist", id, detailsUpdatedAt(details), data);
      });
      Object.keys(snap.votes).forEach(listingId => {
        if (listingFilter && !listingFilter.has(listingId)) return;
        const voters = obj(snap.votes[listingId]);
        Object.keys(voters).forEach(voter => {
          const vote = obj(voters[voter]);
          records.push({
            type: "vote",
            id: `${listingId}~${voter}`,
            updatedAt: iso(msOf(vote.at) || now),
            by: voter,
            data: { listing: listingId, voter, name: vote.name || "", value: vote.value == null ? null : vote.value, comment: vote.comment || "" }
          });
        });
      });
    }

    if (include.hidden) {
      snap.blocked.forEach(id => {
        const meta = H.normalizeHidden(snap.blockedMeta[id]) || {};
        const data = { hiddenAt: iso(meta.at) };
        if (meta.ci) {
          data.checkin = meta.ci;
          data.checkout = meta.co;
        }
        if (meta.src) data.source = meta.src;
        if (meta.est) data.estimated = true;
        push("hidden", id, meta.at, data);
      });
    }

    if (include.seen) {
      Object.keys(snap.seen).forEach(id => {
        const seconds = Number(snap.seen[id]);
        if (!(seconds > 0)) return;
        const meta = H.normalizeSeen(snap.seenMeta[id]) || {};
        const data = { seconds: Math.round(seconds * 10) / 10, firstSeenAt: iso(meta.first), lastSeenAt: iso(meta.last) };
        if (meta.ci) {
          data.checkin = meta.ci;
          data.checkout = meta.co;
        }
        if (meta.est) data.estimated = true;
        push("seen", id, meta.last, data);
      });
    }

    return sortRecords(records);
  }

  function serialize(records, header) {
    const sections = {};
    records.forEach(record => {
      sections[record.type] = (sections[record.type] || 0) + 1;
    });
    const head = Object.assign(
      {
        type: "header",
        format: FORMAT,
        version: VERSION,
        app: "WhereB&B",
        appVersion: appVersion(),
        scope: "backup",
        createdAt: new Date().toISOString(),
        clientId: "",
        spaceId: "",
        merge: "last-writer-wins",
        envelope: ["type", "id", "updatedAt", "by", "deleted", "data"],
        sections
      },
      header || {}
    );
    return [head, ...records, { type: "end", records: records.length }].map(line => JSON.stringify(line)).join("\n") + "\n";
  }

  function parse(text) {
    const lines = String(text || "").replace(/^\ufeff/, "").split(/\r?\n/);
    const records = [];
    const warnings = [];
    let header = null;
    let end = null;
    let bad = 0;
    let unknown = 0;
    lines.forEach(line => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let value;
      try {
        value = JSON.parse(trimmed);
      } catch (e) {
        if (!header) throw new Error("This file is not a WhereB&B backup.");
        bad++;
        return;
      }
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        bad++;
        return;
      }
      if (!header) {
        if (value.type !== "header" || value.format !== FORMAT) throw new Error("This file is not a WhereB&B backup.");
        header = value;
        return;
      }
      if (value.type === "end") {
        end = value;
        return;
      }
      if (typeof value.type !== "string" || value.id == null || value.id === "") {
        bad++;
        return;
      }
      if (!TYPE_CATEGORY[value.type]) {
        unknown++;
        return;
      }
      value.id = String(value.id);
      records.push(value);
    });
    if (!header) throw new Error("This file is empty or it is not a WhereB&B backup.");
    if (Number(header.version) > VERSION) warnings.push("This file was made by a newer version of WhereB&B. Data that this version does not understand is skipped.");
    if (bad > 0) warnings.push(`${bad} ${bad === 1 ? "line" : "lines"} could not be read and ${bad === 1 ? "was" : "were"} skipped.`);
    if (!end || Number(end.records) !== records.length + unknown + bad) warnings.push("The file looks incomplete. It may have been cut off while it was saved or synced.");
    return { header, records, warnings, legacy: false, legacyDate: null };
  }

  function fromCsv(text, fileName, lastModified) {
    const Csv = root.WhereCsv;
    if (!Csv) throw new Error("CSV files cannot be read here.");
    const rows = Csv.parse(text);
    if (rows.length < 2) throw new Error("This CSV file does not contain any data.");
    const head = rows.shift().map(name => String(name).trim().toLowerCase());
    const col = name => head.indexOf(name);
    const c = { id: col("listingid"), status: col("status"), url: col("url"), notes: col("notes"), trip: col("trip"), details: col("details_json"), seen: col("seen_seconds") };
    if (c.id === -1 || c.status === -1) throw new Error("This CSV file is not a WhereB&B backup. The listingId and status columns are missing.");
    const when = History().legacyDate(fileName, lastModified);
    const at = iso(when);
    const cell = (row, index) => (index === -1 ? "" : String(row[index] == null ? "" : row[index]).trim());
    const records = [];
    const tripIds = new Map();
    const seenDone = new Set();
    const hiddenDone = new Set();
    let rank = 0;
    let travelSettings = null;

    const tripRef = name => {
      const clean = String(name).trim().slice(0, 60);
      const key = clean.toLowerCase();
      if (!tripIds.has(key)) {
        const id = `legacy:${key}`;
        tripIds.set(key, id);
        records.push({ type: "trip", id, updatedAt: at, by: "", data: { name: clean, order: tripIds.size - 1 } });
      }
      return tripIds.get(key);
    };

    rows.forEach(row => {
      const id = cell(row, c.id);
      const status = cell(row, c.status).toLowerCase();
      if (!id) return;
      if (status === "trip") {
        tripRef(id);
        return;
      }
      if (status === "travel") {
        let payload = null;
        try {
          payload = JSON.parse(cell(row, c.details));
        } catch (e) {}
        if (!payload || !Array.isArray(payload.places)) return;
        const tripId = tripRef(cell(row, c.trip) || id);
        if (!travelSettings && payload.settings) travelSettings = payload.settings;
        payload.places.forEach((place, order) => {
          if (!place || !place.id) return;
          records.push({
            type: "place",
            id: `${tripId}/${place.id}`,
            updatedAt: payload.exportedAt || at,
            by: payload.clientId || "",
            data: { trip: tripId, place: place.id, name: place.name, lat: place.lat, lng: place.lng, mode: place.mode, day: place.day ?? 6, time: place.time || "13:00", zone: place.zone || "", address: place.address || "", order, times: obj(payload.times && payload.times[place.id]) }
          });
        });
        return;
      }
      const seconds = c.seen === -1 ? 0 : parseFloat(cell(row, c.seen));
      if (seconds > 0 && !seenDone.has(id)) {
        seenDone.add(id);
        records.push({ type: "seen", id, updatedAt: at, by: "", data: { seconds, firstSeenAt: at, lastSeenAt: at, estimated: true } });
      }
      if (status.includes("blocked") && !hiddenDone.has(id)) {
        hiddenDone.add(id);
        records.push({ type: "hidden", id, updatedAt: at, by: "", data: { hiddenAt: at, source: "import", estimated: true } });
      }
      if (status.includes("shortlisted")) {
        let details = null;
        try {
          details = JSON.parse(cell(row, c.details) || "null");
        } catch (e) {}
        if (!details || typeof details !== "object" || Array.isArray(details)) details = null;
        const url = cell(row, c.url);
        if (!details && !url) return;
        if (details && url && !details.url) details.url = url;
        const data = { rank: rank++, details: details || { url, addedAt: at } };
        const notes = cell(row, c.notes);
        if (notes) data.notes = notes;
        const tripName = cell(row, c.trip);
        if (tripName) {
          data.trip = tripRef(tripName);
          data.tripName = tripName;
        }
        records.push({ type: "shortlist", id, updatedAt: null, by: "", data });
      }
    });
    if (travelSettings) records.push({ type: "settings", id: "travel", updatedAt: at, by: "", data: travelSettings });
    return {
      header: { type: "header", format: FORMAT, version: 0, app: "WhereB&B", scope: "legacy", createdAt: at, legacy: true },
      records: sortRecords(records),
      warnings: [],
      legacy: true,
      legacyDate: when
    };
  }

  async function readFile(file) {
    const text = await file.text();
    const name = file.name || "";
    const first = text.replace(/^\ufeff/, "").trimStart().charAt(0);
    if (/\.csv$/i.test(name) || (first && first !== "{")) return fromCsv(text, name, file.lastModified);
    return parse(text);
  }

  function summarize(parsed) {
    const counts = { shortlist: 0, trips: 0, places: 0, hidden: 0, seen: 0, settings: 0, votes: 0, removals: 0 };
    parsed.records.forEach(record => {
      if (record.deleted) {
        counts.removals++;
        return;
      }
      if (record.type === "shortlist") counts.shortlist++;
      else if (record.type === "trip") counts.trips++;
      else if (record.type === "place") counts.places++;
      else if (record.type === "hidden") counts.hidden++;
      else if (record.type === "seen") counts.seen++;
      else if (record.type === "settings") counts.settings++;
      else if (record.type === "vote") counts.votes++;
    });
    return counts;
  }

  async function apply(parsed, options) {
    const opts = Object.assign({ mode: "merge", source: "backup" }, options);
    const cat = Object.assign({ shortlist: false, trips: false, hidden: false, seen: false, settings: false }, opts.categories);
    const replace = opts.mode === "replace";
    const isShare = opts.source === "share";
    const legacy = !!parsed.legacy;
    const H = History();
    const T = Travel();
    const snap = await snapshot();
    const summary = { shortlistAdded: 0, shortlistUpdated: 0, shortlistExisting: 0, tripsAdded: 0, tripIds: new Set(), places: 0, hiddenAdded: 0, seenAdded: 0, seenUpdated: 0, settings: 0, votes: 0, removed: 0 };

    let shortlisted = [...snap.shortlisted];
    let details = structuredClone(snap.details);
    let notes = snap.notes;
    let trips = snap.trips.trips.slice();
    let propertyTrips = Object.assign({}, snap.trips.propertyTrips);
    let activeTrip = snap.trips.activeTrip;
    const travel = snap.travel;
    let blocked = snap.blocked;
    let blockedMeta = snap.blockedMeta;
    let seen = snap.seen;
    let seenMeta = snap.seenMeta;
    let votes = snap.votes;
    let settings = snap.settings;
    let viewer = snap.viewer;
    let columns = snap.columns;

    if (replace) {
      if (cat.shortlist) {
        shortlisted = [];
        details = {};
        notes = {};
        propertyTrips = {};
        votes = {};
      }
      if (cat.trips) {
        trips = [];
        propertyTrips = {};
        travel.trips = {};
        activeTrip = null;
      }
      if (cat.hidden) {
        blocked = [];
        blockedMeta = {};
      }
      if (cat.seen) {
        seen = {};
        seenMeta = {};
      }
    }

    const ofType = type => parsed.records.filter(record => record.type === type);
    const isNewer = (incoming, local) => {
      const a = msOf(incoming);
      const b = msOf(local);
      if (!a) return legacy;
      if (!b) return true;
      return a >= b;
    };
    const newTripId = () => `trip_${Date.now()}${randomHex(3)}`;
    const findTrip = (id, name) => {
      const byId = id ? trips.find(trip => trip.id === id) : null;
      if (byId) return byId;
      const clean = String(name || "").trim().toLowerCase();
      return clean ? trips.find(trip => trip.name.toLowerCase() === clean) || null : null;
    };
    const tripMap = new Map();
    const createTrip = (preferredId, name) => {
      const id = /^trip_[\w-]+$/.test(preferredId || "") && !trips.some(trip => trip.id === preferredId) ? preferredId : newTripId();
      const trip = { id, name: String(name).trim().slice(0, 60) };
      trips.push(trip);
      summary.tripsAdded++;
      return trip;
    };

    ofType("trip")
      .filter(record => !record.deleted && record.data)
      .sort((a, b) => (Number(a.data.order) || 0) - (Number(b.data.order) || 0))
      .forEach(record => {
        const name = String(record.data.name || "").trim();
        if (!name) return;
        const trip = findTrip(record.id, name) || (cat.trips ? createTrip(record.id, name) : null);
        if (trip) tripMap.set(record.id, trip.id);
      });

    const resolveTrip = (ref, name) => {
      if (ref && tripMap.has(ref)) return tripMap.get(ref);
      const trip = findTrip(ref, name);
      if (trip) return trip.id;
      if (cat.trips && name && String(name).trim()) {
        const created = createTrip(ref, name);
        if (ref) tripMap.set(ref, created.id);
        return created.id;
      }
      return null;
    };

    if (cat.trips && T) {
      const groups = new Map();
      ofType("place")
        .filter(record => !record.deleted && record.data)
        .forEach(record => {
          const tripId = resolveTrip(record.data.trip, null);
          if (!tripId) return;
          if (!groups.has(tripId)) groups.set(tripId, []);
          groups.get(tripId).push(record);
        });
      groups.forEach((list, tripId) => {
        list.sort((a, b) => (Number(a.data.order) || 0) - (Number(b.data.order) || 0));
        const payload = { places: [], times: {}, clientId: parsed.header.clientId || "", exportedAt: parsed.header.createdAt || new Date().toISOString() };
        list.forEach(record => {
          const placeId = String(record.data.place || record.id.split("/").pop());
          payload.places.push({ id: placeId, name: record.data.name, lat: record.data.lat, lng: record.data.lng, mode: record.data.mode, day: record.data.day ?? 6, time: record.data.time || "13:00", zone: record.data.zone || "", address: record.data.address || "" });
          payload.times[placeId] = obj(record.data.times);
        });
        summary.places += T.importTrip(travel, tripId, payload, {});
      });
    }

    if (cat.shortlist) {
      const known = new Set(shortlisted);
      ofType("shortlist")
        .sort((a, b) => (Number(a.data && a.data.rank) || 0) - (Number(b.data && b.data.rank) || 0))
        .forEach(record => {
          const id = record.id;
          if (record.deleted) {
            if (!replace && !isShare && known.has(id) && isNewer(record.updatedAt, detailsUpdatedAt(details[id]))) {
              shortlisted = shortlisted.filter(other => other !== id);
              known.delete(id);
              delete details[id];
              delete notes[id];
              delete propertyTrips[id];
              summary.removed++;
            }
            return;
          }
          const data = obj(record.data);
          const incoming = data.details && typeof data.details === "object" && !Array.isArray(data.details) ? data.details : null;
          if (!incoming) return;
          const isNew = !known.has(id);
          let wins = isNew;
          if (isNew) {
            shortlisted.push(id);
            known.add(id);
            details[id] = incoming;
            summary.shortlistAdded++;
          } else if (!isShare && isNewer(record.updatedAt, detailsUpdatedAt(details[id]))) {
            details[id] = incoming;
            wins = true;
            summary.shortlistUpdated++;
          } else {
            summary.shortlistExisting++;
          }
          if (data.notes && (wins || !notes[id])) notes[id] = String(data.notes);
          if (data.trip || data.tripName) {
            const tripId = resolveTrip(data.trip, data.tripName);
            if (tripId && (isNew || wins || !propertyTrips[id])) {
              propertyTrips[id] = tripId;
              summary.tripIds.add(tripId);
            }
          }
        });
      ofType("vote")
        .filter(record => record.data && record.data.listing && record.data.voter)
        .forEach(record => {
          const listing = String(record.data.listing);
          const voter = String(record.data.voter);
          const current = obj(votes[listing]);
          const local = current[voter];
          if (record.deleted) {
            if (local && isNewer(record.updatedAt, local.at)) {
              delete current[voter];
              votes[listing] = current;
            }
            return;
          }
          if (local && !isNewer(record.updatedAt, local.at)) return;
          current[voter] = { value: record.data.value, name: record.data.name || "", comment: record.data.comment || "", at: record.updatedAt || new Date().toISOString() };
          votes[listing] = current;
          summary.votes++;
        });
    } else if (cat.trips) {
      const known = new Set(shortlisted);
      ofType("shortlist").forEach(record => {
        if (record.deleted || !record.data || !known.has(record.id)) return;
        const tripId = resolveTrip(record.data.trip, record.data.tripName);
        if (tripId && (replace || !propertyTrips[record.id])) propertyTrips[record.id] = tripId;
      });
    }

    if (cat.hidden) {
      const set = new Set(blocked);
      ofType("hidden").forEach(record => {
        const id = record.id;
        const local = H.normalizeHidden(blockedMeta[id]);
        if (record.deleted) {
          if (!replace && set.has(id) && isNewer(record.updatedAt, local && local.at)) {
            set.delete(id);
            delete blockedMeta[id];
            summary.removed++;
          }
          return;
        }
        const data = obj(record.data);
        const entry =
          H.normalizeHidden({ at: data.hiddenAt || record.updatedAt || parsed.legacyDate, ci: data.checkin, co: data.checkout, src: data.source || (isShare ? "share" : "import"), est: data.estimated }) ||
          H.hiddenEntry(parsed.legacyDate || Date.now(), null, isShare ? "share" : "import");
        if (!set.has(id)) {
          set.add(id);
          blockedMeta[id] = entry;
          summary.hiddenAdded++;
          return;
        }
        if (!local || (local.est && !entry.est)) {
          blockedMeta[id] = entry;
          return;
        }
        if (!entry.est || local.est) {
          const merged = Object.assign({}, local, { at: Math.min(local.at, entry.at) });
          if (!merged.ci && entry.ci) {
            merged.ci = entry.ci;
            merged.co = entry.co;
          }
          blockedMeta[id] = merged;
        }
      });
      blocked = Array.from(set);
    }

    if (cat.seen) {
      ofType("seen").forEach(record => {
        const id = record.id;
        const local = H.normalizeSeen(seenMeta[id]);
        if (record.deleted) {
          if (!replace && seen[id] && isNewer(record.updatedAt, local && local.last)) {
            delete seen[id];
            delete seenMeta[id];
            summary.removed++;
          }
          return;
        }
        const data = obj(record.data);
        const seconds = Number(data.seconds);
        if (!(seconds > 0)) return;
        const fallback = parsed.legacyDate || Date.now();
        const entry = H.normalizeSeen({ first: data.firstSeenAt || record.updatedAt || fallback, last: data.lastSeenAt || record.updatedAt || fallback, ci: data.checkin, co: data.checkout, est: data.estimated });
        const had = Number(seen[id]) > 0;
        seen[id] = Math.max(Number(seen[id]) || 0, seconds);
        if (!local) {
          seenMeta[id] = entry;
        } else if (entry) {
          const merged = { first: Math.min(local.first, entry.first), last: Math.max(local.last, entry.last) };
          const latest = entry.last > local.last ? entry : local;
          const withPeriod = latest.ci ? latest : local.ci ? local : entry;
          if (withPeriod.ci) {
            merged.ci = withPeriod.ci;
            merged.co = withPeriod.co;
          }
          if (local.est && entry.est) merged.est = 1;
          seenMeta[id] = merged;
        }
        if (had) summary.seenUpdated++;
        else summary.seenAdded++;
      });
    }

    if (cat.settings) {
      ofType("settings").forEach(record => {
        if (record.deleted || !record.data || typeof record.data !== "object") return;
        if (record.id === "extension") {
          settings = Object.assign({}, settings || {}, record.data);
          summary.settings++;
        } else if (record.id === "viewer") {
          viewer = Object.assign({}, viewer || {}, record.data);
          summary.settings++;
        } else if (record.id === "columns" && Array.isArray(record.data.columns)) {
          columns = record.data.columns;
          summary.settings++;
        } else if (record.id === "travel") {
          travel.settings = Object.assign({}, travel.settings, record.data);
          summary.settings++;
        }
      });
    }

    const listed = new Set(shortlisted);
    const tripSet = new Set(trips.map(trip => trip.id));
    Object.keys(propertyTrips).forEach(id => {
      if (!listed.has(id) || !tripSet.has(propertyTrips[id])) delete propertyTrips[id];
    });
    if (activeTrip && activeTrip !== "unassigned" && !tripSet.has(activeTrip)) activeTrip = null;

    const patch = {
      [KEYS.shortlisted]: shortlisted,
      [KEYS.details]: details,
      [KEYS.notes]: notes,
      [KEYS.trips]: { trips, propertyTrips, activeTrip }
    };
    if (cat.shortlist) patch[KEYS.votes] = votes;
    if (cat.hidden) {
      patch[KEYS.blocked] = blocked;
      patch[KEYS.blockedMeta] = blockedMeta;
    }
    if (cat.seen) {
      patch[KEYS.seen] = seen;
      patch[KEYS.seenMeta] = seenMeta;
    }
    if (cat.settings) {
      if (settings) patch[KEYS.settings] = settings;
      if (viewer) patch[KEYS.viewer] = viewer;
      if (columns) patch[KEYS.columns] = columns;
    }
    if (replace && !isShare && cat.shortlist && cat.trips && parsed.header && /^wbs-[0-9a-f]+$/.test(parsed.header.spaceId || "")) patch[SPACE_KEY] = parsed.header.spaceId;
    const baseline = snap.details;
    const response = await root.chrome.runtime.sendMessage({
      action: "commitListingChanges",
      edits: root.WhereRecords.changes(baseline, details),
      order: shortlisted,
      addIds: shortlisted.filter(id => !snap.shortlisted.includes(id)),
      removeIds: snap.shortlisted.filter(id => !shortlisted.includes(id)),
      other: Object.fromEntries(Object.entries(patch).filter(([key]) => key !== KEYS.shortlisted && key !== KEYS.details))
    });
    if (!response?.success) throw new Error("The imported shortlist could not be saved");
    if (T && (cat.trips || cat.settings)) await T.save(travel);
    return summary;
  }

  function fileName(prefix) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    return `${prefix || "WhereB&B"} ${stamp}${EXTENSION}`;
  }

  function download(name, text) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: MIME }));
    link.download = name;
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  }

  async function exportBackup(include) {
    const snap = await snapshot();
    const records = buildRecords(snap, { include });
    const chosen = CATEGORIES.filter(key => include[key]);
    const text = serialize(records, { scope: "backup", clientId: snap.clientId, spaceId: snap.spaceId, include: chosen });
    const name = fileName();
    download(name, text);
    return { name, records: records.length };
  }

  function buildShare(snap, options) {
    const opts = options || {};
    const records = buildRecords(snap, {
      include: { shortlist: true, trips: true, hidden: !!opts.hidden, seen: false, settings: false },
      tripIds: opts.tripIds || [],
      listingIds: opts.listingIds || [],
      notes: opts.notes !== false
    });
    return serialize(records, { scope: "share", clientId: snap.clientId, spaceId: snap.spaceId, include: ["shortlist", "trips"].concat(opts.hidden ? ["hidden"] : []) });
  }

  root.WhereWbnb = {
    FORMAT,
    VERSION,
    EXTENSION,
    MIME,
    KEYS,
    CATEGORIES,
    TYPE_CATEGORY,
    snapshot,
    localCounts,
    buildRecords,
    serialize,
    parse,
    fromCsv,
    readFile,
    summarize,
    apply,
    fileName,
    download,
    exportBackup,
    buildShare
  };
})(typeof self !== "undefined" ? self : window);
