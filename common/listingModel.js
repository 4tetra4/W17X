(function (root) {
  if (root.WhereModel) return;

  const RECORD_GAP_MS = 6 * 3600000;

  const CURRENCIES = [
    ["R$", /R\$/],
    ["CA$", /CA\$/],
    ["A$", /A\$/],
    ["NZ$", /NZ\$/],
    ["MX$", /MX\$/],
    ["HK$", /HK\$/],
    ["S$", /S\$/],
    ["NT$", /NT\$/],
    ["US$", /US\$/],
    ["$", /\$/],
    ["€", /€|EUR/],
    ["£", /£|GBP/],
    ["¥", /¥|￥|JPY|CNY/],
    ["₹", /₹|INR/],
    ["₩", /₩|KRW/],
    ["₪", /₪/],
    ["฿", /฿/],
    ["₺", /₺|TL\b/],
    ["₱", /₱/],
    ["₫", /₫/],
    ["zł", /zł|PLN/],
    ["Kč", /Kč|CZK/],
    ["Ft", /Ft\b|HUF/],
    ["CHF", /CHF/],
    ["kr", /kr|SEK|NOK|DKK|ISK/],
    ["RM", /RM/],
    ["Rp", /Rp/],
    ["lei", /lei|RON/],
    ["R", /\bR\s?\d|ZAR/]
  ];

  const SUFFIX_CURRENCIES = new Set(["zł", "Kč", "Ft", "kr", "lei"]);

  function currencyOf(str) {
    if (!str || typeof str !== "string") return "";
    for (const [symbol, re] of CURRENCIES) {
      if (re.test(str)) return symbol;
    }
    return "";
  }

  function parseAmount(value) {
    if (typeof value === "number") return isFinite(value) && value > 0 ? value : null;
    if (!value || typeof value !== "string") return null;
    const m = value.replace(/[\u00a0\u202f\u2009]/g, " ").match(/\d[\d.,' ]*\d|\d/);
    if (!m) return null;
    let s = m[0].replace(/[' ]/g, "");
    const lastComma = s.lastIndexOf(",");
    const lastDot = s.lastIndexOf(".");
    const sepIdx = Math.max(lastComma, lastDot);
    if (sepIdx !== -1) {
      const sepChar = s[sepIdx];
      const decimals = s.length - sepIdx - 1;
      const sameCount = (s.match(sepChar === "." ? /\./g : /,/g) || []).length;
      const mixed = lastComma !== -1 && lastDot !== -1;
      if (decimals <= 2 && (sameCount === 1 || mixed)) {
        s = s.slice(0, sepIdx).replace(/[.,]/g, "") + "." + s.slice(sepIdx + 1);
      } else {
        s = s.replace(/[.,]/g, "");
      }
    }
    const v = parseFloat(s);
    return isFinite(v) && v > 0 ? v : null;
  }

  function formatAmount(amount, currency) {
    if (amount == null || !isFinite(amount)) return null;
    const num = Number(amount).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
    const cur = currency || "";
    if (SUFFIX_CURRENCIES.has(cur)) return `${num} ${cur}`;
    return `${cur}${num}`;
  }

  function periodFromUrl(url) {
    if (!url) return null;
    try {
      const u = new URL(url);
      const checkin = u.searchParams.get("check_in") || u.searchParams.get("checkin");
      const checkout = u.searchParams.get("check_out") || u.searchParams.get("checkout");
      if (checkin && checkout && /^\d{4}-\d{2}-\d{2}$/.test(checkin) && /^\d{4}-\d{2}-\d{2}$/.test(checkout)) return { checkin, checkout };
    } catch (e) {}
    return null;
  }

  function validPeriod(p) {
    return !!(p && p.checkin && p.checkout);
  }

  function samePeriod(a, b) {
    const va = validPeriod(a);
    const vb = validPeriod(b);
    if (!va && !vb) return true;
    if (!va || !vb) return false;
    return a.checkin === b.checkin && a.checkout === b.checkout;
  }

  function periodOf(details) {
    if (!details) return null;
    return validPeriod(details.bookingPeriod) ? details.bookingPeriod : periodFromUrl(details.url);
  }

  function withPeriod(url, period) {
    if (!url || !validPeriod(period)) return url;
    try {
      const u = new URL(url);
      u.searchParams.delete("checkin");
      u.searchParams.delete("checkout");
      u.searchParams.set("check_in", period.checkin);
      u.searchParams.set("check_out", period.checkout);
      return u.toString();
    } catch (e) {
      return url;
    }
  }

  function localDay(now) {
    const date = now == null ? new Date() : new Date(now);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function periodIsPast(period, now) {
    return validPeriod(period) && /^\d{4}-\d{2}-\d{2}$/.test(period.checkin) && period.checkin < localDay(now);
  }

  function rollPeriodForward(period, now) {
    if (!periodIsPast(period, now)) return null;
    const today = localDay(now);
    const [year, month, day] = period.checkin.split("-").map(Number);
    const startIn = target => Date.UTC(target, month - 1, Math.min(day, new Date(Date.UTC(target, month, 0)).getUTCDate()));
    const stamp = ms => new Date(ms).toISOString().slice(0, 10);
    const checkoutMs = Date.parse(`${period.checkout}T00:00:00Z`);
    const nights = Math.max(1, Math.round((checkoutMs - Date.UTC(year, month - 1, day)) / 86400000) || 1);
    let target = Math.max(year + 1, Number(today.slice(0, 4)));
    while (stamp(startIn(target)) < today) target += 1;
    const checkinMs = startIn(target);
    return { checkin: stamp(checkinMs), checkout: stamp(checkinMs + nights * 86400000) };
  }

  function newTracker(period) {
    return { period: validPeriod(period) ? { checkin: period.checkin, checkout: period.checkout } : null, startedAt: new Date().toISOString(), entries: [] };
  }

  function normalize(details) {
    if (!details || typeof details !== "object") return details;
    if (!validPeriod(details.bookingPeriod)) {
      const fromUrl = periodFromUrl(details.url);
      if (fromUrl) details.bookingPeriod = fromUrl;
    }
    const period = periodOf(details);
    if (!details.priceTracker || typeof details.priceTracker !== "object" || !Array.isArray(details.priceTracker.entries)) {
      const tracker = newTracker(period);
      const legacy = Array.isArray(details.priceHistory) ? details.priceHistory : [];
      legacy.forEach(h => {
        if (!h || !(h.price > 0) || !h.timestamp) return;
        if (h.bookingPeriod && !samePeriod(h.bookingPeriod, period)) return;
        tracker.entries.push({ price: h.price, formatted: h.formattedPrice || null, timestamp: h.timestamp });
      });
      const amount = parseAmount(details.price);
      if (tracker.entries.length === 0 && amount) {
        tracker.entries.push({ price: amount, formatted: details.price, timestamp: details.addedAt || new Date().toISOString() });
      }
      tracker.entries.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
      details.priceTracker = tracker;
    } else if (!samePeriod(details.priceTracker.period, period)) {
      details.priceTracker = newTracker(period);
    }
    delete details.priceHistory;
    if (details.price && !details.priceAmount) {
      details.priceAmount = parseAmount(details.price);
      details.currency = details.currency || currencyOf(details.price);
    }
    return details;
  }

  function recordPrice(details, formatted, period, options) {
    const opts = options || {};
    if (!details) return false;
    normalize(details);
    const amount = parseAmount(formatted);
    if (!amount) return false;
    const target = periodOf(details);
    if (validPeriod(target)) {
      if (!validPeriod(period) || !samePeriod(target, period)) return false;
    } else if (validPeriod(period)) {
      details.bookingPeriod = { checkin: period.checkin, checkout: period.checkout };
    }
    const currentPeriod = periodOf(details);
    if (!details.priceTracker || !samePeriod(details.priceTracker.period, currentPeriod)) {
      details.priceTracker = newTracker(currentPeriod);
    }
    const entries = details.priceTracker.entries;
    const now = Date.now();
    const last = entries[entries.length - 1];
    if (!last || last.price !== amount || now - new Date(last.timestamp).getTime() > RECORD_GAP_MS || opts.force) {
      entries.push({ price: amount, formatted: String(formatted).trim(), timestamp: new Date(now).toISOString() });
    }
    details.price = String(formatted).trim();
    details.priceAmount = amount;
    details.currency = currencyOf(formatted) || details.currency || "";
    details.priceStatus = "ok";
    details.priceCheckedAt = new Date(now).toISOString();
    details.isUnavailable = false;
    delete details.priceIssue;
    return true;
  }

  function markUnavailable(details) {
    if (!details) return;
    normalize(details);
    details.isUnavailable = true;
    details.price = null;
    details.priceAmount = null;
    details.priceStatus = "unavailable";
    details.priceCheckedAt = new Date().toISOString();
    delete details.priceIssue;
  }

  function setPeriod(details, period) {
    if (!details || !validPeriod(period)) return;
    details.bookingPeriod = { checkin: period.checkin, checkout: period.checkout };
    details.url = withPeriod(details.url, period);
    details.priceTracker = newTracker(period);
    details.price = null;
    details.priceAmount = null;
    details.priceStatus = "pending";
    details.isUnavailable = false;
    delete details.priceIssue;
    details.cancellation = null;
    details.freeCancellation = null;
    details.needsRefresh = true;
    delete details.manualPrice;
    delete details.priceHistory;
    if (details.manualOverrides) {
      delete details.manualOverrides.price;
      delete details.manualOverrides.freeCancellation;
      delete details.manualOverrides.bookingPeriod;
    }
  }

  function history(details) {
    if (!details) return [];
    normalize(details);
    return details.priceTracker.entries.filter(e => e && e.price > 0 && e.timestamp).slice().sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  }

  function formatShortDate(iso) {
    if (!iso) return "";
    const d = new Date(`${iso}T12:00:00`);
    if (isNaN(d.getTime())) return iso;
    const opts = { day: "numeric", month: "short" };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
    return d.toLocaleDateString("en-GB", opts);
  }

  const withoutBefore = text => String(text).replace(/^\s*before\s+/i, "");

  function cancellationView(details) {
    const d = details || {};
    const overrides = d.manualOverrides || {};
    if (overrides.freeCancellation) {
      const v = d.freeCancellation;
      if (v === false || v === "No") return { kind: "none", label: "No", value: false, title: "Set manually: no free cancellation" };
      if (typeof v === "string" && v && v !== "Yes" && v !== "Available") return { kind: "free", label: withoutBefore(v), value: true, title: `Set manually: free cancellation (${v})` };
      return { kind: "free", label: "Yes", value: true, title: "Set manually: free cancellation" };
    }
    if (d.isRemoved) return { kind: "na", label: "N/A", value: null, title: "This property is no longer on Airbnb, so there is no cancellation policy to show" };
    if (d.isUnavailable) return { kind: "na", label: "N/A", value: null, title: "Not available for the selected dates, so there is no cancellation policy to show" };
    const c = d.cancellation;
    if (c && c.status) {
      switch (c.status) {
        case "free":
          if (c.until && new Date(`${c.until}T23:59:59`) < new Date()) {
            return { kind: "none", label: `Expired ${formatShortDate(c.until)}`, value: false, title: `The free cancellation deadline (${formatShortDate(c.until)}) has passed` };
          }
          return c.until
            ? { kind: "free", label: formatShortDate(c.until), value: true, title: `Full refund if you cancel before ${formatShortDate(c.until)}${c.text ? `\n\n${c.text}` : ""}` }
            : { kind: "free", label: "Yes", value: true, title: c.text || "Free cancellation" };
        case "hours":
          return { kind: "hours", label: `${c.hours || 24}h only`, value: false, title: `Free cancellation only within ${c.hours || 24} hours of booking, which in practice is not a free cancellation${c.text ? `\n\n${c.text}` : ""}` };
        case "partial":
          return { kind: "partial", label: "Partial refund", value: false, title: `No free cancellation, only a partial refund${c.text ? `\n\n${c.text}` : ""}` };
        case "none":
          return { kind: "none", label: "No", value: false, title: c.text || "Non-refundable" };
        default:
          break;
      }
    }
    const legacy = d.freeCancellation;
    if (legacy === false || legacy === "No") return { kind: "none", label: "No", value: false, title: "No free cancellation" };
    if (typeof legacy === "string" && legacy && legacy !== "Yes" && legacy !== "Available") return { kind: "free", label: withoutBefore(legacy), value: true, title: `Free cancellation before ${withoutBefore(legacy)}` };
    if (legacy) return { kind: "free", label: "Yes", value: true, title: "Free cancellation" };
    if (!periodOf(d)) return { kind: "unknown", label: "?", value: null, title: "Add travel dates to see the cancellation policy" };
    return { kind: "unknown", label: "?", value: null, title: "Not retrieved yet. Click to set it manually." };
  }

  function markRemoved(details) {
    if (!details) return;
    markUnavailable(details);
    details.isRemoved = true;
    details.removedAt = details.removedAt || new Date().toISOString();
    details.cancellation = null;
    if (!(details.manualOverrides && details.manualOverrides.freeCancellation)) details.freeCancellation = null;
  }

  function clearRemoved(details) {
    if (!details || !details.isRemoved) return;
    details.isRemoved = false;
    details.isUnavailable = false;
    if (details.priceStatus === "unavailable") details.priceStatus = "unknown";
    delete details.removedAt;
  }

  const isOffMarket = details => !!(details && (details.isUnavailable === true || details.isRemoved === true));

  const COORDINATE = "(-?\\d{1,3}\\.\\d+)";
  const BETWEEN_KEYS = '\\s*,\\s*(?:"[\\w$@-]{1,40}"\\s*:\\s*(?:"[^"]{0,120}"|null|true|false|-?[\\d.]+)\\s*,\\s*){0,4}';
  const coordinateField = names => `"(?:${names})"\\s*:\\s*"?${COORDINATE}"?`;
  const LATITUDE = coordinateField("lat|latitude|listingLat");
  const LONGITUDE = coordinateField("lng|lon|longitude|listingLng");
  const POSITION_PATTERNS = [
    { source: LATITUDE + BETWEEN_KEYS + LONGITUDE, lat: 1, lng: 2 },
    { source: LONGITUDE + BETWEEN_KEYS + LATITUDE, lat: 2, lng: 1 }
  ];
  const POSITION_ANCHORS = ["LOCATION_DEFAULT", "LocationSection", "application/ld+json", '"geo"', "listingLat"];

  function formatPosition(lat, lng) {
    const la = parseFloat(lat);
    const ln = parseFloat(lng);
    if (!isFinite(la) || !isFinite(ln) || Math.abs(la) > 90 || Math.abs(ln) > 180 || (la === 0 && ln === 0)) return null;
    return `${la.toFixed(5)},${ln.toFixed(5)}`;
  }

  function positionFromText(text) {
    if (!text || typeof text !== "string") return null;
    const variants = text.includes('\\"') ? [text, text.replace(/\\"/g, '"')] : [text];
    for (const variant of variants) {
      for (const { source, lat, lng } of POSITION_PATTERNS) {
        let checked = 0;
        for (const match of variant.matchAll(new RegExp(source, "g"))) {
          const position = formatPosition(match[lat], match[lng]);
          if (position) return position;
          if (++checked >= 20) break;
        }
      }
    }
    return null;
  }

  const BED_KEYS = ["king", "queen", "double", "sofa", "bunk", "single"];
  const BED_RULES = [
    ["bunk", /bunk|etagenbett|stockbett|superpos|litera|castello|emeletes|stapelbed|pi[eę]trow|beliche|patrov/i],
    ["sofa", /sofa|couch|canap|divano|kanap[eé]|bankstel|slaapbank|futon|day ?bed|daybed|sof[aá]/i],
    ["king", /king/i],
    ["queen", /queen/i],
    ["double", /double|\bfull\b|doppel|matrimonial|doble|casal|francia|k[eé]tszem[eé]lyes|tweepersoons|podw[oó]jn|dvoul[uů]žk|dobbelt|dubbel/i],
    ["single", /single|twin|einzel|simple|individual|singolo|solteiro|egyszem[eé]lyes|eenpersoons|pojedyncz|jednol[uů]žk|enkelt|toddler|kinderbett|lit enfant/i]
  ];
  const BED_WORD_NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const BED_NOUN = /\b(?:beds?|bett(?:en)?|lits?|camas?|lett[oi]|[aá]gy(?:ak)?|bed(?:den)?|łóżk[oa]|łóżek|postel[ei]?|s[aä]ng(?:ar)?|seng(?:er)?|sofa|couch|futon|litera|beliche)\b|bett\b|bed\b|[aá]gy\b/i;
  const BED_EXCLUDE = /\b(?:crib|cot|cots|cribs|air mattress|floor mattress|hammock|water ?bed|bassinet|reisebett|babybett|kinderbett|lit b[eé]b[eé]|cuna)\b/i;

  const emptyBeds = () => ({ king: 0, queen: 0, double: 0, sofa: 0, bunk: 0, single: 0 });
  const bedTotal = beds => (beds ? BED_KEYS.reduce((sum, key) => sum + (Number(beds[key]) || 0), 0) : 0);

  function bedPhraseType(phrase) {
    if (BED_EXCLUDE.test(phrase)) return null;
    for (const [type, re] of BED_RULES) if (re.test(phrase)) return type;
    return null;
  }

  function bedsFromPhrases(list) {
    const beds = emptyBeds();
    let found = false;
    (list || []).forEach(raw => {
      String(raw == null ? "" : raw)
        .replace(/[\u00a0\u202f]/g, " ")
        .split(/\s*(?:,|;|\n|·|•|\||\+|\s(?:and|und|et|y|e|és|en|i|og|och)\s)\s*/i)
        .forEach(part => {
          const phrase = part.trim();
          if (!phrase || phrase.length > 60) return;
          const m = phrase.match(/^(\d{1,2}|[a-z]+)\s*[x×]?\s+(.+)$/i);
          if (!m) return;
          const count = /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : BED_WORD_NUMBERS[m[1].toLowerCase()];
          if (!count || count > 30) return;
          const rest = m[2];
          if (!BED_NOUN.test(rest) && !/sofa|couch|futon|litera|beliche|bunk/i.test(rest)) return;
          const type = bedPhraseType(rest);
          if (!type) return;
          beds[type] += count;
          found = true;
        });
    });
    return found ? beds : null;
  }

  function balancedJsonAt(text, start) {
    const open = text[start];
    const close = open === "{" ? "}" : open === "[" ? "]" : "";
    if (!close) return null;
    let depth = 0;
    let inString = false;
    const limit = Math.min(text.length, start + 400000);
    for (let i = start; i < limit; i++) {
      const c = text[i];
      if (inString) {
        if (c === "\\") i++;
        else if (c === '"') inString = false;
        continue;
      }
      if (c === '"') inString = true;
      else if (c === "{" || c === "[") depth++;
      else if (c === "}" || c === "]") {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(text.slice(start, i + 1));
          } catch (e) {
            return null;
          }
        }
      }
    }
    return null;
  }

  function jsonValuesFor(text, key) {
    const values = [];
    if (!text) return values;
    const needle = `"${key}":`;
    let index = text.indexOf(needle);
    while (index !== -1 && values.length < 6) {
      let start = index + needle.length;
      while (start < text.length && /\s/.test(text[start])) start++;
      const value = balancedJsonAt(text, start);
      if (value) values.push(value);
      index = text.indexOf(needle, start);
    }
    return values;
  }

  function stopPhrases(stop) {
    const phrases = [];
    if (!stop || typeof stop !== "object") return phrases;
    const desc = stop.description;
    if (desc && Array.isArray(desc.descriptions)) desc.descriptions.forEach(d => d && d.text && phrases.push(d.text));
    else if (desc && typeof desc.text === "string") phrases.push(desc.text);
    else if (typeof desc === "string") phrases.push(desc);
    if (!phrases.length && typeof stop.subtitle === "string") phrases.push(stop.subtitle);
    if (!phrases.length && Array.isArray(stop.bedTypes)) stop.bedTypes.forEach(b => b && phrases.push(b.title || b.text || ""));
    return phrases;
  }

  function signatureOf(value) {
    try {
      return JSON.stringify(value);
    } catch (e) {
      return String(Math.random());
    }
  }

  function stopsMatchListing(stops, listingId) {
    const id = String(listingId || "").replace(/\D/g, "");
    if (!id) return true;
    const ids = stops.map(stop => (stop && typeof stop.id === "string" ? stop.id : "")).filter(Boolean);
    if (!ids.length) return true;
    return ids.some(stopId => stopId.split("-")[0] === id);
  }

  function bedsFromText(text, listingId) {
    if (!text || typeof text !== "string") return null;
    const seen = new Set();
    for (const value of jsonValuesFor(text, "sleepingArrangements")) {
      const sig = signatureOf(value);
      if (seen.has(sig)) continue;
      seen.add(sig);
      const stops = Array.isArray(value) ? value : Array.isArray(value.stops) ? value.stops : Array.isArray(value.arrangementDetails) ? value.arrangementDetails : [];
      if (!stopsMatchListing(stops, listingId)) continue;
      const phrases = stops.flatMap(stopPhrases);
      const beds = bedsFromPhrases(phrases);
      if (beds) return beds;
    }
    for (const value of jsonValuesFor(text, "arrangementDetails")) {
      if (!Array.isArray(value)) continue;
      const beds = bedsFromPhrases(value.flatMap(stopPhrases));
      if (beds) return beds;
    }
    return null;
  }

  function positionFromHtml(html, allowAnyMatch) {
    if (!html || typeof html !== "string") return null;
    for (const anchor of POSITION_ANCHORS) {
      let index = html.indexOf(anchor);
      for (let seen = 0; index !== -1 && seen < 12; seen++) {
        const position = positionFromText(html.slice(index, index + 20000));
        if (position) return position;
        index = html.indexOf(anchor, index + anchor.length);
      }
    }
    return allowAnyMatch ? positionFromText(html) : null;
  }

  const AMENITY_GROUPS = {
    parking: [9, 22, 23, 282, 212, 213],
    washer: [33],
    evcharger: [97],
    aircon: [5, 140, 142],
    fireplace: [27, 592, 449],
    pool: [7, 239, 258, 259, 367, 254, 240, 458, 538, 539, 238, 241, 242, 243, 498, 584],
    luggage: [103, 483],
    bbq: [99, 216, 217, 218, 332, 184, 186],
    terrace: [180, 181, 577, 532, 100],
    garden: [255, 280, 179, 182, 183, 184, 510, 575],
    firepit: [219],
    iron: [46],
    dishwasher: [92],
    beach: [381, 155, 674, 134, 132, 133],
    checkin: [51, 52, 53, 54, 43],
    kingbed: [1000],
    psxbox: [75, 596, 517, 503],
    desk: [149, 47],
    attic: [374],
    bikes: [201]
  };

  const MAX_AMENITY_NAMES = 200;
  const MAX_AMENITY_ATTEMPTS = 3;
  const END = "(?![\\p{L}\\p{N}])";
  const words = source => new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})`, "iu");

  const AMENITY_TERMS = {
    parking: [
      words("free [a-z ]{0,28}(?:parking|garage|carport)|kostenlose[rs]? park\\p{L}*|parking gratuit|stationnement gratuit|(?:aparcamiento|estacionamiento|parking) gratuito|parcheggio gratuito|estacionamento gratuito|gratis park\\p{L}*|ingyenes \\p{L}*parkol\\p{L}*|(?:bezpłatny|darmowy) parking|parkování zdarma|ilmainen pysäköinti|ücretsiz \\p{L}*otopark"),
      /無料駐車|무료 주차|免费停车|免費停車/
    ],
    washer: [
      words(`washer${END}|washing machine|lavadora|lave-linge|machine à laver|waschmaschine|lavatrice|wasmachine|mosógép|pralka|pračka|práčka|tvättmaskin|vaskemaskin|pesukone|çamaşır makinesi|máquina de lavar(?! lou| loi)|πλυντήριο ρούχων|mesin cuci`),
      /洗濯機|세탁기|洗衣机|洗衣機/
    ],
    evcharger: [
      words("ev charger|electric vehicle charg\\p{L}*|ladestation|borne de recharge|chargeur (?:pour )?v[ée]hicules? [ée]lectriques?|cargador (?:para|de) (?:vehículos|coches) eléctricos|caricatore per veicoli elettrici|colonnina di ricarica|carregador (?:para|de) (?:veículos|carros) elétricos|oplaadpunt|laadpaal|elektromos \\p{L}*töltő|ładowarka (?:do )?(?:pojazdów|samochodów) elektrycznych|nabíječka (?:pro )?elektromobil\\p{L}*|laddstation|elbillader|ladestander|latauspiste"),
      /EV充電|전기차 충전|电动汽车充电|電動車充電/
    ],
    aircon: [
      words(`air[ -]?condition\\p{L}*|a/?c${END}|central air|klimaanlage|climatisation|climatiseur|aire acondicionado|aria condizionata|ar[ -]condicionado|airco${END}|légkondi\\p{L}*|klíma${END}|klimatyzacja|klimatizace|luftkonditionering|klimaanlegg|ilmastointi|klima${END}`),
      /エアコン|에어컨|空调|空調|冷氣/
    ],
    fireplace: [
      words(`fireplace|kamin|cheminée|chimenea|camino interno|caminetto|lareira|open haard|haard${END}|kandalló|kominek|krb${END}|öppen spis|peis${END}|pejs${END}|takka${END}|şömine`),
      /暖炉|벽난로|壁炉|壁爐/
    ],
    pool: [
      words(`pool(?! table|billard|tisch| toys| view)|swimming ?pool|schwimmbad|schwimmbecken|piscine|piscina|zwembad|medence|úszómedence|basen${END}|bazén|bassäng|basseng|svømmebasseng|uima-allas|havuz`),
      /プール|수영장|游泳池|泳池/
    ],
    luggage: [words(`luggage|gepäck\\p{L}*|bagages?${END}|equipaje|bagagli|bagagem|csomag\\p{L}*|bagaż\\p{L}*|zavazadel|bagasje|matkatavar\\p{L}*|bavul`), /荷物|수하물|짐 보관|行李/],
    bbq: [words("bbq|barbecue|barbeque|grill\\p{L}*|barbacoa|parrilla|churrasqueira|asador"), /バーベキュー|바비큐|烧烤|燒烤/],
    terrace: [
      words(`patio|balcon\\p{L}*|balkon\\p{L}*|terrace|terrasse|terraza|terrazza|terraço|terras${END}|terasz|erkély|taras${END}|terasa|terrass${END}|veranda|loggia|parveke|teras${END}`),
      /テラス|バルコニー|パティオ|테라스|발코니|露台|阳台|陽台/
    ],
    garden: [
      words(`garden|backyard|yard${END}|garten|jardin|jardín|giardino|jardim|quintal|tuin${END}|kert${END}|udvar|ogród|zahrada|trädgård|hage${END}|puutarha|piha${END}|bahçe`),
      /庭|정원|마당|花园|花園|后院|後院/
    ],
    firepit: [
      words("fire ?pit|feuerstelle|feuerschale|brasero|foyer extérieur|hoguera|zona de fogata|braciere|fogueira|vuurplaats|vuurkorf|tűzrakó\\p{L}*|palenisko|ohniště|eldstad|bålplass|bålsted|nuotiopaikka"),
      /焚き火|화덕|火坑|篝火/
    ],
    iron: [
      words(`iron${END}|bügeleisen|fer à repasser|plancha${END}(?! de pelo)|ferro da stiro|ferro de (?:passar|engomar)|strijkijzer|vasaló|żelazko|žehlička|strykjärn|strykejern|strygejern|silitysrauta|ütü${END}`),
      /アイロン|다리미|熨斗/
    ],
    dishwasher: [
      words("dishwasher|geschirrspül\\p{L}*|spülmaschine|lave-vaisselle|lavavajillas|lavastoviglie|lava-louças?|máquina de lavar lou?i?ça|vaatwasser|vaatwasmachine|mosogatógép|zmywarka|myčka|diskmaskin|oppvaskmaskin|opvaskemaskine|astianpesukone|bulaşık makinesi"),
      /食洗機|食器洗|식기세척기|洗碗机|洗碗機/
    ],
    beach: [words(`beach\\p{L}*|strand\\p{L}*|plage${END}|playa${END}|spiaggia|praia|plaż\\p{L}*|pláž\\p{L}*|waterfront|lake access|ranta${END}|plaj${END}`), /ビーチ|해변|海滩|海灘|沙滩|沙灘/],
    checkin: [
      words("self[ -]check-?in|lockbox|keypad|smart ?lock|selbst-?check-?in|schlüsselbox|schlüsseltresor|arrivée autonome|boîte à clé\\p{L}*|llegada autónoma|caja de seguridad para llaves|check-in autonomo|check-in automático|zelf inchecken|sleutelkluis\\p{L}*|önálló bejelentkezés|kulcsszéf|samodzielne zameldowanie|samoobslužn\\p{L}* (?:check-in|příjezd)|självincheckning|selvinnsjekk|selvindtjekning|itsenäinen sisäänkirjautuminen"),
      /セルフチェックイン|셀프 체크인|自助入住/
    ],
    psxbox: [
      words(`game console|games console|gaming console|playstation|ps[2345]${END}|xbox|nintendo|wii${END}|spielkonsole|console de jeux|consola de (?:video)?juegos|videoconsola|console per videogiochi|console de (?:video ?)?jogos|videogame|spelcomputer|spelconsole|játékkonzol|konsola do gier|herní konzole|spelkonsol|spillkonsoll|spillekonsol|pelikonsoli|oyun konsolu`),
      /ゲーム機|게임 콘솔|게임기|游戏机|遊戲機/
    ],
    desk: [
      words(`dedicated workspace|workspace|(?<!front )desk${END}|laptop[- ]friendly|arbeitsplatz|arbeitsbereich|schreibtisch|espace de travail|bureau${END}|zona de trabajo|espacio de trabajo|escritorio|spazio di lavoro|scrivania|espaço de trabalho|escrivaninha|secretária|werkplek|munkaterület|íróasztal|miejsce do pracy|biurko|pracovní prostor|arbetsyta|arbeidsplass|arbejdsplads|työtila|çalışma alanı`),
      /ワークスペース|업무 전용 공간|工作区|工作空間/
    ],
    attic: [words(`attic|loft${END}|dachboden|dachgeschoss|grenier|mansarde${END}|ático|buhardilla|mansarda|soffitta|sótão|zolder|tetőtér|padlás|poddasze|podkroví`)],
    bikes: [
      words(`bikes?${END}|bicycles?${END}|fahrr[aä]d\\p{L}*|vélos?${END}|bicicletas?${END}|biciclett[ae]|fiets\\p{L}*|kerékpár\\p{L}*|bicikli\\p{L}*|rower\\p{L}*|jízdní kol\\p{L}*|cyklar|cykler${END}|sykler|polkupyör\\p{L}*|bisiklet\\p{L}*`),
      /自転車|자전거|自行车|腳踏車|單車/
    ]
  };

  const listOf = value => (Array.isArray(value) ? value : []);

  function amenityCode(id, listingNumber) {
    const text = String(id == null ? "" : id);
    const listing = String(listingNumber || "").replace(/\D/g, "");
    const match =
      (listing ? text.match(new RegExp(`_(\\d{1,4})_${listing}(?!\\d)`)) : null) ||
      text.match(/_(\d{1,4})_\d{4,}(?!\d)/) ||
      text.match(/^(\d{1,4})$/) ||
      text.match(/_(\d{1,4})(?:-[a-z-]+)?$/i);
    const code = match ? parseInt(match[1], 10) : 0;
    return code > 0 && code !== 1000 ? code : null;
  }

  function cleanAmenityName(text) {
    const name = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
    return name.length > 0 && name.length <= 90 ? name : "";
  }

  const amenitiesKnown = details => !!details && details.extractedFromPage === true && listOf(details.amenityCodes).length + listOf(details.amenityNames).length > 0;
  const amenitiesPending = details => !!details && !amenitiesKnown(details) && (details.amenityAttempts || 0) < MAX_AMENITY_ATTEMPTS;

  function amenityState(details, type) {
    if (!details) return null;
    const codes = listOf(details.amenityCodes);
    const names = listOf(details.amenityNames);
    const fallback = amenitiesKnown(details) ? false : null;
    if (type === "netflix") return details.hasNetflix || names.some(name => /netflix/i.test(name)) ? true : fallback;
    if (type === "kingbed" && details.beds && details.beds.king > 0) return true;
    if (type === "checkin" && details.selfCheckin === true) return true;
    if (listOf(AMENITY_GROUPS[type]).some(code => codes.includes(code))) return true;
    const terms = AMENITY_TERMS[type];
    if (terms && names.some(name => terms.some(term => term.test(name)))) return true;
    return fallback;
  }

  function mergeAmenities(merged, details) {
    const union = (a, b) => Array.from(new Set([...listOf(a), ...listOf(b)]));
    const codes = listOf(details.amenityCodes);
    const names = listOf(details.amenityNames).slice(0, MAX_AMENITY_NAMES);
    const found = codes.length + names.length > 0;
    const hadComplete = amenitiesKnown(merged);
    if (found && details.extractedFromPage === true) {
      merged.amenityCodes = codes;
      merged.amenityNames = names;
      merged.selfCheckin = !!details.selfCheckin;
      merged.hasNetflix = !!details.hasNetflix;
      merged.extractedFromPage = true;
      merged.amenityAttempts = 0;
      return;
    }
    merged.amenityCodes = union(merged.amenityCodes, codes);
    merged.amenityNames = union(merged.amenityNames, names).slice(0, MAX_AMENITY_NAMES);
    if (found) {
      merged.selfCheckin = !!(merged.selfCheckin || details.selfCheckin);
      merged.hasNetflix = !!(merged.hasNetflix || details.hasNetflix);
    }
    merged.extractedFromPage = hadComplete;
    if (!hadComplete) merged.amenityAttempts = (merged.amenityAttempts || 0) + 1;
  }

  root.WhereModel = {
    AMENITY_GROUPS,
    MAX_AMENITY_NAMES,
    amenityCode,
    cleanAmenityName,
    amenitiesKnown,
    amenitiesPending,
    amenityState,
    mergeAmenities,
    currencyOf,
    parseAmount,
    formatAmount,
    periodFromUrl,
    periodOf,
    validPeriod,
    samePeriod,
    periodIsPast,
    rollPeriodForward,
    withPeriod,
    normalize,
    recordPrice,
    markUnavailable,
    markRemoved,
    clearRemoved,
    isOffMarket,
    formatPosition,
    positionFromText,
    positionFromHtml,
    BED_KEYS,
    emptyBeds,
    bedTotal,
    bedsFromPhrases,
    bedsFromText,
    setPeriod,
    history,
    cancellationView,
    formatShortDate
  };
})(typeof self !== "undefined" ? self : window);
