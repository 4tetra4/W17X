(() => {
  if (window.WhereMapKit) return;

  const overlayIcons = {
    transit: '<svg viewBox="0 0 230 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g><g><rect fill="#edf0f4" width="230" height="140"/><rect fill="#d3ebda" x="-10" y="-10" width="95" height="50" rx="12" ry="12"/><path fill="#cfe6f5" d="M150,150c10-38,50-50,95-44v44h-95Z"/><g><path fill="none" stroke="#fff" stroke-width="9" d="M-10,25h250"/><path fill="none" stroke="#fff" stroke-width="9" d="M-10,120h250"/><path fill="none" stroke="#fff" stroke-width="9" d="M30-10v160"/><path fill="none" stroke="#fff" stroke-width="9" d="M130-10v160"/><path fill="none" stroke-width="6" stroke="#fff" d="M-10,150L90,50,170-10"/></g><path fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="6.5" stroke="#1e88e5" d="M-10,92h80l40-40h130"/><path fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="6.5" stroke="#8e24aa" d="M-10,52h60l40,40h150"/><path stroke="#e53935" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="6.5" d="M170-10v160"/><circle fill="#fff" stroke-width="2.5" stroke="#37474f" cx="80" cy="82" r="7"/><circle fill="#fff" stroke-width="2.5" stroke="#37474f" cx="170" cy="52" r="6"/><circle fill="#fff" stroke-width="2.5" stroke="#37474f" cx="170" cy="92" r="6"/><circle fill="#fff" stroke="#1e88e5" stroke-width="2.5" cx="22" cy="92" r="4.5"/><circle fill="#fff" stroke-width="2.5" stroke="#8e24aa" cx="22" cy="52" r="4.5"/><circle fill="#fff" stroke-width="2.5" stroke="#8e24aa" cx="212" cy="92" r="4.5"/><g><rect x="191" y="11.5" width="30" height="30" rx="9" ry="9"/><rect stroke-width="2.5" stroke="#fff" fill="#1e88e5" x="191" y="9" width="30" height="30" rx="9" ry="9"/><text fill="#fff" font-family="Arial-BoldMT, Arial" font-size="19" font-weight="700" transform="translate(198.09 30.26)"><tspan x="0" y="0">M</tspan></text></g><g><rect x="15" y="103.5" width="30" height="30" rx="9" ry="9"/><rect stroke-width="2.5" stroke="#fff" fill="#1e88e5" x="15" y="101" width="30" height="30" rx="9" ry="9"/><g><rect fill="#fff" x="23" y="107.69" width="14" height="14" rx="3.06" ry="3.06"/><rect fill="#1e88e5" x="24.75" y="109.88" width="10.5" height="5.25" rx="1.05" ry="1.05"/><circle fill="#1e88e5" cx="26.94" cy="118.19" r="1.14"/><circle fill="#1e88e5" cx="33.06" cy="118.19" r="1.14"/><rect fill="#fff" x="24.31" y="121.25" width="2.62" height="2.8" rx=".88" ry=".88"/><rect fill="#fff" x="33.06" y="121.25" width="2.62" height="2.8" rx=".88" ry=".88"/></g></g><rect fill="none" x=".75" y=".75" width="228.5" height="138.5" rx="17.5" ry="17.5"/></g></g></svg>',
    bike: '<svg viewBox="0 0 230 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g><g><rect fill="#f4f6f8" width="230" height="140"/><path fill="#d1fae5" d="M0,55c76.67-13.33,153.33-5.67,230,23v62H0V55Z"/><rect fill="#e5e7eb" x="10" y="8" width="60" height="34" rx="5" ry="5"/><rect fill="#e5e7eb" x="80" y="8" width="65" height="30" rx="5" ry="5"/><rect fill="#e5e7eb" x="155" y="8" width="65" height="40" rx="5" ry="5"/><path stroke="#93c5fd" stroke-width="28" fill="none" stroke-linecap="round" d="M-15,88c83.33-24,170-19.33,260,14"/><path fill="none" stroke-linecap="round" stroke="#bae6fd" stroke-width="22" d="M-15,88c83.33-24,170-19.33,260,14"/><path fill="none" stroke="#fff" stroke-width="13" d="M126,152L144-10"/><path fill="none" stroke="#4ade80" stroke-dasharray="7 5" stroke-width="7" d="M126,152L144-10"/><path fill="none" stroke-linecap="round" stroke="#fff" stroke-width="12" d="M-10,116c80-24,163.33-20,250,12"/><path fill="none" stroke-linecap="round" stroke="#16a34a" stroke-width="7.5" d="M-10,116c80-24,163.33-20,250,12"/><path fill="none" stroke-linecap="round" stroke="#dcfce7" stroke-dasharray="6 6" stroke-width="1.8" d="M-10,116c80-24,163.33-20,250,12"/><circle fill="#fff" stroke="#15803d" stroke-width="3" cx="132" cy="102" r="5"/><g><rect fill="#fff" x="44" y="40" width="40.23" height="40.23" rx="9" ry="9"/><rect fill="#15803d" x="46.79" y="42.79" width="34.65" height="34.65" rx="7" ry="7"/></g></g></g><circle fill="none" stroke="#fff" stroke-width="1.5" cx="56.73" cy="65.14" r="4.86"/><circle fill="none" stroke="#fff" stroke-width="1.5" cx="72.01" cy="65.14" r="4.86"/><path fill="none" stroke="#fff" stroke-linejoin="round" stroke-width="1.5" d="M56.73,65.14l5.56-8.33h6.94l-4.86,8.33h-7.64Z"/><path fill="none" stroke-linecap="round" stroke="#fff" stroke-linejoin="round" stroke-width="1.5" d="M72.01,65.14l-4.17-11.11h3.47"/><path fill="none" stroke-linecap="round" stroke="#fff" stroke-width="1.5" d="M60.2,54.03h4.17"/></svg>',
    traffic: '<svg viewBox="0 0 230 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect fill="#9ea9ba" width="230" height="140"/><path fill="#d3f1e4" d="M0,0h92v30c0,13.25-10.75,24-24,24H0V0Z"/><path fill="#d3f1e4" d="M138,0h92v54h-68c-13.26,0-24-10.75-24-24V0Z"/><path fill="#f6f5f2" d="M0,86h68c13.25,0,24,10.75,24,24v30H0v-54Z"/><path fill="#f6f5f2" d="M162,86h68v54h-92v-30c0-13.25,10.74-24,24-24Z"/><rect fill="#eaeae4" fill-opacity=".45" x="8" y="8" width="36" height="36" rx="4" ry="4"/><path fill="none" opacity=".96" stroke="#fff" stroke-width="11" d="M0,64h68c18.78,0,34-15.22,34-34V0"/><path fill="none" stroke-width="7.5" stroke="#10b981" d="M0,64h52"/><path fill="none" stroke-width="7.5" stroke="#00d67f" d="M54,64h14c18.78,0,34-15.22,34-34V0"/><path fill="none" stroke="#fff" stroke-width="11" d="M128,140.11v-30.11c0-18.78,15.22-34,34-34h68"/><path fill="none" stroke-width="7.5" stroke="#881337" d="M128,140.11v-27.11"/><path stroke="#ef4444" fill="none" stroke-width="7.5" d="M128,111v-1c0-14.5,9.5-27.2,23-31.8"/><path fill="none" stroke-width="7.5" stroke="#fbbf24" d="M153,77.5c2.8-1,5.8-1.5,9-1.5h36"/><path fill="none" stroke-width="7.5" stroke="#00d67f" d="M200,76h30"/><rect fill="#e8e6df" x="8" y="97.07" width="68" height="38.31" rx="3" ry="3"/><rect fill="#e8e6df" x="150" y="97.07" width="31.47" height="38.31" rx="3" ry="3"/><rect fill="#e8e6df" x="188.62" y="97.07" width="40.85" height="38.31" rx="3" ry="3"/></svg>'
  };

  const COMPARISONS = new Set(["<", ">", "<=", ">="]);
  const MATH = new Set(["+", "-", "*", "/", "%", "^", "min", "max", "abs", "sqrt", "ln", "log10", "log2", "floor", "ceil", "round", "sin", "cos", "tan", "asin", "acos", "atan"]);
  const NUMERIC_PROPERTIES = new Set([
    "fill-extrusion-height", "fill-extrusion-base", "fill-extrusion-opacity", "fill-opacity", "fill-sort-key",
    "line-width", "line-gap-width", "line-offset", "line-blur", "line-opacity", "line-sort-key",
    "circle-radius", "circle-blur", "circle-opacity", "circle-stroke-width", "circle-stroke-opacity", "circle-sort-key",
    "symbol-sort-key", "symbol-spacing", "text-size", "text-max-width", "text-line-height", "text-letter-spacing",
    "text-rotate", "text-padding", "text-opacity", "text-halo-width", "text-halo-blur", "text-max-angle", "text-radial-offset",
    "icon-size", "icon-rotate", "icon-opacity", "icon-halo-width", "icon-halo-blur",
    "raster-opacity", "heatmap-weight", "heatmap-intensity", "heatmap-radius", "heatmap-opacity", "hillshade-exaggeration"
  ]);

  const isGet = expr => Array.isArray(expr) && expr.length === 2 && expr[0] === "get" && typeof expr[1] === "string";
  const asNumber = expr => (isGet(expr) ? ["to-number", expr, 0] : expr);
  const isInterpolation = op => typeof op === "string" && op.startsWith("interpolate");

  function fixExpression(expr) {
    if (!Array.isArray(expr) || typeof expr[0] !== "string" || expr[0] === "literal") return expr;
    const op = expr[0];
    const last = expr.length - 1;
    const isMatchLabel = i => op === "match" && i >= 2 && i % 2 === 0 && i < last;
    const out = expr.map((arg, i) => (i === 0 || isMatchLabel(i) ? arg : fixExpression(arg)));
    if (COMPARISONS.has(op) && out.length === 3) {
      const [, left, right] = out;
      const guarded = isGet(left) && typeof right === "number" ? left : isGet(right) && typeof left === "number" ? right : null;
      return guarded ? ["case", ["==", ["typeof", guarded], "number"], out, false] : out;
    }
    if (MATH.has(op)) return out.map((arg, i) => (i === 0 ? arg : asNumber(arg)));
    if (isInterpolation(op) && out.length > 3) out[2] = asNumber(out[2]);
    else if (op === "step" && out.length > 2) out[1] = asNumber(out[1]);
    return out;
  }

  function numericOutput(expr) {
    if (isGet(expr)) return asNumber(expr);
    if (!Array.isArray(expr)) return expr;
    const op = expr[0];
    const last = expr.length - 1;
    const pick = isOutput => expr.map((arg, i) => (isOutput(i) ? numericOutput(arg) : arg));
    if (op === "case") return pick(i => i === last || (i >= 2 && i % 2 === 0));
    if (op === "match") return pick(i => i === last || (i >= 3 && i % 2 === 1));
    if (op === "step") return pick(i => i >= 2 && i % 2 === 0);
    if (op === "let") return pick(i => i === last);
    if (isInterpolation(op)) return pick(i => i >= 4 && i % 2 === 0);
    return expr;
  }

  function fixProperties(props) {
    return Object.fromEntries(
      Object.entries(props).map(([name, value]) => {
        if (!Array.isArray(value)) return [name, value];
        const fixed = fixExpression(value);
        return [name, NUMERIC_PROPERTIES.has(name) ? numericOutput(fixed) : fixed];
      })
    );
  }

  const ARCGIS_VECTOR = /^https:\/\/basemaps\.arcgis\.com\/.+\/VectorTileServer\/?$/i;

  function sanitizeStyle(style, extraRasters) {
    if (!style || !Array.isArray(style.layers)) return style;
    let arcgis = false;
    const sources = {};
    if (style.sources) {
      Object.entries(style.sources).forEach(([id, src]) => {
        if (src && src.type === "vector" && typeof src.url === "string" && ARCGIS_VECTOR.test(src.url)) {
          const base = src.url.replace(/\/+$/, "");
          const nextSrc = Object.assign({}, src, {
            tiles: [`${base}/tile/{z}/{y}/{x}.pbf`],
            minzoom: id === "contours" ? 11 : 0,
            maxzoom: id === "esri" ? 18 : id === "contours" ? 16 : 15,
            attribution: 'Sources: &copy; <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>, TomTom, Garmin, FAO, NOAA, USGS, &copy; OpenStreetMap contributors, and the GIS User Community'
          });
          delete nextSrc.url;
          sources[id] = nextSrc;
          arcgis = true;
        } else {
          sources[id] = src;
        }
      });
    }
    const layers = style.layers.map(layer => {
      const next = Object.assign({}, layer);
      if (Array.isArray(layer.filter)) next.filter = fixExpression(layer.filter);
      if (layer.paint) next.paint = fixProperties(layer.paint);
      if (layer.layout) next.layout = fixProperties(layer.layout);
      return next;
    });
    if (arcgis && !layers.some(l => l.type === "background")) {
      layers.unshift({ id: "wbb-bg", type: "background", paint: { "background-color": "#f4f2ec" } });
    }
    if (Array.isArray(extraRasters) && extraRasters.length) {
      extraRasters.forEach((l, i) => {
        const id = `wbb-extra-raster-${i}`;
        sources[id] = {
          type: "raster",
          tiles: l.tiles,
          tileSize: l.tileSize || 256,
          maxzoom: l.maxzoom || 19,
          attribution: l.attribution
        };
        layers.push({ id, type: "raster", source: id, paint: { "raster-resampling": "linear", "raster-fade-duration": 150 } });
      });
    }
    const out = Object.assign({}, style, { sources, layers });
    if (arcgis && typeof out.sprite === "string") {
      try {
        out.sprite = new URL(out.sprite).href;
      } catch (e) {}
    }
    return out;
  }

  function guardImages(map) {
    map.on("styleimagemissing", e => {
      if (!map.hasImage(e.id)) map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) });
    });
  }

  function setStyle(map, style, extraRasters) {
    map.setStyle(style, { diff: false, transformStyle: (previous, next) => sanitizeStyle(next, extraRasters) });
  }

  function createMap(options, style, extraRasters) {
    const map = new window.maplibregl.Map(options);
    guardImages(map);
    setStyle(map, style, extraRasters);
    return map;
  }

  function crispPopup(popup, map) {
    if (!popup || !map || typeof popup._update !== "function") return popup;
    const baseUpdate = popup._update;
    popup._update = ev => {
      if (!popup._map || (!popup._lngLat && !popup._trackPointer) || !popup._content) {
        baseUpdate(ev);
        return;
      }
      const existing = popup._container;
      if (existing) {
        existing.style.left = "0px";
        existing.style.top = "0px";
      }
      baseUpdate(ev);
      const box = popup._container;
      if (!box || !map.getContainer) return;
      const mapRect = map.getContainer().getBoundingClientRect();
      const rect = box.getBoundingClientRect();
      if (!rect.width && !rect.height) return;
      const dpr = window.devicePixelRatio || 1;
      const snap = v => (Number.isInteger(dpr) ? Math.round(v) : Math.round(v * dpr) / dpr);
      box.style.transform = "none";
      box.style.left = `${snap(rect.left) - mapRect.left}px`;
      box.style.top = `${snap(rect.top) - mapRect.top}px`;
    };
    return popup;
  }

  window.WhereMapKit = { overlayIcons, setStyle, createMap, crispPopup };
})();
