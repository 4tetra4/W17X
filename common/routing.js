(function (root) {
  if (root.WhereRouting) return;

  const MIN_GAP_MS = 1100;
  const TIMEOUT_MS = 15000;
  const MAX_COORDINATES = 40;
  const MAX_SINGLE_PAIRS = 12;
  const FAILURE_PAUSE_MS = 2 * 60000;
  const RATE_LIMIT_PAUSE_MS = 10 * 60000;
  const WALKING_SPEED = 1.33;
  const DRIVING_SPEED = 13.9;

  const hosts = new Map();
  let chain = Promise.resolve();
  let identity = "wherebnb";

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const coordinate = point => `${Number(point.lng).toFixed(6)},${Number(point.lat).toFixed(6)}`;

  function hostState(host) {
    if (!hosts.has(host)) hosts.set(host, { nextAt: 0, pausedUntil: 0, failures: 0 });
    return hosts.get(host);
  }

  function request(url) {
    const host = new URL(url).host;
    const run = async () => {
      const state = hostState(host);
      if (state.pausedUntil > Date.now()) throw new Error(`${host} is paused`);
      const wait = state.nextAt - Date.now();
      if (wait > 0) await sleep(wait);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" }, credentials: "omit", referrerPolicy: "no-referrer" });
        if (response.status === 429 || response.status === 503) {
          state.pausedUntil = Date.now() + RATE_LIMIT_PAUSE_MS;
          throw new Error(`${host} is busy`);
        }
        const text = await response.text();
        let body = null;
        try {
          body = JSON.parse(text);
        } catch (e) {}
        if (response.status >= 500) throw new Error(`${host} failed`);
        state.failures = 0;
        return { ok: response.ok, status: response.status, body, text };
      } catch (error) {
        state.failures++;
        if (state.failures >= 2 && state.pausedUntil < Date.now()) state.pausedUntil = Date.now() + FAILURE_PAUSE_MS;
        throw error;
      } finally {
        clearTimeout(timer);
        state.nextAt = Date.now() + MIN_GAP_MS;
      }
    };
    const result = chain.then(run, run);
    chain = result.catch(() => {});
    return result;
  }

  const routed = (seconds, meters) => (seconds == null || !isFinite(seconds) ? { none: true } : { s: Math.round(seconds), m: meters == null || !isFinite(meters) ? null : Math.round(meters) });

  function osrmTable(base) {
    return async (sources, targets) => {
      const points = sources.concat(targets).map(coordinate).join(";");
      const from = sources.map((_, index) => index).join(";");
      const to = targets.map((_, index) => sources.length + index).join(";");
      const { body } = await request(`${base}/table/v1/driving/${points}?sources=${from}&destinations=${to}&annotations=duration,distance`);
      if (!body || body.code !== "Ok" || !Array.isArray(body.durations)) throw new Error("No table");
      return sources.map((_, i) => targets.map((_, j) => routed((body.durations[i] || [])[j], body.distances ? (body.distances[i] || [])[j] : null)));
    };
  }

  function valhallaMatrix(costing) {
    return async (sources, targets) => {
      const location = point => ({ lat: Number(Number(point.lat).toFixed(6)), lon: Number(Number(point.lng).toFixed(6)) });
      const query = { sources: sources.map(location), targets: targets.map(location), costing, units: "kilometers", id: identity };
      const { body } = await request(`https://valhalla1.openstreetmap.de/sources_to_targets?json=${encodeURIComponent(JSON.stringify(query))}`);
      if (!body || !Array.isArray(body.sources_to_targets)) throw new Error("No matrix");
      return sources.map((_, i) =>
        targets.map((_, j) => {
          const cell = (body.sources_to_targets[i] || [])[j];
          return cell && cell.time != null ? routed(cell.time, cell.distance != null ? cell.distance * 1000 : null) : { none: true };
        })
      );
    };
  }

  function brouterPairs(profile, fallbackSpeed) {
    return async (sources, targets) => {
      if (sources.length * targets.length > MAX_SINGLE_PAIRS) throw new Error("Too many routes for a single-route service");
      const rows = [];
      let answered = 0;
      for (const source of sources) {
        const row = [];
        for (const target of targets) {
          let cell = null;
          try {
            const { body } = await request(`https://brouter.de/brouter?lonlats=${coordinate(source)}|${coordinate(target)}&profile=${profile}&alternativeidx=0&format=geojson`);
            const properties = body && body.features && body.features[0] && body.features[0].properties;
            const meters = properties ? Number(properties["track-length"]) : NaN;
            if (isFinite(meters) && meters >= 0) {
              const seconds = Number(properties["total-time"]);
              cell = routed(isFinite(seconds) && seconds > 0 ? seconds : meters / fallbackSpeed, meters);
              answered++;
            }
          } catch (e) {}
          row.push(cell);
        }
        rows.push(row);
      }
      if (answered === 0) throw new Error("No routes");
      return rows;
    };
  }

  const PROVIDERS = {
    drive: [
      { id: "osrm-de", run: osrmTable("https://routing.openstreetmap.de/routed-car") },
      { id: "osrm-demo", run: osrmTable("https://router.project-osrm.org") },
      { id: "valhalla", run: valhallaMatrix("auto") },
      { id: "brouter", run: brouterPairs("car-fast", DRIVING_SPEED) }
    ],
    walk: [
      { id: "osrm-de", run: osrmTable("https://routing.openstreetmap.de/routed-foot") },
      { id: "valhalla", run: valhallaMatrix("pedestrian") },
      { id: "brouter", run: brouterPairs("hiking-mountain", WALKING_SPEED) }
    ]
  };

  async function matrix(mode, sources, targets, onProgress) {
    const result = sources.map(() => targets.map(() => null));
    const providers = PROVIDERS[mode] || PROVIDERS.drive;
    const size = Math.max(1, MAX_COORDINATES - targets.length);
    for (let start = 0; start < sources.length; start += size) {
      const chunk = sources.slice(start, start + size);
      for (const provider of providers) {
        try {
          const rows = await provider.run(chunk, targets);
          rows.forEach((row, i) =>
            row.forEach((cell, j) => {
              if (cell) result[start + i][j] = Object.assign({ p: provider.id }, cell);
            })
          );
          break;
        } catch (e) {}
      }
      if (onProgress) onProgress(Math.min(sources.length, start + size), sources.length);
    }
    return result;
  }

  function parseCoordinates(text) {
    const match = String(text || "").trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
    if (!match) return null;
    const lat = parseFloat(match[1]);
    const lng = parseFloat(match[2]);
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
  }

  async function nominatim(query, bias) {
    const box = bias ? `&viewbox=${(bias.lng - 2).toFixed(3)},${(bias.lat + 2).toFixed(3)},${(bias.lng + 2).toFixed(3)},${(bias.lat - 2).toFixed(3)}&bounded=0` : "";
    const { body } = await request(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(query)}${box}`);
    if (!Array.isArray(body)) throw new Error("No search results");
    return body
      .map(item => ({ name: item.name || String(item.display_name || "").split(",")[0], label: item.display_name || item.name || "", lat: parseFloat(item.lat), lng: parseFloat(item.lon) }))
      .filter(item => isFinite(item.lat) && isFinite(item.lng));
  }

  async function photon(query, bias) {
    const near = bias ? `&lat=${bias.lat.toFixed(4)}&lon=${bias.lng.toFixed(4)}` : "";
    const { body } = await request(`https://photon.komoot.io/api/?limit=5&q=${encodeURIComponent(query)}${near}`);
    if (!body || !Array.isArray(body.features)) throw new Error("No search results");
    return body.features
      .map(feature => {
        const properties = feature.properties || {};
        const point = (feature.geometry && feature.geometry.coordinates) || [];
        const name = properties.name || properties.street || properties.city || "";
        const label = [name, properties.city !== name ? properties.city : "", properties.state, properties.country].filter(Boolean).join(", ");
        return { name, label, lat: Number(point[1]), lng: Number(point[0]) };
      })
      .filter(item => isFinite(item.lat) && isFinite(item.lng));
  }

  async function geocode(text, bias) {
    const query = String(text || "").trim();
    if (!query) return [];
    const point = parseCoordinates(query);
    if (point) return [{ name: "", label: `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`, lat: point.lat, lng: point.lng }];
    const airportCode = /^[A-Za-z]{3}$/.test(query);
    const attempts = airportCode ? [[`${query.toUpperCase()} airport`, null], [query, bias]] : [[query, bias]];
    let reached = false;
    for (const search of [nominatim, photon]) {
      for (const [term, near] of attempts) {
        try {
          const found = await search(term, near);
          reached = true;
          if (found.length > 0) return found;
        } catch (e) {}
      }
    }
    if (reached) return [];
    throw new Error("The place search is not available right now");
  }

  function setIdentity(value) {
    if (value) identity = String(value);
  }

  root.WhereRouting = { matrix, geocode, parseCoordinates, setIdentity };
})(typeof self !== "undefined" ? self : window);
