(function () {
  "use strict";

  const STYLE_KEY = "whereBnbViewerMapStyle";
  const TERRAIN_KEY = "whereBnbViewerMap3d";
  const GLOBE_KEY = "whereBnbViewerMapGlobe";
  const OVERLAY_KEY = "whereBnbViewerMapOverlays";
  const DEM_SOURCE = "wbb-dem";
  const DEFAULT_STYLE = "ofm-liberty";
  const TERRAIN = { source: DEM_SOURCE, exaggeration: 1.35 };
  const Kit = window.WhereMapKit;

  if (window.maplibregl && typeof maplibregl.setWorkerUrl === "function") {
    const workerUrl =
      window.chrome && chrome.runtime && typeof chrome.runtime.getURL === "function"
        ? chrome.runtime.getURL("lib/maplibre-gl-csp-worker.js")
        : "../lib/maplibre-gl-csp-worker.js";
    maplibregl.setWorkerUrl(workerUrl);
  }

  const ICONS = {
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>',
    open: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    gmaps: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    shortlist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="9" y1="6" x2="20" y2="6"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="18" x2="16" y2="18"/><line x1="4.5" y1="6" x2="4.51" y2="6"/><line x1="4.5" y1="12" x2="4.51" y2="12"/><line x1="4.5" y1="18" x2="4.51" y2="18"/></svg>',
    layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.5" y2="16.5"/></svg>',
    fit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    route: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>'
  };

  const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
  const ESRI_ATTR = 'Imagery &copy; <a href="https://www.esri.com" target="_blank">Esri</a>, Maxar, Earthstar Geographics, and the GIS User Community';
  const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors';
  const ESRI_IMAGERY = { tiles: [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`], maxzoom: 19, attribution: ESRI_ATTR, imagery: true };
  const ESRI_PLACES = { tiles: [`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`], maxzoom: 19 };
  const ESRI_TOPO = { tiles: [`${ESRI}/World_Topo_Map/MapServer/tile/{z}/{y}/{x}`], maxzoom: 19, attribution: "&copy; Esri" };
  const ESRI_TOPO_VECTOR = "https://www.arcgis.com/sharing/rest/content/items/18d32a699af64bfba4e78eba5a4dd705/resources/styles/root.json";
  const SNOW_PISTES = { tiles: ["https://tiles.opensnowmap.org/pistes/{z}/{x}/{y}.png"], maxzoom: 18, tileSize: 256, attribution: 'Slopes &copy; <a href="https://www.opensnowmap.org" target="_blank">OpenSnowMap.org</a> (CC BY-SA)' };
  const ESRI_ROADS = { tiles: [`${ESRI}/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`], maxzoom: 19 };

  const STYLES = [
    { id: "ofm-liberty", group: "Streets", label: "Liberty", provider: "OpenFreeMap", style: "https://tiles.openfreemap.org/styles/liberty", providers: ["openfreemap", "osm"], swatch: "linear-gradient(135deg,#f8f4ec,#e9e4d8 50%,#a9d2ea 51%)" },
    { id: "ofm-bright", group: "Streets", label: "Bright", provider: "OpenFreeMap", style: "https://tiles.openfreemap.org/styles/bright", providers: ["openfreemap", "osm"], swatch: "linear-gradient(135deg,#fff7e6,#f6e7c5 50%,#9cc9f0 51%)" },

    { id: "opnv", group: "Streets", label: "Public transport", provider: "ÖPNVKarte", snapZoom: true, layers: [{ tiles: ["https://tileserver.memomaps.de/tilegen/{z}/{x}/{y}.png"], maxzoom: 18, attribution: 'Map &copy; <a href="https://memomaps.de" target="_blank">MeMoMaps</a>, ' + OSM_ATTR }], providers: ["opnv", "osm"], swatch: "linear-gradient(135deg,#f5f5f5,#f5f5f5 45%,#d43f3a 46%,#d43f3a 52%,#f5f5f5 53%)" },

    { id: "esri-imagery", group: "Satellite and aerial", label: "Imagery", provider: "Esri", layers: [ESRI_IMAGERY], providers: ["esri"], swatch: "radial-gradient(circle at 35% 60%,#728b4c,#43592f 45%,#1f2c1d)" },
    { id: "esri-hybrid", group: "Satellite and aerial", label: "Imagery + labels", provider: "Esri", layers: [ESRI_IMAGERY, ESRI_PLACES], providers: ["esri"], swatch: "radial-gradient(circle at 60% 40%,#7d8a55,#4b5a36 45%,#26332a)" },
    { id: "esri-clarity", group: "Satellite and aerial", label: "Imagery + roads", provider: "Esri", layers: [ESRI_IMAGERY, ESRI_ROADS, ESRI_PLACES], providers: ["esri"], swatch: "linear-gradient(135deg,#4b5a36,#4b5a36 45%,#f4c542 46%,#f4c542 52%,#3c4a30 53%)" },

    { id: "snow-pistes", group: "Terrain and outdoor", label: "Winter sports", provider: "OpenSnowMap", overviewOnly: true, snapZoom: true, style: ESRI_TOPO_VECTOR, extraRasters: [SNOW_PISTES], previewLayers: [ESRI_TOPO, SNOW_PISTES], providers: ["opensnowmap", "esri", "osm"], swatch: "linear-gradient(135deg,#ffffff,#eef3f8 50%,#c9dbea 51%)" },
    { id: "opentopo", group: "Terrain and outdoor", label: "OpenTopoMap", provider: "OpenTopoMap", overviewOnly: true, snapZoom: true, layers: [{ tiles: ["https://a.tile.opentopomap.org/{z}/{x}/{y}.png", "https://b.tile.opentopomap.org/{z}/{x}/{y}.png", "https://c.tile.opentopomap.org/{z}/{x}/{y}.png"], maxzoom: 17, attribution: OSM_ATTR + ', SRTM | &copy; <a href="https://opentopomap.org" target="_blank">OpenTopoMap</a> (CC BY-SA)' }], providers: ["opentopomap", "osm"], swatch: "repeating-radial-gradient(circle at 50% 50%,#e7dfc6 0 4px,#d3c597 4px 6px)" },
    { id: "esri-topo", group: "Terrain and outdoor", label: "Esri Topographic", provider: "Esri", overviewOnly: true, style: ESRI_TOPO_VECTOR, previewLayers: [ESRI_TOPO], providers: ["esri", "osm"], swatch: "linear-gradient(135deg,#eef0dc,#d9e2bd 50%,#b8d4e3 51%)" },
    { id: "cyclosm", group: "Terrain and outdoor", label: "CyclOSM", provider: "CyclOSM", overviewOnly: true, snapZoom: true, layers: [{ tiles: ["https://a.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png", "https://b.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png", "https://c.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png"], maxzoom: 20, attribution: OSM_ATTR + ', <a href="https://www.cyclosm.org" target="_blank">CyclOSM</a>' }], providers: ["cyclosm", "osm"], swatch: "linear-gradient(135deg,#f4f1ea,#f4f1ea 45%,#7b3fa0 46%,#7b3fa0 52%,#f4f1ea 53%)" }
  ];

  const OVERLAYS = [
    { id: "transit", label: "Transit lines", provider: "Google", providers: ["googletransit"], raster: { tiles: [0, 1, 2, 3].map(n => `https://mt${n}.google.com/vt?lyrs=transit&style=3&x={x}&y={y}&z={z}`), maxzoom: 20, attribution: "Transit &copy; Google" } },
    { id: "bike", label: "Bike lanes", provider: "CyclOSM", providers: ["cyclosm", "osm"], raster: { tiles: ["https://a.tile-cyclosm.openstreetmap.fr/cyclosm-lite/{z}/{x}/{y}.png", "https://b.tile-cyclosm.openstreetmap.fr/cyclosm-lite/{z}/{x}/{y}.png", "https://c.tile-cyclosm.openstreetmap.fr/cyclosm-lite/{z}/{x}/{y}.png"], maxzoom: 20, attribution: '<a href="https://www.cyclosm.org" target="_blank">CyclOSM</a>' } },
    { id: "traffic", label: "Traffic", provider: "Google", providers: ["google"], raster: { tiles: [0, 1, 2, 3].map(n => `https://mt${n}.google.com/vt?lyrs=h@159000000,traffic|seconds_into_week:-1&style=3&x={x}&y={y}&z={z}`), maxzoom: 20, attribution: "Traffic &copy; Google" } }
  ];

  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(key);
        return v === null ? fallback : JSON.parse(v);
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch (e) {}
    }
  };

  const escapeHtml = str =>
    String(str == null ? "" : str).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function applyAccent() {
    try {
      chrome.storage.local.get(["airbxbSettings"], data => {
        const color = data && data.airbxbSettings && data.airbxbSettings.glowColor;
        if (color) document.documentElement.style.setProperty("--wm-accent", color);
      });
    } catch (e) {}
  }
  applyAccent();

  function parsePosition(value) {
    if (!value) return null;
    if (Array.isArray(value) && value.length === 2) value = value.join(",");
    const m = String(value).trim().match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (!m) return null;
    const lat = parseFloat(m[1]);
    const lng = parseFloat(m[2]);
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat, lng };
  }

  const formatPosition = (lat, lng, digits) => `${lat.toFixed(digits || 5)},${lng.toFixed(digits || 5)}`;
  const googleMapsUrl = pos => `https://www.google.com/maps/search/?api=1&query=${pos.lat},${pos.lng}`;
  const stylesFor = compact => (compact ? STYLES.filter(s => !s.overviewOnly) : STYLES);
  const getStyleDef = (id, compact) => stylesFor(compact).find(s => s.id === (id === "mtk-winter" ? "snow-pistes" : id)) || STYLES[0];
  const getOverlayDef = id => OVERLAYS.find(o => o.id === id);

  const currentDpr = () => Math.max(1, Math.min(3, Number(window.devicePixelRatio) || 1));
  const rasterTileSize = () => 256;
  const imageryTileSize = () => (currentDpr() >= 1.5 ? 192 : 208);

  function rasterStyle(layers) {
    const style = { version: 8, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", sources: {}, layers: [] };
    const labelTileSize = rasterTileSize();
    const photoTileSize = imageryTileSize();
    layers.forEach((l, i) => {
      const tileSize = l.imagery ? photoTileSize : l.tileSize || labelTileSize;
      style.sources[`base${i}`] = { type: "raster", tiles: l.tiles, tileSize, maxzoom: l.maxzoom || 19, attribution: l.attribution };
      style.layers.push({ id: `base${i}`, type: "raster", source: `base${i}`, paint: { "raster-resampling": "linear", "raster-fade-duration": 150 } });
    });
    return style;
  }

  const styleFor = def => def.style || rasterStyle(def.layers);

  function firstSymbolId(map) {
    const layers = (map.getStyle() || {}).layers || [];
    const found = layers.find(l => l.type === "symbol" && !l.id.startsWith("wbb-"));
    return found ? found.id : undefined;
  }

  function demMaxZoom(map) {
    const sources = (map.getStyle() || {}).sources || {};
    const limits = Object.keys(sources)
      .filter(id => sources[id].type === "vector")
      .map(id => {
        const source = map.getSource(id);
        return source && Number.isFinite(source.maxzoom) ? source.maxzoom : 22;
      });
    return Math.max(8, Math.min(14, ...limits));
  }

  function syncDem(map) {
    const maxzoom = demMaxZoom(map);
    const existing = map.getSource(DEM_SOURCE);
    if (existing && existing.maxzoom === maxzoom) return false;
    if (existing) {
      map.setTerrain(null);
      map.removeSource(DEM_SOURCE);
    }
    map.addSource(DEM_SOURCE, {
      type: "raster-dem",
      tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
      encoding: "terrarium",
      tileSize: 256,
      maxzoom,
      attribution: 'Terrain: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank">Mapzen</a>, AWS Open Data'
    });
    return true;
  }

  function addBuildingExtrusions(map) {
    const style = map.getStyle();
    if (!style || !style.layers || !style.sources || !style.sources.openmaptiles) return;
    if (style.layers.some(l => l.type === "fill-extrusion")) return;
    try {
      map.addLayer(
        {
          id: "wbb-buildings-3d",
          type: "fill-extrusion",
          source: "openmaptiles",
          "source-layer": "building",
          minzoom: 14,
          paint: {
            "fill-extrusion-color": "#d8d2c6",
            "fill-extrusion-height": ["coalesce", ["get", "render_height"], 8],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-opacity": 0.85
          }
        },
        firstSymbolId(map)
      );
    } catch (e) {}
  }

  function removeOverlay(map, id) {
    const style = map.getStyle();
    if (!style) return;
    style.layers.filter(l => l.id.startsWith(`wbb-ov-${id}`)).forEach(l => map.removeLayer(l.id));
    if (map.getSource(`wbb-ov-${id}-src`)) map.removeSource(`wbb-ov-${id}-src`);
  }

  function addOverlay(map, id) {
    const def = getOverlayDef(id);
    const src = `wbb-ov-${id}-src`;
    if (!def || map.getSource(src)) return;
    map.addSource(src, { type: "raster", tiles: def.raster.tiles, tileSize: 256, maxzoom: def.raster.maxzoom, attribution: def.raster.attribution });
    map.addLayer({ id: `wbb-ov-${id}`, type: "raster", source: src, paint: { "raster-opacity": id === "traffic" ? 0.9 : 1, "raster-resampling": "linear" } }, firstSymbolId(map));
  }

  function applyOverlays(map, state) {
    OVERLAYS.forEach(o => {
      try {
        if (state.overlays.includes(o.id)) addOverlay(map, o.id);
        else removeOverlay(map, o.id);
      } catch (e) {}
    });
  }

  function applyEnvironment(map, state) {
    if (!map || !map.getStyle()) return;
    const targetProjection = state.globe ? "globe" : "mercator";
    try {
      const currentProj = typeof map.getProjection === "function" ? map.getProjection() : null;
      const currentType = currentProj && currentProj.type ? currentProj.type : "mercator";
      if (typeof map.setProjection === "function" && currentType !== targetProjection) {
        if (typeof map.getTerrain === "function" && map.getTerrain()) map.setTerrain(null);
        map.setProjection({ type: targetProjection });
      }
    } catch (e) {}
    try {
      if (state.terrain) {
        syncDem(map);
        map.setTerrain(TERRAIN);
        addBuildingExtrusions(map);
        if (typeof map.setSky === "function") {
          map.setSky({ "sky-color": "#a9cdf0", "horizon-color": "#e8f1fa", "fog-color": "#ffffff", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.4 });
        }
      } else {
        if (typeof map.getTerrain === "function" && map.getTerrain()) map.setTerrain(null);
        if (map.getLayer("wbb-buildings-3d")) map.removeLayer("wbb-buildings-3d");
      }
    } catch (e) {}
    applyOverlays(map, state);
  }

  function tileFor(lng, lat, z) {
    const n = 2 ** z;
    const x = Math.floor(((lng + 180) / 360) * n);
    const rad = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
    const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
    return { z, x: ((x % n) + n) % n, y: Math.max(0, Math.min(n - 1, y)) };
  }

  const tileUrl = (template, t) => template.replace("{z}", t.z).replace("{x}", t.x).replace("{y}", t.y);

  function rasterPreview(layers, center, zoom) {
    const maxZ = Math.min(...layers.map(l => l.maxzoom || 19));
    const t = tileFor(center[0], center[1], Math.round(Math.max(2, Math.min(maxZ, zoom))));
    return layers
      .slice()
      .reverse()
      .map(l => `url("${tileUrl(l.tiles[0], t)}")`)
      .join(",");
  }

  const previewCache = new Map();
  let previewChain = Promise.resolve();

  function renderOffscreen(style, center, zoom) {
    const job = () =>
      new Promise(resolve => {
        const box = document.createElement("div");
        box.style.cssText = "position:fixed;left:-10000px;top:0;width:200px;height:124px;pointer-events:none;";
        document.body.appendChild(box);
        let map = null;
        let done = false;
        const capture = () => {
          try {
            return map.getCanvas().toDataURL("image/jpeg", 0.85);
          } catch (e) {
            return null;
          }
        };
        const finish = url => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          try {
            if (map) map.remove();
          } catch (e) {}
          box.remove();
          resolve(url);
        };
        const timer = setTimeout(() => finish(map && map.loaded() ? capture() : null), 9000);
        try {
          map = Kit.createMap(
            {
              container: box,
              center,
              zoom,
              interactive: false,
              attributionControl: false,
              fadeDuration: 0,
              pixelRatio: Math.min(2, window.devicePixelRatio || 1),
              canvasContextAttributes: { preserveDrawingBuffer: true }
            },
            style
          );
          map.on("error", () => {});
          map.once("idle", () => finish(capture()));
        } catch (e) {
          finish(null);
        }
      });
    const result = previewChain.then(job);
    previewChain = result.catch(() => null);
    return result;
  }

  function vectorPreview(key, style, center, zoom) {
    const cacheKey = `${key}|${center[0].toFixed(2)}|${center[1].toFixed(2)}|${Math.round(zoom)}`;
    if (!previewCache.has(cacheKey)) previewCache.set(cacheKey, renderOffscreen(style, center, zoom));
    return previewCache.get(cacheKey);
  }

  class StyleControl {
    constructor(state, onChange, compact) {
      this.state = state;
      this.onChange = onChange;
      this.compact = !!compact;
      this.styles = stylesFor(this.compact);
      this.picked = false;
      this.previews = {};
    }

    onAdd(map) {
      this.map = map;
      const el = document.createElement("div");
      el.className = `maplibregl-ctrl wm-style-ctrl${this.compact ? " is-compact" : ""}`;
      const groups = [];
      this.styles.forEach(s => {
        let g = groups.find(x => x.name === s.group);
        if (!g) groups.push((g = { name: s.group, items: [] }));
        g.items.push(s);
      });
      const option = (attr, def) => `
        <button type="button" class="wm-style-option" ${attr}="${def.id}" title="${escapeHtml(def.label)} by ${escapeHtml(def.provider)}">
          ${
            attr === "data-overlay"
              ? `<span class="wm-style-swatch wm-overlay-icon has-preview">${Kit.overlayIcons[def.id] || ""}<span class="wm-style-check">${ICONS.check}</span></span>`
              : `<span class="wm-style-swatch" style="background:${def.swatch}"><span class="wm-style-check">${ICONS.check}</span></span>`
          }
          <span class="wm-style-name">${escapeHtml(def.label)}</span>
          <span class="wm-style-provider">${escapeHtml(def.provider)}</span>
        </button>`;
      el.innerHTML = `
        <button type="button" class="wm-style-toggle" title="Change the map style and overlays">${ICONS.layers}<span class="wm-style-current">Map layers</span></button>
        <div class="wm-style-panel">
          ${
            this.compact
              ? ""
              : `<div class="wm-style-switches">
            <button type="button" class="wm-switch" data-switch="terrain"><span class="wm-switch-dot"></span>3D terrain</button>
            <button type="button" class="wm-switch" data-switch="globe"><span class="wm-switch-dot"></span>Globe</button>
          </div>`
          }
          ${groups
            .map(g => `<div class="wm-style-group"><div class="wm-style-group-title">${escapeHtml(g.name)}</div><div class="wm-style-grid">${g.items.map(s => option("data-style", s)).join("")}</div></div>`)
            .join("")}
          ${this.compact ? "" : `<div class="wm-style-group"><div class="wm-style-group-title">Overlays</div><div class="wm-style-grid">${OVERLAYS.map(o => option("data-overlay", o)).join("")}</div></div>`}
        </div>
      `;
      el.querySelector(".wm-style-toggle").addEventListener("click", e => {
        e.stopPropagation();
        el.classList.toggle("open");
        if (el.classList.contains("open")) this.refreshPreviews();
      });
      el.querySelector(".wm-style-panel").addEventListener("click", e => e.stopPropagation());
      el.querySelectorAll("[data-style]").forEach(btn =>
        btn.addEventListener("click", () => {
          this.picked = true;
          this.onChange({ styleId: btn.dataset.style });
        })
      );
      el.querySelectorAll("[data-overlay]").forEach(btn =>
        btn.addEventListener("click", () => {
          const id = btn.dataset.overlay;
          const list = this.state.overlays.includes(id) ? this.state.overlays.filter(x => x !== id) : [...this.state.overlays, id];
          this.onChange({ overlays: list });
        })
      );
      el.querySelectorAll("[data-switch]").forEach(btn =>
        btn.addEventListener("click", () => {
          const key = btn.dataset.switch;
          this.onChange({ [key]: !this.state[key] });
        })
      );
      this.outside = () => el.classList.remove("open");
      map.getContainer().addEventListener("click", this.outside);
      this.el = el;
      this.sync();
      return el;
    }

    setSwatch(attr, id, css) {
      const sw = this.el && this.el.querySelector(`[${attr}="${id}"] .wm-style-swatch`);
      if (!sw || !css) return;
      sw.style.backgroundImage = css;
      sw.style.backgroundSize = "cover";
      sw.style.backgroundPosition = "center";
      sw.classList.add("has-preview");
      const art = sw.querySelector(".wm-style-art");
      if (art) art.remove();
    }

    refreshPreviews() {
      if (!this.map || !window.maplibregl) return;
      const c = this.map.getCenter();
      const center = [c.lng, c.lat];
      const zoom = Math.max(2, Math.min(15, this.map.getZoom() - 0.5));
      const token = (this.token = {});
      this.styles.forEach(def => {
        const preview = def.previewLayers || def.layers;
        if (preview) {
          this.previews[def.id] = rasterPreview(preview, center, zoom);
          this.setSwatch("data-style", def.id, this.previews[def.id]);
        }
      });
      const vectorJobs = this.styles.filter(d => !d.layers && !d.previewLayers).map(def => ({ attr: "data-style", id: def.id, style: def.style }));
      const current = vectorJobs.findIndex(j => j.id === this.state.styleId);
      if (current > 0) vectorJobs.unshift(vectorJobs.splice(current, 1)[0]);
      vectorJobs.forEach(job => {
        vectorPreview(job.id, job.style, center, job.zoom || zoom).then(url => {
          if (!url || this.token !== token) return;
          const css = `url("${url}")`;
          this.previews[job.id] = css;
          this.setSwatch(job.attr, job.id, css);
        });
      });
    }

    sync() {
      if (!this.el) return;
      const def = getStyleDef(this.state.styleId, this.compact);
      this.el.querySelector(".wm-style-current").textContent = this.picked && def.id !== DEFAULT_STYLE ? def.label : "Map layers";
      this.el.querySelectorAll("[data-style]").forEach(b => b.classList.toggle("active", b.dataset.style === def.id));
      this.el.querySelectorAll("[data-overlay]").forEach(b => b.classList.toggle("active", this.state.overlays.includes(b.dataset.overlay)));
      this.el.querySelectorAll("[data-switch]").forEach(b => b.classList.toggle("active", !!this.state[b.dataset.switch]));
      if (this.el.classList.contains("open")) this.refreshPreviews();
    }

    onRemove() {
      if (this.map) this.map.getContainer().removeEventListener("click", this.outside);
      if (this.el && this.el.parentNode) this.el.parentNode.removeChild(this.el);
    }
  }

  class AttributionControl {
    constructor(state) {
      this.state = state;
    }

    onAdd(map) {
      this.map = map;
      this.attrib = window.WhereMapAttribution.create();
      const container = document.createElement("div");
      container.className = "maplibregl-ctrl wm-attrib-ctrl";
      container.appendChild(this.attrib.el);
      this.schedule = () => {
        if (this.frame) return;
        this.frame = requestAnimationFrame(() => {
          this.frame = null;
          this.update();
        });
      };
      ["styledata", "sourcedata", "terrain"].forEach(ev => map.on(ev, this.schedule));
      this.container = container;
      this.update();
      return container;
    }

    update() {
      const map = this.map;
      const texts = [];
      try {
        Object.keys((map.getStyle() || {}).sources || {}).forEach(id => {
          const src = map.getSource(id);
          const text = src && src.attribution;
          if (text && !texts.includes(text)) texts.push(text);
        });
      } catch (e) {}
      const unique = texts.filter(t => !texts.some(o => o !== t && o.includes(t)));
      const def = getStyleDef(this.state.styleId);
      const providers = [...def.providers];
      this.state.overlays.forEach(id => {
        const o = getOverlayDef(id);
        if (o) providers.push(...o.providers);
      });
      if (this.state.terrain) providers.push("terrain");
      this.attrib.update(providers, unique.join(" | ") || null);
    }

    onRemove() {
      if (this.map) ["styledata", "sourcedata", "terrain"].forEach(ev => this.map.off(ev, this.schedule));
      if (this.attrib) this.attrib.destroy();
      if (this.container) this.container.remove();
    }
  }

  const MOUSE_ICON = '<svg class="wm-hint-mouse" viewBox="0 0 24 34" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="2" width="18" height="30" rx="9"/><line x1="12" y1="2.5" x2="12" y2="12.5"/><path d="M3.4 12.5h17.2"/></svg>';

  function showRotateHint(container) {
    const previous = container.querySelector(".wm-rotate-hint");
    if (previous) previous.remove();
    const hint = document.createElement("div");
    hint.className = "wm-rotate-hint";
    hint.setAttribute("role", "status");
    hint.innerHTML = `
      <div class="wm-rotate-keys">
        <span class="wm-key">Ctrl</span><span class="wm-key-plus">+</span>${MOUSE_ICON}
        <span class="wm-key-or">OR</span>
        <span class="wm-key">Shift</span><span class="wm-key-plus">+</span>${MOUSE_ICON}
      </div>
      <p class="wm-rotate-text">Hold <strong>Ctrl</strong> or <strong>Shift</strong> and drag to rotate and tilt the view. Drag without a key to move around.</p>`;
    container.appendChild(hint);
    requestAnimationFrame(() => requestAnimationFrame(() => hint.classList.add("is-visible")));
    setTimeout(() => hint.classList.add("is-leaving"), 3000);
    setTimeout(() => hint.remove(), 4100);
  }

  function enableShiftRotate(map, isActive) {
    const host = map.getCanvasContainer();
    let drag = null;
    let suppressClick = false;
    const wantsRotate = e => e.button === 0 && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && isActive();
    const onMove = e => {
      if (!drag) return;
      e.preventDefault();
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      const maxPitch = typeof map.getMaxPitch === "function" ? map.getMaxPitch() : 80;
      map.jumpTo({ bearing: drag.bearing + dx * 0.8, pitch: Math.max(0, Math.min(maxPitch, drag.pitch - dy * 0.5)) });
    };
    const onUp = () => {
      if (!drag) return;
      suppressClick = drag.moved;
      drag = null;
      host.classList.remove("wm-is-rotating");
      window.removeEventListener("mousemove", onMove, true);
      window.removeEventListener("mouseup", onUp, true);
      window.removeEventListener("blur", onUp);
      setTimeout(() => {
        suppressClick = false;
      }, 0);
    };
    host.addEventListener(
      "pointerdown",
      e => {
        if (e.pointerType === "mouse" && wantsRotate(e)) e.stopImmediatePropagation();
      },
      true
    );
    host.addEventListener(
      "mousedown",
      e => {
        if (!wantsRotate(e)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (map.isMoving()) map.stop();
        drag = { x: e.clientX, y: e.clientY, bearing: map.getBearing(), pitch: map.getPitch(), moved: false };
        host.classList.add("wm-is-rotating");
        window.addEventListener("mousemove", onMove, true);
        window.addEventListener("mouseup", onUp, true);
        window.addEventListener("blur", onUp);
      },
      true
    );
    host.addEventListener(
      "click",
      e => {
        if (!suppressClick) return;
        suppressClick = false;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true
    );
  }

  function createMap(container, options) {
    const compact = !!options.compact;
    const state = {
      styleId: getStyleDef(store.get(STYLE_KEY, DEFAULT_STYLE), compact).id,
      terrain: compact ? false : !!store.get(TERRAIN_KEY, false),
      globe: compact ? false : !!store.get(GLOBE_KEY, false),
      overlays: compact ? [] : (store.get(OVERLAY_KEY, []) || []).filter(id => getOverlayDef(id))
    };
    const initialDef = getStyleDef(state.styleId, compact);
    const map = Kit.createMap(
      {
        container,
        center: options.center || [0, 20],
        zoom: options.zoom != null ? options.zoom : 1.6,
        pitch: state.terrain ? 50 : 0,
        maxPitch: 80,
        pixelRatio: currentDpr(),
        attributionControl: false,
        cooperativeGestures: false
      },
      styleFor(initialDef),
      initialDef.extraRasters
    );
    let mapAlive = true;
    map.on("remove", () => {
      mapAlive = false;
    });
    let activeImagerySize = imageryTileSize();
    if (typeof window.matchMedia === "function" && typeof map.setPixelRatio === "function") {
      const syncDpr = () => {
        if (!mapAlive) return;
        const mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
        if (mq.addEventListener) {
          mq.addEventListener(
            "change",
            () => {
              if (!mapAlive) return;
              const prevSize = activeImagerySize;
              activeImagerySize = imageryTileSize();
              map.setPixelRatio(currentDpr());
              if (activeImagerySize !== prevSize) {
                const def = getStyleDef(state.styleId, compact);
                if (def.layers && def.layers.some(l => l.imagery)) {
                  try {
                    if (typeof map.getTerrain === "function" && map.getTerrain()) map.setTerrain(null);
                  } catch (e) {}
                  Kit.setStyle(map, styleFor(def), def.extraRasters);
                }
              }
              map.resize();
              syncDpr();
            },
            { once: true }
          );
        }
      };
      syncDpr();
    }

    const isSnapActive = () =>
      mapAlive &&
      !state.terrain &&
      !state.globe &&
      !!getStyleDef(state.styleId, compact).snapZoom &&
      Math.abs(map.getPitch()) < 0.5 &&
      Math.abs(map.getBearing()) < 0.5;

    let snapping = false;
    let wheelAcc = 0;
    let wheelLastTime = 0;
    let wheelTargetZoom = null;
    let wheelAnimUntil = 0;

    const alignPixelGrid = targetZoom => {
      if (!isSnapActive() || snapping) return;
      try {
        const canvas = map.getCanvas();
        const vw = canvas ? canvas.clientWidth : 0;
        const vh = canvas ? canvas.clientHeight : 0;
        if (!vw || !vh) return;
        const p = map.project([0, 0]);
        const dx = p.x - Math.round(p.x);
        const dy = p.y - Math.round(p.y);
        if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
          snapping = true;
          map.jumpTo({ center: map.unproject([vw / 2 + dx, vh / 2 + dy]), zoom: targetZoom });
          snapping = false;
        }
      } catch (e) {
        snapping = false;
      }
    };

    const snapToIntegerZoom = animate => {
      if (!isSnapActive() || snapping) return;
      const z = map.getZoom();
      const target = Math.max(Math.ceil(map.getMinZoom()), Math.min(Math.floor(map.getMaxZoom()), Math.round(z)));
      if (Math.abs(z - target) > 0.001) {
        if (animate) {
          snapping = true;
          map.easeTo({ zoom: target, duration: 140 });
        } else {
          snapping = true;
          map.jumpTo({ zoom: target });
          snapping = false;
          alignPixelGrid(target);
        }
      } else {
        alignPixelGrid(target);
      }
    };

    map.__wbbShouldSnapZoom = isSnapActive;

    const canvasHost = map.getCanvasContainer();
    if (canvasHost) {
      canvasHost.addEventListener(
        "wheel",
        e => {
          if (!isSnapActive()) return;
          if (e.target instanceof Element && e.target.closest(".wm-style-panel, .wt-panel, .wt-popup, .wm-popup, .wbb-attrib")) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          let dy = e.deltaY;
          if (e.deltaMode === 1) dy *= 40;
          else if (e.deltaMode === 2) dy *= 300;
          if (!dy) return;
          const now = Date.now();
          if (now - wheelLastTime > 220 || (wheelAcc !== 0 && Math.sign(dy) !== Math.sign(wheelAcc))) {
            wheelAcc = 0;
          }
          wheelLastTime = now;
          wheelAcc += dy;
          if (Math.abs(wheelAcc) < 45) return;
          const dir = wheelAcc < 0 ? 1 : -1;
          wheelAcc = 0;
          const baseZoom = now < wheelAnimUntil && wheelTargetZoom != null ? wheelTargetZoom : Math.round(map.getZoom());
          const nextZoom = Math.max(Math.ceil(map.getMinZoom()), Math.min(Math.floor(map.getMaxZoom()), baseZoom + dir));
          if (nextZoom === baseZoom && Math.abs(map.getZoom() - nextZoom) < 0.001) return;
          const rect = map.getCanvas().getBoundingClientRect();
          const around = map.unproject([e.clientX - rect.left, e.clientY - rect.top]);
          wheelTargetZoom = nextZoom;
          wheelAnimUntil = now + 220;
          snapping = false;
          map.easeTo({ zoom: nextZoom, around, duration: 160, easing: t => 1 - (1 - t) * (1 - t) });
        },
        { capture: true, passive: false }
      );
    }

    map.on("moveend", () => {
      if (!mapAlive) return;
      if (snapping) {
        snapping = false;
        if (isSnapActive()) alignPixelGrid(Math.round(map.getZoom()));
        return;
      }
      if (Date.now() < wheelAnimUntil - 10) return;
      wheelTargetZoom = null;
      if (isSnapActive()) snapToIntegerZoom(true);
    });

    map.addControl(new AttributionControl(state), "bottom-right");
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: !compact, showCompass: !compact }), "bottom-right");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
    const scaleEl = container.querySelector(".maplibregl-ctrl-scale");
    if (scaleEl) {
      new MutationObserver(() => {
        scaleEl.style.visibility = scaleEl.textContent.includes("NaN") ? "hidden" : "";
      }).observe(scaleEl, { childList: true, characterData: true, subtree: true });
    }

    const control = new StyleControl(state, change => {
      const prevStyle = state.styleId;
      Object.assign(state, change);
      if (change.styleId) store.set(STYLE_KEY, state.styleId);
      if (!compact) {
        store.set(TERRAIN_KEY, state.terrain);
        store.set(GLOBE_KEY, state.globe);
        store.set(OVERLAY_KEY, state.overlays);
      }
      const nextDef = getStyleDef(state.styleId, compact);
      control.sync();
      if (change.styleId && change.styleId !== prevStyle) {
        try {
          if (typeof map.getTerrain === "function" && map.getTerrain()) map.setTerrain(null);
        } catch (e) {}
        Kit.setStyle(map, styleFor(nextDef), nextDef.extraRasters);
        if (isSnapActive()) snapToIntegerZoom(false);
      } else if (change.overlays) {
        applyOverlays(map, state);
      } else {
        applyEnvironment(map, state);
        if ("globe" in change && !state.globe && isSnapActive()) snapToIntegerZoom(false);
      }
      if ("terrain" in change) {
        map.easeTo({ pitch: state.terrain ? 55 : 0, bearing: state.terrain ? map.getBearing() : 0, duration: 900 });
        syncRotateMode();
        if (state.terrain) showRotateHint(container);
      }
    }, compact);
    map.addControl(control, "top-right");
    const syncRotateMode = () => {
      if (compact || !map.boxZoom) return;
      if (state.terrain) map.boxZoom.disable();
      else map.boxZoom.enable();
    };
    if (!compact) {
      enableShiftRotate(map, () => !!state.terrain);
      syncRotateMode();
    }
    map.on("style.load", () => {
      if (!mapAlive) return;
      applyEnvironment(map, state);
      if (isSnapActive()) snapToIntegerZoom(false);
    });
    map.on("sourcedata", e => {
      if (!mapAlive || !state.terrain || e.sourceId === DEM_SOURCE || e.sourceDataType !== "metadata") return;
      try {
        if (map.isStyleLoaded() && syncDem(map)) map.setTerrain(TERRAIN);
      } catch (err) {}
    });
    map.on("error", () => {});
    return map;
  }

  function createOverlay(sizeClass, onClose) {
    const overlay = document.createElement("div");
    overlay.className = "wm-overlay";
    overlay.innerHTML = `<div class="wm-window ${sizeClass}" role="dialog" aria-modal="true"></div>`;
    const win = overlay.firstElementChild;
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      document.removeEventListener("keydown", onKey, true);
      overlay.classList.remove("show");
      setTimeout(() => {
        onClose && onClose();
        overlay.remove();
      }, 180);
    };
    const onKey = e => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        if (typeof overlay.__onEscape === "function" && overlay.__onEscape()) return;
        close();
      }
    };
    overlay.addEventListener("mousedown", e => {
      overlay.__downOnBackdrop = e.target === overlay;
    });
    overlay.addEventListener("click", e => {
      if (e.target === overlay && overlay.__downOnBackdrop) close();
    });
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add("show"));
    return { overlay, win, close };
  }

  function createPin(number, extraClass) {
    const el = document.createElement("div");
    el.className = `wm-marker ${extraClass || ""}`.trim();
    el.innerHTML = `<span class="wm-pin">${escapeHtml(number)}</span>`;
    return el;
  }

  function buildCarousel(images) {
    const el = document.createElement("div");
    el.className = "wm-carousel";
    const list = Array.isArray(images) ? images : [];
    const many = list.length > 1;
    el.innerHTML = `
      <div class="wm-track">${
        list.length
          ? list.map((src, i) => `<div class="wm-slide"><img src="${escapeHtml(src)}" alt="Photo ${i + 1}" draggable="false" ${i > 1 ? 'loading="lazy"' : ""}></div>`).join("")
          : '<div class="wm-slide wm-slide-empty">No photos</div>'
      }</div>
      ${many ? `<button type="button" class="wm-nav wm-nav-prev" aria-label="Previous photo">${ICONS.prev}</button><button type="button" class="wm-nav wm-nav-next" aria-label="Next photo">${ICONS.next}</button>` : ""}
      ${many ? `<div class="wm-dots">${list.slice(0, 5).map(() => '<span class="wm-dot"></span>').join("")}</div>` : ""}
    `;
    const track = el.querySelector(".wm-track");
    const dots = Array.from(el.querySelectorAll(".wm-dot"));
    let index = 0;
    const show = i => {
      index = ((i % list.length) + list.length) % list.length;
      track.style.transform = `translateX(-${index * 100}%)`;
      const dotIndex = list.length <= dots.length ? index : Math.round((index / (list.length - 1)) * (dots.length - 1));
      dots.forEach((dot, di) => dot.classList.toggle("active", di === dotIndex));
    };
    const step = delta => {
      if (many) show(index + delta);
    };
    el.querySelectorAll(".wm-nav").forEach(btn =>
      btn.addEventListener("click", e => {
        e.stopPropagation();
        step(btn.classList.contains("wm-nav-prev") ? -1 : 1);
      })
    );
    if (many) show(0);
    return { el, step };
  }

  function buildCard(item, handlers, onClose, options) {
    const card = document.createElement("div");
    card.className = "wm-card";
    const pos = parsePosition(item.position);
    const carousel = buildCarousel(item.images);
    const badge = document.createElement("span");
    badge.className = "wm-card-num";
    badge.textContent = item.label || `#${item.number}`;
    badge.title = badge.textContent;
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "wm-card-close";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.innerHTML = ICONS.close;
    closeBtn.addEventListener("click", onClose);
    carousel.el.appendChild(badge);
    carousel.el.appendChild(closeBtn);
    card.appendChild(carousel.el);

    const split = document.createElement("div");
    split.className = "wm-split";
    split.innerHTML = `
      <div class="wm-split-cell wm-split-price" title="${escapeHtml(item.period || "")}"><strong>${escapeHtml(item.price || "N/A")}</strong></div>
      <a class="wm-split-cell wm-split-btn" ${item.url ? `href="${escapeHtml(item.url)}"` : ""} target="_blank" rel="noopener noreferrer" title="Open the property page">${ICONS.open}<span>Property</span></a>
      <a class="wm-split-cell wm-split-btn" ${pos ? `href="${googleMapsUrl(pos)}"` : ""} target="_blank" rel="noopener noreferrer" title="Open in Google Maps">${ICONS.gmaps}<span>Google Maps</span></a>
      <button type="button" class="wm-split-cell wm-shortlist-btn active">${ICONS.shortlist}</button>
    `;
    const slBtn = split.querySelector(".wm-shortlist-btn");
    const syncShortlist = on => {
      slBtn.classList.toggle("active", on);
      const label = on ? "Remove from shortlist" : "Add back to shortlist";
      slBtn.title = label;
      slBtn.setAttribute("aria-label", label);
      card.classList.toggle("is-removed", !on);
    };
    syncShortlist(!item.removed);
    slBtn.addEventListener("click", async () => {
      const next = !!item.removed;
      slBtn.disabled = true;
      try {
        await handlers.onToggleShortlist(item.id, next);
        item.removed = !next;
        syncShortlist(next);
        handlers.onStateChange && handlers.onStateChange(item);
      } finally {
        slBtn.disabled = false;
      }
    });
    card.appendChild(split);
    const showTravel = !options || options.showTravel !== false;
    const travelHtml = showTravel && typeof item.travel === "function" ? item.travel() : "";
    if (travelHtml) {
      const travelBox = document.createElement("div");
      travelBox.className = "wm-card-travel";
      travelBox.innerHTML = travelHtml;
      card.appendChild(travelBox);
    }
    return { el: card, step: carousel.step };
  }

  function openOverview(config) {
    let current = config;
    let map = null;
    let travel = null;
    let markers = [];
    let activePopup = null;
    let mapReady = false;
    let note = null;
    const { overlay, win, close } = createOverlay("wm-window-large", () => {
      if (travel) travel.destroy();
      if (map) map.remove();
    });

    win.innerHTML = `
      <div class="wm-header">
        <div class="wm-title">
          <span class="wm-title-main"></span>
          <span class="wm-title-sub"></span>
        </div>
        <div class="wm-header-actions">
          <button type="button" class="wm-btn wm-btn-secondary wm-btn-icon wm-travel-btn" hidden>${ICONS.route}<span>Travel times</span></button>
          <div class="wm-settings">
            <button type="button" class="wm-icon-btn wm-settings-btn" title="Map settings" aria-label="Map settings" aria-haspopup="true" aria-expanded="false">${ICONS.gear}<span class="wm-settings-dot" hidden></span></button>
            <div class="wm-settings-menu" role="group" aria-label="Map settings" hidden>
              <div class="wm-settings-title">Map settings</div>
              <label class="wm-settings-row"><input type="checkbox" data-map-setting="hideFiltered"><span class="wm-settings-toggle" aria-hidden="true"></span><span class="wm-settings-text">Hide properties currently filtered out in the shortlist</span><span class="wm-settings-count" data-map-count="hideFiltered">0</span></label>
              <label class="wm-settings-row"><input type="checkbox" data-map-setting="hideUnavailable"><span class="wm-settings-toggle" aria-hidden="true"></span><span class="wm-settings-text">Hide unavailable properties</span><span class="wm-settings-count" data-map-count="hideUnavailable">0</span></label>
              <label class="wm-settings-row"><input type="checkbox" data-map-setting="hideRemoved"><span class="wm-settings-toggle" aria-hidden="true"></span><span class="wm-settings-text">Hide properties removed from Airbnb</span><span class="wm-settings-count" data-map-count="hideRemoved">0</span></label>
              <div class="wm-settings-sep" role="separator"></div>
              <div class="wm-settings-title">Property card</div>
              <label class="wm-settings-row"><input type="checkbox" data-card-setting="showCardTravel"><span class="wm-settings-toggle" aria-hidden="true"></span><span class="wm-settings-text">Show travel time on the property card</span></label>
            </div>
          </div>
          <button type="button" class="wm-icon-btn wm-fit-btn" title="Zoom to fit all properties and places">${ICONS.fit}</button>
          <button type="button" class="wm-icon-btn wm-close-btn" title="Close (Esc)">${ICONS.close}</button>
        </div>
      </div>
      <div class="wm-map"></div>
    `;
    const titleMain = win.querySelector(".wm-title-main");
    const titleSub = win.querySelector(".wm-title-sub");
    const travelBtn = win.querySelector(".wm-travel-btn");
    const mapEl = win.querySelector(".wm-map");
    win.querySelector(".wm-close-btn").addEventListener("click", close);

    if (!window.maplibregl) {
      mapEl.innerHTML = '<div class="wm-empty">The map library could not be loaded.</div>';
      return { close, update() {} };
    }

    map = createMap(mapEl, {});
    const VISIBILITY_KEY = "wbbMapVisibility";
    const VISIBILITY_FLAGS = { hideFiltered: "filteredOut", hideUnavailable: "unavailable", hideRemoved: "offMarket" };
    const visibility = Object.assign({ hideFiltered: true, hideUnavailable: false, hideRemoved: false }, store.get(VISIBILITY_KEY, null) || {});
    const isHiddenItem = item => Object.keys(VISIBILITY_FLAGS).some(key => visibility[key] && item[VISIBILITY_FLAGS[key]]);
    const shownItems = () => (current.items || []).filter(item => !isHiddenItem(item));
    const CARD_SETTINGS_KEY = "wbbMapCardSettings";
    const cardSettings = Object.assign({ showCardTravel: true }, store.get(CARD_SETTINGS_KEY, null) || {});
    let activeEntry = null;
    const locatedItems = () => shownItems().filter(item => parsePosition(item.position));

    function renderHeader() {
      const items = shownItems();
      const hidden = (current.items || []).length - items.length;
      titleMain.textContent = current.title || "Trip map";
      titleSub.textContent = `${locatedItems().length} of ${items.length} ${items.length === 1 ? "property" : "properties"} on the map${hidden ? ` · ${hidden} hidden` : ""}`;
    }

    function allPoints() {
      const points = locatedItems().map(item => parsePosition(item.position));
      if (travel) travel.points().forEach(point => points.push(point));
      return points;
    }

    const fit = animate => {
      const points = allPoints();
      if (points.length === 0) return;
      if (points.length === 1) {
        const p = points[0];
        if (animate) map.flyTo({ center: [p.lng, p.lat], zoom: 14, duration: 800 });
        else map.jumpTo({ center: [p.lng, p.lat], zoom: 14 });
        return;
      }
      const bounds = new maplibregl.LngLatBounds();
      points.forEach(p => bounds.extend([p.lng, p.lat]));
      const width = mapEl.clientWidth || 800;
      const height = mapEl.clientHeight || 600;
      const panelOpen = !!mapEl.querySelector(".wt-panel");
      const hasPlaces = !!travel && travel.points().length > 0;
      const left = panelOpen ? Math.min(410, Math.round(width * 0.45)) : 60;
      const right = hasPlaces ? Math.min(150, Math.round(width * 0.2)) : 60;
      const top = Math.min(90, Math.round(height * 0.2));
      const bottom = Math.min(60, Math.round(height * 0.15));
      if (typeof map.__wbbShouldSnapZoom === "function" && map.__wbbShouldSnapZoom() && typeof map.cameraForBounds === "function") {
        const cam = map.cameraForBounds(bounds, { padding: { top, bottom, left, right }, maxZoom: 15 });
        if (cam) {
          const z = Math.max(0, Math.floor(cam.zoom));
          if (animate) map.flyTo({ center: cam.center, zoom: z, duration: 800 });
          else map.jumpTo({ center: cam.center, zoom: z });
          return;
        }
      }
      map.fitBounds(bounds, { padding: { top, bottom, left, right }, maxZoom: 15, duration: animate ? 800 : 0 });
    };

    function openCard(entry) {
      const { item, el, marker } = entry;
      if (activePopup) activePopup.remove();
      el.classList.add("active");
      const popup = Kit.crispPopup(new maplibregl.Popup({ offset: 24, closeButton: false, closeOnClick: true, maxWidth: "540px", className: "wm-popup" }), map);
      const card = buildCard(item, { onToggleShortlist: current.onToggleShortlist, onStateChange: it => el.classList.toggle("removed", !!it.removed) }, () => popup.remove(), { showTravel: cardSettings.showCardTravel !== false });
      const onArrowKey = ev => {
        if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
        if (ev.target instanceof Element && ev.target.closest("input, textarea, select, [contenteditable='true']")) return;
        ev.preventDefault();
        ev.stopPropagation();
        card.step(ev.key === "ArrowLeft" ? -1 : 1);
      };
      document.addEventListener("keydown", onArrowKey, true);
      popup.setLngLat(marker.getLngLat()).setDOMContent(card.el).addTo(map);
      popup.on("close", () => {
        document.removeEventListener("keydown", onArrowKey, true);
        el.classList.remove("active");
        if (activePopup === popup) activePopup = null;
        if (activeEntry === entry && !activePopup) activeEntry = null;
      });
      activePopup = popup;
      activeEntry = entry;
    }

    function clearMarkers() {
      if (activePopup) activePopup.remove();
      activePopup = null;
      markers.forEach(entry => entry.marker.remove());
      markers = [];
    }

    function drawMarkers() {
      locatedItems().forEach(item => {
        const p = parsePosition(item.position);
        const el = createPin(item.number, item.offMarket ? "is-off-market" : "");
        const marker = new maplibregl.Marker({ element: el, anchor: "center", subpixelPositioning: true }).setLngLat([p.lng, p.lat]).addTo(map);
        const entry = { item, el, marker };
        el.addEventListener("click", e => {
          e.stopPropagation();
          openCard(entry);
        });
        markers.push(entry);
      });
    }

    function focusListing(listingId) {
      const entry = markers.find(candidate => candidate.item.id === listingId);
      if (!entry) return;
      map.easeTo({ center: entry.marker.getLngLat(), zoom: Math.max(map.getZoom(), 13), duration: 600 });
      openCard(entry);
    }

    function updateNote() {
      if (note) note.remove();
      note = null;
      const items = current.items || [];
      const shown = shownItems();
      if (locatedItems().length > 0) return;
      note = document.createElement("div");
      note.className = "wm-floating-note";
      note.textContent =
        items.length === 0
          ? "There are no properties in this view yet."
          : shown.length === 0
            ? "Every property in this view is hidden by the map settings. Open the gear menu to show them."
          : "None of these properties has a location yet. Use the Map column in the table to place them.";
      mapEl.appendChild(note);
    }

    async function switchTrip(tripId) {
      const handler = current.travel && current.travel.onSelectTrip;
      if (typeof handler !== "function") return;
      const next = await handler(tripId);
      if (next) apply(next, { openTravel: true });
    }

    function attachTravel(openPanel) {
      if (travel) {
        travel.destroy();
        travel = null;
      }
      const options = current.travel;
      const enabled = !!options && !!window.WhereTravel;
      travelBtn.hidden = !enabled;
      overlay.__onEscape = closeSettingsOnEscape;
      if (!enabled) return;
      const located = locatedItems();
      let middle = null;
      if (located.length > 0) {
        const bounds = new maplibregl.LngLatBounds();
        located.forEach(item => {
          const p = parsePosition(item.position);
          bounds.extend([p.lng, p.lat]);
        });
        const c = bounds.getCenter();
        middle = { lat: c.lat, lng: c.lng };
      }
      travel = window.WhereTravel.attachToMap({
        map,
        mapEl,
        button: travelBtn,
        tripId: options.tripId,
        tripName: options.tripName,
        center: middle,
        trips: options.trips || [],
        unassignedIds: options.unassignedIds || [],
        totalCount: Number(options.totalCount) || 0,
        onShowUnassigned:
          typeof options.onShowUnassigned === "function"
            ? async tripToShow => {
                const handler = current.travel && current.travel.onShowUnassigned;
                close();
                if (typeof handler === "function") await handler(tripToShow);
              }
            : null,
        labelFor: id => {
          const item = (current.items || []).find(candidate => candidate.id === id);
          return item ? `#${item.number}` : null;
        },
        onFocusListing: focusListing,
        onSelectTrip: switchTrip,
        onCreateTrip: options.onCreateTrip,
        onAssign: options.onAssign
      });
      overlay.__onEscape = () => closeSettingsOnEscape() || travel.handleEscape();
      if (openPanel) travel.open();
    }

    function apply(next, opts) {
      current = next;
      clearMarkers();
      renderHeader();
      drawMarkers();
      syncSettings();
      attachTravel(!!(opts && opts.openTravel));
      updateNote();
      if (mapReady) fit(true);
    }

    const settingsBtn = win.querySelector(".wm-settings-btn");
    const settingsMenu = win.querySelector(".wm-settings-menu");
    const settingsDot = win.querySelector(".wm-settings-dot");
    const headerEl = win.querySelector(".wm-header");

    function setSettingsOpen(open) {
      settingsMenu.hidden = !open;
      settingsBtn.classList.toggle("active", open);
      settingsBtn.setAttribute("aria-expanded", String(open));
      headerEl.classList.toggle("is-menu-open", open);
    }

    function closeSettingsOnEscape() {
      if (settingsMenu.hidden) return false;
      setSettingsOpen(false);
      settingsBtn.focus();
      return true;
    }

    function syncSettings() {
      const items = current.items || [];
      settingsMenu.querySelectorAll("input[data-map-setting]").forEach(input => {
        const key = input.dataset.mapSetting;
        const affected = items.filter(item => item[VISIBILITY_FLAGS[key]]).length;
        const badge = settingsMenu.querySelector(`[data-map-count="${key}"]`);
        input.checked = !!visibility[key];
        if (badge) {
          badge.textContent = String(affected);
          badge.classList.toggle("is-zero", affected === 0);
        }
      });
      settingsDot.hidden = !items.some(isHiddenItem);
      settingsMenu.querySelectorAll("input[data-card-setting]").forEach(input => {
        input.checked = cardSettings[input.dataset.cardSetting] !== false;
      });
    }

    settingsBtn.addEventListener("click", () => setSettingsOpen(settingsMenu.hidden));
    win.addEventListener(
      "mousedown",
      e => {
        if (!settingsMenu.hidden && !(e.target instanceof Element && e.target.closest(".wm-settings"))) setSettingsOpen(false);
      },
      true
    );
    settingsMenu.addEventListener("change", e => {
      const cardKey = e.target && e.target.dataset ? e.target.dataset.cardSetting : null;
      if (cardKey) {
        cardSettings[cardKey] = !!e.target.checked;
        store.set(CARD_SETTINGS_KEY, cardSettings);
        if (activeEntry && activeEntry.marker) openCard(activeEntry);
        return;
      }
      const key = e.target && e.target.dataset ? e.target.dataset.mapSetting : null;
      if (!key) return;
      visibility[key] = !!e.target.checked;
      store.set(VISIBILITY_KEY, visibility);
      clearMarkers();
      renderHeader();
      drawMarkers();
      updateNote();
      syncSettings();
      if (mapReady) fit(true);
    });

    win.querySelector(".wm-fit-btn").addEventListener("click", () => fit(true));
    map.once("load", () => {
      mapReady = true;
      fit(false);
    });
    apply(config, { openTravel: !!config.openTravel });
    return { close, update: next => apply(next) };
  }

  function openLocationEditor(config) {
    const item = config.item;
    let current = parsePosition(item.position);
    let map = null;
    let marker = null;
    const { win, close } = createOverlay("wm-window-medium", () => {
      if (map) map.remove();
    });

    win.innerHTML = `
      <div class="wm-header">
        <div class="wm-title">
          <span class="wm-title-main">Location of #${escapeHtml(item.number)}</span>
          <span class="wm-title-sub">Drag the pin or click on the map to adjust the position</span>
        </div>
        <div class="wm-header-actions">
          <button type="button" class="wm-icon-btn wm-fit-btn" title="Center on this property">${ICONS.fit}</button>
          <button type="button" class="wm-icon-btn wm-close-btn" title="Close (Esc)">${ICONS.close}</button>
        </div>
      </div>
      <div class="wm-toolbar">
        <div class="wm-search">
          ${ICONS.search}
          <input type="text" class="wm-search-input" placeholder="Search for a place or paste coordinates (e.g. 25.8351,-80.1855)">
        </div>
        <div class="wm-coords">
          <span>Position</span>
          <input type="text" class="wm-coords-input" spellcheck="false" placeholder="Not set">
        </div>
      </div>
      <div class="wm-map wm-map-editor"></div>
      <div class="wm-footer">
        <div class="wm-footer-left">
          <button type="button" class="wm-btn wm-btn-secondary wm-btn-icon wm-gmaps-btn" title="Open this position in Google Maps">${ICONS.gmaps}<span>Open in Google Maps</span></button>
          <span class="wm-status"></span>
        </div>
        <div class="wm-footer-right">
          <button type="button" class="wm-btn wm-btn-secondary wm-cancel-btn">Cancel</button>
          <button type="button" class="wm-btn wm-btn-primary wm-save-btn">Save location</button>
        </div>
      </div>
    `;
    const coordsInput = win.querySelector(".wm-coords-input");
    const searchInput = win.querySelector(".wm-search-input");
    const saveBtn = win.querySelector(".wm-save-btn");
    const gmapsBtn = win.querySelector(".wm-gmaps-btn");
    const fitBtn = win.querySelector(".wm-fit-btn");
    const status = win.querySelector(".wm-status");
    win.querySelector(".wm-close-btn").addEventListener("click", close);
    win.querySelector(".wm-cancel-btn").addEventListener("click", close);

    const setStatus = text => {
      status.textContent = text || "";
    };
    const syncButtons = () => {
      saveBtn.disabled = !current;
      gmapsBtn.disabled = !current;
    };
    syncButtons();
    gmapsBtn.addEventListener("click", () => {
      if (current) window.open(googleMapsUrl(current), "_blank", "noopener");
    });

    const setPosition = (lat, lng, fly) => {
      current = { lat, lng };
      coordsInput.value = formatPosition(lat, lng);
      syncButtons();
      if (!map) return;
      if (!marker) {
        const el = createPin(item.number, "is-edit");
        marker = new maplibregl.Marker({ element: el, draggable: true, anchor: "center", subpixelPositioning: true }).setLngLat([lng, lat]).addTo(map);
        marker.on("drag", () => {
          const ll = marker.getLngLat();
          coordsInput.value = formatPosition(ll.lat, ll.lng);
        });
        marker.on("dragend", () => {
          const ll = marker.getLngLat();
          current = { lat: ll.lat, lng: ll.lng };
          syncButtons();
        });
      } else {
        marker.setLngLat([lng, lat]);
      }
      if (fly) map.flyTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 16), duration: 900 });
    };

    if (current) coordsInput.value = formatPosition(current.lat, current.lng);

    coordsInput.addEventListener("change", () => {
      const p = parsePosition(coordsInput.value);
      if (p) {
        setStatus("");
        setPosition(p.lat, p.lng, true);
      } else {
        setStatus("Use the format latitude,longitude");
      }
    });

    searchInput.addEventListener("keydown", async e => {
      if (e.key !== "Enter") return;
      const q = searchInput.value.trim();
      if (!q) return;
      const p = parsePosition(q);
      if (p) {
        setPosition(p.lat, p.lng, true);
        return;
      }
      setStatus("Searching...");
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`, { headers: { Accept: "application/json" } });
        const data = await res.json();
        if (data && data[0]) {
          setStatus(data[0].display_name.split(",").slice(0, 3).join(","));
          setPosition(parseFloat(data[0].lat), parseFloat(data[0].lon), true);
        } else {
          setStatus("No place found");
        }
      } catch (err) {
        setStatus("Search is unavailable right now");
      }
    });

    saveBtn.addEventListener("click", async () => {
      if (!current) return;
      saveBtn.disabled = true;
      await config.onSave(formatPosition(current.lat, current.lng));
      close();
    });

    const mapEl = win.querySelector(".wm-map");
    if (!window.maplibregl) {
      mapEl.innerHTML = '<div class="wm-empty">The map library could not be loaded.</div>';
      fitBtn.hidden = true;
      return;
    }
    const fallback = parsePosition(config.fallbackCenter);
    const center = current || fallback;
    map = createMap(mapEl, {
      center: center ? [center.lng, center.lat] : [0, 20],
      zoom: current ? 16 : fallback ? 12 : 1.6,
      compact: true
    });
    if (current) setPosition(current.lat, current.lng, false);
    else setStatus("Click on the map to place the pin");

    const fit = () => {
      if (!current) return;
      map.flyTo({ center: [current.lng, current.lat], zoom: Math.max(map.getZoom(), 16), duration: 800 });
    };
    fitBtn.addEventListener("click", fit);

    map.on("click", e => {
      setStatus("");
      setPosition(e.lngLat.lat, e.lngLat.lng, false);
    });
    setTimeout(() => searchInput.focus({ preventScroll: true }), 50);
  }

  window.WhereMaps = { openOverview, openLocationEditor, parsePosition };
})();
