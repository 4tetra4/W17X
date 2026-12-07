(() => {
  const formatters = new Map();
  function zoneFor(place) {
    let zone = place.zone;
    if (!zone && typeof globalThis.tzlookup === "function") {
      try { zone = globalThis.tzlookup(Number(place.lat), Number(place.lng)); } catch {}
    }
    zone ||= Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    try { new Intl.DateTimeFormat("en", { timeZone: zone }); return zone; } catch { return "UTC"; }
  }
  function wall(stamp, zone) {
    if (!formatters.has(zone)) formatters.set(zone, new Intl.DateTimeFormat("en-GB", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    const parts = Object.fromEntries(formatters.get(zone).formatToParts(stamp).map(part => [part.type, part.value]));
    return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  }
  function departure(place, now = Date.now()) {
    const zone = zoneFor(place);
    const day = Number.isInteger(place.day) && place.day >= 0 && place.day < 7 ? place.day : 6;
    const [h, m] = (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(place.time) ? place.time : "13:00").split(":").map(Number);
    const local = new Date(wall(now, zone));
    local.setUTCDate(local.getUTCDate() + (day - local.getUTCDay() + 7) % 7);
    local.setUTCHours(h, m, 0, 0);
    if (local.getTime() < wall(now, zone)) local.setUTCDate(local.getUTCDate() + 7);
    const target = local.getTime();
    const candidates = [...new Set([-86400000, 0, 86400000].map(offset => target - (wall(target + offset, zone) - (target + offset))))];
    const valid = candidates.filter(stamp => wall(stamp, zone) >= target && stamp >= now - 1000).sort((a, b) => wall(a, zone) - wall(b, zone) || a - b);
    return new Date(valid[0] ?? candidates[0]).toISOString();
  }
  const coordinates = point => `${Number(point.lat).toFixed(5)},${Number(point.lng).toFixed(5)}`;
  const key = (from, to, time) => `${coordinates(from)}>${coordinates(to)}@${time}`;
  globalThis.WhereTransitTime = { departure, zoneFor, key, coordinates };
})();