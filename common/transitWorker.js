importScripts("common/transitTime.js");
(() => {
  const BUDGET = "wbbTransitBudgetV1";
  const CACHE = "wbbTransitCacheV1";
  const DAY = 86400000;
  const LIMIT = 60;
  const GAP = 4000;
  let chain = Promise.resolve();
  const flights = new Map();
  const paused = (until, reason) => ({ pending: true, retryAt: until, reason, p: "transitous" });
  const valid = point => point && typeof point.lat === "number" && typeof point.lng === "number" && Number.isFinite(point.lat) && Number.isFinite(point.lng) && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180;

  function result(body, departure) {
    if (!Array.isArray(body?.itineraries)) throw new Error("Incomplete timetable response");
    if (!body.itineraries.length) return { none: true, p: "transitous" };
    const durations = body.itineraries.filter(itinerary => {
      const legs = itinerary.legs;
      return Array.isArray(legs) && legs.some(leg => typeof leg.mode === "string" && !["WALK", "BIKE", "CAR", "RENTAL"].includes(leg.mode));
    }).map(itinerary => (Date.parse(itinerary.endTime) - Date.parse(departure)) / 1000).filter(seconds => Number.isFinite(seconds) && seconds > 0);
    if (!durations.length) throw new Error("The timetable did not include a usable transit journey");
    return { s: Math.round(Math.min(...durations)), m: null, p: "transitous" };
  }

  async function request(route) {
    const now = Date.now();
    const key = WhereTransitTime.key(route.from, route.to, route.departure);
    const stored = await chrome.storage.local.get([CACHE, BUDGET]);
    const cache = stored[CACHE] || {};
    if (cache[key]?.expiresAt > now) return cache[key];
    const budget = stored[BUDGET] || { hits: [], until: 0, failures: 0 };
    budget.hits = (budget.hits || []).filter(t => t > now - DAY);
    if (budget.until > now) return paused(budget.until, "The provider requested a pause");
    if (budget.hits.length >= LIMIT) return paused(budget.hits[0] + DAY + 1000, "Daily request budget reached");
    const gap = Math.max(0, (budget.hits.at(-1) || 0) + GAP - now);
    if (gap) await sleep(gap);
    try { await identityReady; } catch { return paused(now + 3600000, "Waiting for the extension's provider identity"); }
    budget.hits.push(Date.now());
    await chrome.storage.local.set({ [BUDGET]: budget });
    const query = new URLSearchParams({ fromPlace: WhereTransitTime.coordinates(route.from), toPlace: WhereTransitTime.coordinates(route.to), time: route.departure, numItineraries: "1", directModes: "", detailedTransfers: "false", timetableView: "false", withFares: "false" });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 18000);
    try {
      const response = await fetch(`https://api.transitous.org/api/v6/plan?${query}`, { signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer", headers: { Accept: "application/json" } });
      if (!response.ok) {
        budget.failures++;
        const fallback = response.status === 429 ? 3600000 : response.status === 403 || response.status === 401 ? DAY : Math.min(3600000, 300000 * 2 ** Math.min(budget.failures, 4));
        budget.until = WhereRecovery.retryAfter(response.headers.get("Retry-After"), Date.now(), fallback);
        await chrome.storage.local.set({ [BUDGET]: budget });
        return paused(budget.until, `Transitous is paused (HTTP ${response.status})`);
      }
      const cell = result(await response.json(), route.departure);
      budget.failures = 0;
      budget.until = 0;
      const entry = { ...cell, routeKey: key, at: new Date().toISOString(), expiresAt: Math.min(Date.parse(route.departure), Date.now() + (cell.none ? 21600000 : DAY)) };
      const clean = Object.fromEntries(Object.entries(cache).filter(([, value]) => value.expiresAt > now).slice(-500));
      clean[key] = entry;
      await chrome.storage.local.set({ [CACHE]: clean, [BUDGET]: budget });
      return entry;
    } catch {
      budget.failures++;
      budget.until = Date.now() + Math.min(3600000, 300000 * 2 ** Math.min(budget.failures - 1, 4));
      await chrome.storage.local.set({ [BUDGET]: budget });
      return paused(budget.until, "Waiting for timetable service");
    } finally { clearTimeout(timeout); }
  }

  function route(item) {
    if (!valid(item?.from) || !valid(item?.to) || !Number.isFinite(Date.parse(item.departure)) || Date.parse(item.departure) < Date.now() - 60000 || Date.parse(item.departure) > Date.now() + 8 * DAY) return Promise.resolve(paused(Date.now() + DAY, "Review the departure time or coordinates"));
    const key = WhereTransitTime.key(item.from, item.to, item.departure);
    if (flights.has(key)) return flights.get(key);
    const selected = chain.then(() => request(item));
    chain = selected.catch(() => {});
    const flight = selected.finally(() => flights.delete(key));
    flights.set(key, flight);
    return flight;
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message.action !== "wbbTransitBatch" || !sender.url?.startsWith(chrome.runtime.getURL("shortlist/viewer.html"))) return false;
    if (!Array.isArray(message.routes) || message.routes.length > 4) { respond({ error: "Invalid route batch" }); return false; }
    Promise.all(message.routes.map(route)).then(cells => respond({ cells })).catch(() => respond({ cells: message.routes.map(() => paused(Date.now() + 300000, "Saved for the next shortlist visit")) }));
    return true;
  });
  self.WhereTransitService = { route, result, LIMIT };
})();