(() => {
  if (window.__whereBnbMapPins) return;
  window.__whereBnbMapPins = true;

  const CELL = 2000;
  const NEAR = 0.00005;
  const LOOSE = 0.0003;
  const MAX_LISTINGS = 6000;
  const API = /\/api\/v[23]\/[^?#]*(?:search|explore|stays|map)/i;
  const POINT_KEYS = ["coordinate", "coordinates", "location", "position", "latLng", "geo", "listingCoordinate"];
  const PRICE_KEY = /price|amount|rate\b|total|cost/i;
  const SKIP_KEYS = new Set(["children", "_owner", "_store", "return", "child", "sibling", "alternate", "stateNode", "ref", "key", "map", "projection"]);

  const listings = new Map();
  const overlays = new Set();
  const legacy = new Set();
  const marked = new Set();
  const legacyMarked = new Map();
  const announced = new Set();
  const advancedSeq = new WeakMap();
  const state = { ready: false, enabled: true, mode: "hide", hidden: new Set() };
  let grid = null;
  let drawing = null;
  let timer = 0;
  let seq = 0;
  let patchTries = 0;

  const num = value => {
    const n = typeof value === "string" ? parseFloat(value) : value;
    return typeof n === "number" && isFinite(n) ? n : null;
  };

  function pointOf(o) {
    if (!o || typeof o !== "object") return null;
    let lat = null;
    let lng = null;
    try {
      if (typeof o.lat === "function" && typeof o.lng === "function") {
        lat = num(o.lat());
        lng = num(o.lng());
      } else {
        lat = num(o.latitude != null ? o.latitude : o.lat);
        lng = num(o.longitude != null ? o.longitude : o.lng != null ? o.lng : o.lon);
      }
    } catch (e) {
      return null;
    }
    if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
    return { lat, lng };
  }

  function findPoint(o, depth) {
    const direct = pointOf(o);
    if (direct || depth <= 0 || !o || typeof o !== "object") return direct;
    for (const key of POINT_KEYS) {
      const value = o[key];
      if (value && typeof value === "object") {
        const found = findPoint(value, depth - 1);
        if (found) return found;
      }
    }
    return null;
  }

  function decodeId(value) {
    if (typeof value === "number") return Number.isSafeInteger(value) && value > 9999 ? String(value) : null;
    if (typeof value !== "string") return null;
    if (/^\d{5,20}$/.test(value)) return value;
    if (value.length < 16 || value.length > 120 || !/^[A-Za-z0-9+/=_-]+$/.test(value)) return null;
    try {
      const match = atob(value.replace(/-/g, "+").replace(/_/g, "/")).match(/Listing:(\d{5,20})$/);
      return match ? match[1] : null;
    } catch (e) {
      return null;
    }
  }

  function idFrom(node, parentKey) {
    for (const key of ["listingId", "listing_id", "listingIdStr"]) {
      const id = decodeId(node[key]);
      if (id) return id;
    }
    const raw = node.id;
    if (raw == null) return null;
    if (typeof raw === "string" && !/^\d+$/.test(raw)) return decodeId(raw);
    return /listing/i.test(String(node.__typename || "")) || /listing/i.test(parentKey) ? decodeId(raw) : null;
  }

  function priceTokens(text) {
    const out = [];
    const source = String(text || "");
    const re = /\d[\d.,'\s\u00a0\u202f]*\d|\d/g;
    let match;
    while ((match = re.exec(source))) {
      const digits = match[0].replace(/\D/g, "").replace(/^0+(?=\d)/, "");
      if (digits && digits.length <= 9) out.push(digits);
    }
    return out;
  }

  function collectPrices(node, inPrice, depth, out) {
    if (node == null || depth > 8 || out.size > 48) return;
    if (typeof node === "string") {
      if (inPrice && node.length < 200 && /\d/.test(node)) priceTokens(node).forEach(token => out.add(token));
      return;
    }
    if (typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(value => collectPrices(value, inPrice, depth + 1, out));
      return;
    }
    for (const key in node) collectPrices(node[key], inPrice || PRICE_KEY.test(key), depth + 1, out);
  }

  function record(id, point, item) {
    const key = `listing_${id}`;
    let entry = listings.get(key);
    if (!entry) {
      entry = { lat: point.lat, lng: point.lng, tokens: new Set(), at: 0 };
      listings.set(key, entry);
      grid = null;
    } else if (entry.lat !== point.lat || entry.lng !== point.lng) {
      entry.lat = point.lat;
      entry.lng = point.lng;
      grid = null;
    }
    entry.at = Date.now();
    if (item) {
      const tokens = new Set();
      collectPrices(item, false, 0, tokens);
      if (tokens.size) entry.tokens = tokens;
    }
  }

  function harvest(root) {
    let found = 0;
    const seen = new Set();
    const walk = (node, depth, item, parentKey) => {
      if (!node || typeof node !== "object" || depth > 64 || seen.has(node)) return;
      seen.add(node);
      if (Array.isArray(node)) {
        for (const value of node) if (value && typeof value === "object") walk(value, depth + 1, value, parentKey);
        return;
      }
      const id = idFrom(node, parentKey);
      if (id) {
        const point = findPoint(node, 2);
        if (point) {
          record(id, point, item || node);
          found++;
        }
      }
      for (const key in node) {
        const value = node[key];
        if (value && typeof value === "object") walk(value, depth + 1, item, key);
      }
    };
    walk(root, 0, null, "");
    return found;
  }

  function prune() {
    if (listings.size <= MAX_LISTINGS) return;
    const oldest = [...listings.entries()].sort((a, b) => a[1].at - b[1].at);
    oldest.slice(0, listings.size - MAX_LISTINGS).forEach(([id]) => listings.delete(id));
    grid = null;
  }

  function announce() {
    const fresh = [];
    listings.forEach((entry, id) => {
      if (announced.has(id)) return;
      announced.add(id);
      fresh.push(id);
    });
    if (fresh.length) window.postMessage({ __wbb: "pin-ids", ids: fresh }, location.origin);
  }

  function ingest(data) {
    if (!data || typeof data !== "object") return;
    let count = 0;
    try {
      count = harvest(data);
    } catch (e) {
      return;
    }
    if (!count) return;
    prune();
    announce();
    schedule();
  }

  const nativeFetch = window.fetch;
  if (typeof nativeFetch === "function") {
    window.fetch = function (...args) {
      const pending = nativeFetch.apply(this, args);
      try {
        const input = args[0];
        const url = typeof input === "string" ? input : input && typeof input.url === "string" ? input.url : String(input || "");
        if (API.test(url)) {
          pending.then(
            response => {
              if (response && response.ok) response.clone().json().then(ingest, () => {});
            },
            () => {}
          );
        }
      } catch (e) {}
      return pending;
    };
  }

  function readXhr() {
    try {
      if (this.status < 200 || this.status >= 300) return;
      if (this.responseType === "json") ingest(this.response);
      else if (!this.responseType || this.responseType === "text") ingest(JSON.parse(this.responseText));
    } catch (e) {}
  }

  const nativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    try {
      if (API.test(String(url))) this.addEventListener("load", readXhr);
    } catch (e) {}
    return nativeOpen.apply(this, arguments);
  };

  function scanScripts() {
    document.querySelectorAll('script[type="application/json"]').forEach(script => {
      if (script.__wbbPins) return;
      script.__wbbPins = true;
      const text = script.textContent || "";
      if (text.length < 200 || !/latitude|"lat"|coordinate/.test(text)) return;
      try {
        ingest(JSON.parse(text));
      } catch (e) {}
    });
  }

  function patchProjection(projection) {
    if (!projection || typeof projection !== "object") return;
    const proto = Object.getPrototypeOf(projection);
    const host = proto && proto !== Object.prototype && typeof proto.fromLatLngToDivPixel === "function" ? proto : projection;
    if (host.__wbbPinsProjection) return;
    try {
      Object.defineProperty(host, "__wbbPinsProjection", { value: true });
    } catch (e) {
      return;
    }
    ["fromLatLngToDivPixel", "fromLatLngToContainerPixel"].forEach(name => {
      const original = host[name];
      if (typeof original !== "function") return;
      try {
        host[name] = function (latLng) {
          if (drawing && latLng) {
            const point = pointOf(latLng);
            if (point) drawing.points.push(point);
          }
          return original.apply(this, arguments);
        };
      } catch (e) {}
    });
  }

  function settle(info, points, panes, before) {
    let changed = false;
    if (panes) {
      panes.forEach((pane, index) => {
        for (const child of pane.children) {
          if (!before[index].has(child) && !info.els.includes(child)) {
            info.els.push(child);
            changed = true;
          }
        }
      });
    }
    if (points.length) {
      const first = points[0];
      const multi = points.some(p => Math.abs(p.lat - first.lat) > 1e-9 || Math.abs(p.lng - first.lng) > 1e-9);
      if (multi !== info.multi) {
        info.multi = multi;
        changed = true;
      }
      if (!multi && (info.lat !== first.lat || info.lng !== first.lng)) {
        info.lat = first.lat;
        info.lng = first.lng;
        changed = true;
      }
    }
    if (changed) schedule();
  }

  function runHook(overlay, original, args) {
    const info = overlay.__wbbPin;
    let panes = null;
    let before = null;
    if (info && !info.els.length) {
      try {
        const all = overlay.getPanes && overlay.getPanes();
        panes = all ? Object.values(all).filter(node => node && node.nodeType === 1) : null;
        before = panes ? panes.map(pane => new Set(pane.children)) : null;
      } catch (e) {
        panes = null;
      }
    }
    const previous = drawing;
    const context = { points: [] };
    drawing = context;
    try {
      return original.apply(overlay, args);
    } finally {
      drawing = previous;
      if (info) settle(info, context.points, panes, before);
    }
  }

  function wrapHook(overlay, name) {
    const original = overlay[name];
    if (typeof original !== "function") return;
    overlay[name] = function () {
      return runHook(this, original, arguments);
    };
  }

  function track(overlay) {
    if (!overlay || overlays.has(overlay)) return;
    if (!overlay.__wbbPin) {
      const info = { els: [], lat: null, lng: null, multi: false, seq: ++seq };
      try {
        Object.defineProperty(overlay, "__wbbPin", { value: info, configurable: true });
      } catch (e) {
        return;
      }
      wrapHook(overlay, "onAdd");
      wrapHook(overlay, "draw");
    }
    overlays.add(overlay);
    schedule();
  }

  function untrack(overlay) {
    if (!overlays.delete(overlay)) return;
    const info = overlay.__wbbPin;
    if (info) info.els.forEach(clearElement);
    schedule();
  }

  function trackLegacy(marker, on) {
    if (on) {
      if (legacy.has(marker)) return;
      if (!marker.__wbbSeq) {
        try {
          Object.defineProperty(marker, "__wbbSeq", { value: ++seq });
        } catch (e) {}
      }
      legacy.add(marker);
      schedule();
    } else if (legacy.delete(marker)) {
      restoreLegacy(marker);
      schedule();
    }
  }

  function wrapSetMap(proto, handler) {
    const original = proto && proto.setMap;
    if (typeof original !== "function" || original.__wbbPins) return;
    const wrapped = function (map) {
      try {
        handler(this, !!map);
      } catch (e) {}
      return original.apply(this, arguments);
    };
    wrapped.__wbbPins = true;
    proto.setMap = wrapped;
  }

  function patchMaps() {
    const g = window.google && window.google.maps;
    const ready = !!(g && g.OverlayView && g.OverlayView.prototype);
    if (ready) {
      const proto = g.OverlayView.prototype;
      wrapSetMap(proto, (overlay, on) => (on ? track(overlay) : untrack(overlay)));
      const getProjection = proto.getProjection;
      if (typeof getProjection === "function" && !getProjection.__wbbPins) {
        const wrapped = function () {
          const projection = getProjection.apply(this, arguments);
          try {
            patchProjection(projection);
          } catch (e) {}
          return projection;
        };
        wrapped.__wbbPins = true;
        proto.getProjection = wrapped;
      }
      const mvc = g.MVCObject && g.MVCObject.prototype;
      if (mvc && typeof mvc.set === "function" && !mvc.set.__wbbPins) {
        const originalSet = mvc.set;
        const wrappedSet = function (key, value) {
          if (key === "map") {
            try {
              if (this instanceof g.OverlayView) {
                if (value) track(this);
                else untrack(this);
              } else if (g.Marker && this instanceof g.Marker) {
                trackLegacy(this, !!value);
              }
            } catch (e) {}
          }
          return originalSet.apply(this, arguments);
        };
        wrappedSet.__wbbPins = true;
        if (originalSet.__wbbWrapped) wrappedSet.__wbbWrapped = true;
        mvc.set = wrappedSet;
      }
    }
    if (g && g.Marker && g.Marker.prototype) wrapSetMap(g.Marker.prototype, trackLegacy);
    if (patchTries++ < 400 && (!ready || !(g && g.Marker))) setTimeout(patchMaps, ready ? 1500 : 200);
  }

  function cellKey(lat, lng) {
    return `${Math.floor(lat * CELL)}:${Math.floor(lng * CELL)}`;
  }

  function buildGrid() {
    grid = new Map();
    listings.forEach((entry, id) => {
      const key = cellKey(entry.lat, entry.lng);
      const bucket = grid.get(key);
      if (bucket) bucket.push(id);
      else grid.set(key, [id]);
    });
  }

  function nearby(lat, lng, radius) {
    if (!grid) buildGrid();
    const y = Math.floor(lat * CELL);
    const x = Math.floor(lng * CELL);
    const out = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = grid.get(`${y + dy}:${x + dx}`);
        if (!bucket) continue;
        bucket.forEach(id => {
          const entry = listings.get(id);
          if (entry && Math.abs(entry.lat - lat) <= radius && Math.abs(entry.lng - lng) <= radius) out.push(id);
        });
      }
    }
    return out;
  }

  const matchesPrice = (id, tokens) => {
    const entry = listings.get(id);
    return !!entry && tokens.some(token => entry.tokens.has(token));
  };

  function scanValue(value, allowed, found, depth, seen) {
    if (found.size > 1 || value == null || depth > 3) return;
    const type = typeof value;
    if (type === "string" || type === "number") {
      const id = decodeId(value);
      if (id && allowed.has(`listing_${id}`)) found.add(`listing_${id}`);
      return;
    }
    if (type !== "object" || seen.has(value) || value.nodeType || value === window || value.$$typeof) return;
    const g = window.google && window.google.maps;
    if (depth > 0 && g && g.MVCObject && value instanceof g.MVCObject) return;
    seen.add(value);
    let keys;
    try {
      keys = Object.keys(value);
    } catch (e) {
      return;
    }
    if (keys.length > 80) return;
    for (const key of keys) {
      if (SKIP_KEYS.has(key)) continue;
      let next;
      try {
        next = value[key];
      } catch (e) {
        continue;
      }
      if (typeof next === "function") continue;
      scanValue(next, allowed, found, depth + 1, seen);
      if (found.size > 1) return;
    }
  }

  function fiberOf(el) {
    const nodes = [el];
    const inner = el.querySelectorAll ? el.querySelectorAll("*") : [];
    for (let i = 0; i < inner.length && nodes.length < 30; i++) nodes.push(inner[i]);
    for (const node of nodes) {
      const key = Object.keys(node).find(k => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"));
      if (key) return node[key];
    }
    return null;
  }

  function directIds(pin, allowed) {
    const seen = new Set();
    if (pin.source && !pin.source.nodeType) {
      const found = new Set();
      scanValue(pin.source, allowed, found, 0, seen);
      if (found.size === 1) return [...found];
    }
    for (const el of pin.els) {
      let fiber = fiberOf(el);
      for (let level = 0; fiber && level < 30; level++, fiber = fiber.return) {
        const found = new Set();
        scanValue(fiber.memoizedProps, allowed, found, 0, seen);
        if (found.size === 1) return [...found];
        if (found.size > 1) return [];
      }
    }
    return [];
  }

  const labelOf = els => els.map(el => el.textContent || "").join(" ").slice(0, 200);

  function looksLikePin(el) {
    if (!el || !el.isConnected) return false;
    if (el.querySelectorAll("button, [role='button'], a[href]").length > 3) return false;
    const rect = el.getBoundingClientRect();
    return rect.width <= 400 && rect.height <= 200;
  }

  function advancedOrder(el) {
    let value = advancedSeq.get(el);
    if (!value) {
      value = ++seq;
      advancedSeq.set(el, value);
    }
    return value;
  }

  function collectPins() {
    const pins = [];
    overlays.forEach(overlay => {
      const info = overlay.__wbbPin;
      if (!info || info.multi || info.lat === null) return;
      let attached = true;
      try {
        attached = !overlay.getMap || !!overlay.getMap();
      } catch (e) {}
      if (!attached && !info.els.some(el => el.isConnected)) {
        overlays.delete(overlay);
        return;
      }
      const els = info.els.filter(looksLikePin);
      if (els.length) pins.push({ els, lat: info.lat, lng: info.lng, label: labelOf(els), seq: info.seq, source: overlay });
    });
    document.querySelectorAll("gmp-advanced-marker").forEach(el => {
      let point = null;
      try {
        point = pointOf(el.position);
      } catch (e) {}
      if (point && looksLikePin(el)) pins.push({ els: [el], lat: point.lat, lng: point.lng, label: labelOf([el]), seq: advancedOrder(el), source: null });
    });
    legacy.forEach(marker => {
      let point = null;
      let label = "";
      try {
        point = pointOf(marker.getPosition());
        const raw = marker.getLabel && marker.getLabel();
        label = [typeof raw === "string" ? raw : raw && raw.text, marker.getTitle && marker.getTitle()].filter(Boolean).join(" ");
      } catch (e) {}
      if (point) pins.push({ els: [], marker, lat: point.lat, lng: point.lng, label, seq: marker.__wbbSeq || 0, source: marker });
    });
    return pins;
  }

  const wasHidden = pin => (pin.marker ? (legacyMarked.has(pin.marker) ? 1 : 0) : pin.els.some(el => el.hasAttribute("data-wbb-pin")) ? 1 : 0);

  function clearElement(el) {
    if (el && el.hasAttribute && el.hasAttribute("data-wbb-pin")) el.removeAttribute("data-wbb-pin");
    marked.delete(el);
  }

  function applyLegacy(marker, mode) {
    let saved = legacyMarked.get(marker);
    if (!saved) {
      saved = { visible: true, opacity: 1, mode: null };
      try {
        saved.visible = marker.getVisible() !== false;
        const opacity = marker.getOpacity();
        saved.opacity = typeof opacity === "number" ? opacity : 1;
      } catch (e) {}
      legacyMarked.set(marker, saved);
    }
    if (saved.mode === mode) return;
    saved.mode = mode;
    try {
      if (mode === "hidden") {
        marker.setVisible(false);
      } else {
        marker.setVisible(saved.visible);
        marker.setOpacity(0.35);
      }
    } catch (e) {}
  }

  function restoreLegacy(marker) {
    const saved = legacyMarked.get(marker);
    if (!saved) return;
    legacyMarked.delete(marker);
    try {
      marker.setVisible(saved.visible);
      marker.setOpacity(saved.opacity);
    } catch (e) {}
  }

  function apply(wanted, legacyWanted) {
    Array.from(marked).forEach(el => {
      if (!wanted.get(el)) clearElement(el);
    });
    wanted.forEach((mode, el) => {
      if (!mode) {
        clearElement(el);
        return;
      }
      if (el.getAttribute("data-wbb-pin") !== mode) el.setAttribute("data-wbb-pin", mode);
      marked.add(el);
    });
    Array.from(legacyMarked.keys()).forEach(marker => {
      if (!legacyWanted.get(marker)) restoreLegacy(marker);
    });
    legacyWanted.forEach((mode, marker) => {
      if (mode) applyLegacy(marker, mode);
    });
  }

  function evaluate() {
    timer = 0;
    const wanted = new Map();
    const legacyWanted = new Map();
    if (!state.enabled || state.hidden.size === 0) {
      apply(wanted, legacyWanted);
      return;
    }
    const hiddenMode = state.mode === "grey" ? "grey" : "hidden";
    const decide = (pin, hide) => {
      const mode = hide ? hiddenMode : null;
      if (pin.marker) legacyWanted.set(pin.marker, mode);
      else pin.els.forEach(el => wanted.set(el, mode));
    };
    const groups = new Map();
    collectPins().forEach(pin => {
      const tokens = priceTokens(pin.label);
      let ids = nearby(pin.lat, pin.lng, NEAR);
      if (!ids.length) {
        const loose = tokens.length ? nearby(pin.lat, pin.lng, LOOSE).filter(id => matchesPrice(id, tokens)) : [];
        if (loose.length !== 1) return;
        ids = loose;
      }
      if (ids.length > 1 && tokens.length) {
        const priced = ids.filter(id => matchesPrice(id, tokens));
        if (priced.length) ids = priced;
      }
      const hiddenCount = ids.filter(id => state.hidden.has(id)).length;
      if (hiddenCount === 0 || hiddenCount === ids.length) {
        decide(pin, hiddenCount > 0);
        return;
      }
      const direct = directIds(pin, new Set(ids));
      if (direct.length === 1) {
        decide(pin, state.hidden.has(direct[0]));
        return;
      }
      const key = `${ids.slice().sort().join(",")}|${tokens.join(",")}`;
      const group = groups.get(key) || { ids, pins: [] };
      group.pins.push(pin);
      groups.set(key, group);
    });
    groups.forEach(group => {
      const visibleSlots = group.ids.filter(id => !state.hidden.has(id)).length;
      const hideCount = Math.max(0, group.pins.length - visibleSlots);
      group.pins
        .slice()
        .sort((a, b) => wasHidden(b) - wasHidden(a) || a.seq - b.seq)
        .forEach((pin, index) => decide(pin, index < hideCount));
    });
    apply(wanted, legacyWanted);
  }

  function schedule() {
    if (timer || !state.ready) return;
    timer = setTimeout(evaluate, 120);
  }

  window.addEventListener("message", event => {
    if (event.source !== window || !event.data || typeof event.data !== "object") return;
    const data = event.data;
    if (data.__wbb === "pin-state") {
      state.ready = true;
      state.enabled = data.enabled !== false;
      state.mode = data.mode === "grey" || data.mode === "greyout" ? "grey" : "hide";
      state.hidden = new Set(Array.isArray(data.hidden) ? data.hidden.filter(id => typeof id === "string") : []);
      schedule();
    } else if (data.__wbb === "pin-hello") {
      announced.clear();
      announce();
    }
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scanScripts, { once: true });
  else scanScripts();
  setTimeout(scanScripts, 4000);

  setInterval(() => {
    if (!state.ready) return;
    if (overlays.size || legacy.size || marked.size || legacyMarked.size || document.querySelector("gmp-advanced-marker")) schedule();
  }, 1500);

  patchMaps();
})();
