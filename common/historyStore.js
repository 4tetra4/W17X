(function (root) {
  if (root.WhereHistory) return;

  const KEYS = {
    SETTINGS: "airbxbSettings",
    BLOCKED: "airbxbBlocked",
    BLOCKED_META: "airbxbBlockedMeta",
    SEEN: "airbxbSeenTimes",
    SEEN_META: "airbxbSeenMeta",
    MIGRATED: "whereBnbHistoryMigratedAt"
  };

  const DAY_MS = 86400000;
  const SEEN_TOUCH_MS = 10 * 60000;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const DEFAULT_AUTO_DELETE_DAYS = 90;

  const area = () => (root.chrome && root.chrome.storage && root.chrome.storage.local) || null;

  const read = keys =>
    new Promise(resolve => {
      const store = area();
      if (!store) return resolve({});
      store.get(keys, values => resolve(values || {}));
    });

  const write = values =>
    new Promise(resolve => {
      const store = area();
      if (!store) return resolve();
      store.set(values, () => resolve());
    });

  const isDate = value => typeof value === "string" && DATE_RE.test(value);

  function periodFromUrl(url) {
    if (!url) return null;
    try {
      const parsed = new URL(url, "https://www.airbnb.com");
      const checkin = parsed.searchParams.get("check_in") || parsed.searchParams.get("checkin");
      const checkout = parsed.searchParams.get("check_out") || parsed.searchParams.get("checkout");
      if (isDate(checkin) && isDate(checkout)) return { checkin, checkout };
    } catch (e) {}
    return null;
  }

  function toMs(value) {
    if (value == null || value === "") return null;
    if (typeof value === "number") return isFinite(value) && value > 0 ? value : null;
    const parsed = Date.parse(value);
    return isFinite(parsed) ? parsed : null;
  }

  function hiddenEntry(when, period, source) {
    const entry = { at: toMs(when) || Date.now() };
    if (period && isDate(period.checkin) && isDate(period.checkout)) {
      entry.ci = period.checkin;
      entry.co = period.checkout;
    }
    if (source) entry.src = source;
    return entry;
  }

  function normalizeHidden(raw) {
    if (!raw || typeof raw !== "object") return null;
    const at = toMs(raw.at);
    if (!at) return null;
    const entry = { at };
    if (isDate(raw.ci) && isDate(raw.co)) {
      entry.ci = raw.ci;
      entry.co = raw.co;
    }
    if (raw.src) entry.src = String(raw.src).slice(0, 16);
    if (raw.est) entry.est = 1;
    return entry;
  }

  function normalizeSeen(raw) {
    if (!raw || typeof raw !== "object") return null;
    const first = toMs(raw.first);
    const last = toMs(raw.last) || first;
    if (!first && !last) return null;
    const entry = { first: Math.min(first || last, last || first), last: Math.max(first || last, last || first) };
    if (isDate(raw.ci) && isDate(raw.co)) {
      entry.ci = raw.ci;
      entry.co = raw.co;
    }
    if (raw.est) entry.est = 1;
    return entry;
  }

  function touchSeen(meta, id, now, period) {
    const time = now || Date.now();
    const current = meta[id];
    const hasPeriod = period && isDate(period.checkin) && isDate(period.checkout);
    if (!current) {
      const entry = { first: time, last: time };
      if (hasPeriod) {
        entry.ci = period.checkin;
        entry.co = period.checkout;
      }
      meta[id] = entry;
      return true;
    }
    const periodChanged = hasPeriod && (current.ci !== period.checkin || current.co !== period.checkout);
    if (!periodChanged && time - (current.last || 0) < SEEN_TOUCH_MS) return false;
    current.last = time;
    if (current.est) delete current.est;
    if (hasPeriod) {
      current.ci = period.checkin;
      current.co = period.checkout;
    }
    return true;
  }

  const recordedAt = (kind, entry) => (!entry ? null : kind === "seen" ? entry.last || entry.first || null : entry.at || null);

  function stampMissing(ids, meta, when, kind) {
    let stamped = 0;
    const time = toMs(when) || Date.now();
    ids.forEach(id => {
      if (meta[id]) return;
      meta[id] = kind === "seen" ? { first: time, last: time, est: 1 } : { at: time, est: 1 };
      stamped++;
    });
    return stamped;
  }

  function dropOrphans(ids, meta) {
    const known = new Set(ids);
    let dropped = 0;
    Object.keys(meta).forEach(id => {
      if (known.has(id)) return;
      delete meta[id];
      dropped++;
    });
    return dropped;
  }

  async function migrate() {
    const stored = await read([KEYS.BLOCKED, KEYS.BLOCKED_META, KEYS.SEEN, KEYS.SEEN_META]);
    const blocked = Array.isArray(stored[KEYS.BLOCKED]) ? stored[KEYS.BLOCKED] : [];
    const blockedMeta = stored[KEYS.BLOCKED_META] && typeof stored[KEYS.BLOCKED_META] === "object" ? stored[KEYS.BLOCKED_META] : {};
    const seen = stored[KEYS.SEEN] && typeof stored[KEYS.SEEN] === "object" ? stored[KEYS.SEEN] : {};
    const seenMeta = stored[KEYS.SEEN_META] && typeof stored[KEYS.SEEN_META] === "object" ? stored[KEYS.SEEN_META] : {};
    const now = Date.now();
    let changed = stampMissing(blocked, blockedMeta, now, "hidden") + stampMissing(Object.keys(seen), seenMeta, now, "seen");
    changed += dropOrphans(blocked, blockedMeta) + dropOrphans(Object.keys(seen), seenMeta);
    const patch = { [KEYS.MIGRATED]: new Date(now).toISOString() };
    if (changed > 0) {
      patch[KEYS.BLOCKED_META] = blockedMeta;
      patch[KEYS.SEEN_META] = seenMeta;
    }
    await write(patch);
    return changed;
  }

  function autoDeleteDays(settings) {
    if (!settings || !settings.seenAutoDelete) return 0;
    const days = Math.round(Number(settings.seenAutoDeleteDays));
    return isFinite(days) && days >= 1 ? days : 0;
  }

  function expiredSeen(seenTimes, seenMeta, days, now) {
    if (!days) return [];
    const limit = (now || Date.now()) - days * DAY_MS;
    return Object.keys(seenTimes).filter(id => {
      const time = recordedAt("seen", seenMeta[id]);
      return time !== null && time < limit;
    });
  }

  async function pruneSeen() {
    const stored = await read([KEYS.SETTINGS, KEYS.SEEN, KEYS.SEEN_META]);
    const days = autoDeleteDays(stored[KEYS.SETTINGS]);
    if (!days) return 0;
    const seenTimes = Object.assign({}, stored[KEYS.SEEN] || {});
    const seenMeta = Object.assign({}, stored[KEYS.SEEN_META] || {});
    const expired = expiredSeen(seenTimes, seenMeta, days);
    if (expired.length === 0) return 0;
    expired.forEach(id => {
      delete seenTimes[id];
      delete seenMeta[id];
    });
    await write({ [KEYS.SEEN]: seenTimes, [KEYS.SEEN_META]: seenMeta });
    return expired.length;
  }

  function dateFromFileName(name) {
    const text = String(name || "");
    const valid = (y, mo, d) => y >= 2015 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31;
    let m = text.match(/(\d{4})-(\d{2})-(\d{2})(?:[T _](\d{2})[-:.](\d{2})(?:[-:.](\d{2}))?)?/);
    if (m) {
      const [y, mo, d, h, mi, s] = m.slice(1).map(v => (v === undefined ? 0 : Number(v)));
      if (valid(y, mo, d) && h < 24 && mi < 60 && s < 60) return Date.UTC(y, mo - 1, d, h, mi, s);
    }
    m = text.match(/(?:^|[^\d])(20\d{2})(\d{2})(\d{2})(?:[^\d]|$)/);
    if (m) {
      const [y, mo, d] = m.slice(1).map(Number);
      if (valid(y, mo, d)) return Date.UTC(y, mo - 1, d);
    }
    return null;
  }

  function legacyDate(fileName, lastModified) {
    const candidates = [dateFromFileName(fileName), toMs(lastModified)].filter(value => value && value <= Date.now() + DAY_MS);
    return candidates.length > 0 ? Math.min(...candidates) : Date.now();
  }

  function dayStart(dateText) {
    if (!isDate(dateText)) return null;
    const [y, m, d] = dateText.split("-").map(Number);
    return new Date(y, m - 1, d).getTime();
  }

  function dayEnd(dateText) {
    const start = dayStart(dateText);
    return start === null ? null : start + DAY_MS - 1;
  }

  function travelOverlaps(entry, from, to) {
    if (!entry || !isDate(entry.ci) || !isDate(entry.co)) return false;
    if (from && entry.co < from) return false;
    if (to && entry.ci > to) return false;
    return true;
  }

  function roomUrl(listingId) {
    const digits = String(listingId || "").replace(/^listing_/, "");
    return /^\d+$/.test(digits) ? `https://www.airbnb.com/rooms/${digits}` : null;
  }

  root.WhereHistory = {
    KEYS,
    DAY_MS,
    DEFAULT_AUTO_DELETE_DAYS,
    isDate,
    toMs,
    periodFromUrl,
    hiddenEntry,
    normalizeHidden,
    normalizeSeen,
    touchSeen,
    recordedAt,
    stampMissing,
    dropOrphans,
    migrate,
    autoDeleteDays,
    expiredSeen,
    pruneSeen,
    dateFromFileName,
    legacyDate,
    dayStart,
    dayEnd,
    travelOverlaps,
    roomUrl
  };
})(typeof self !== "undefined" ? self : window);
