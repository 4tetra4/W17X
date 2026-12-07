(() => {
  if (window.__whereBnbMapLayers) return;
  window.__whereBnbMapLayers = true;

  const LAYER_KEY = "whereBnbMapLayer";
  const OVERLAY_KEY = "whereBnbMapOverlays";
  const TILE_SIZE = 256;
  const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
  const gTile = lyrs => `https://mt1.google.com/vt/lyrs=${lyrs}&x={x}&y={y}&z={z}`;
  const gOverlayTile = lyrs => `https://mt1.google.com/vt?lyrs=${lyrs}&style=3&x={x}&y={y}&z={z}`;
  const OSM_PREVIEW = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  const isListingPage = () => /\/rooms\/(?:plus\/)?\d+(?:\/|$)/.test(window.location.pathname);

  const SEARCH_LAYERS = [
    { id: "default", label: "Airbnb", kind: "original", preview: [gTile("m")], swatch: "linear-gradient(135deg,#f3efe7 0%,#e6e1d6 45%,#bfe0f2 46%,#d6ecf7 100%)" },
    { id: "satellite", label: "Satellite", kind: "google", mapTypeId: "satellite", preview: [gTile("s")], swatch: "radial-gradient(circle at 70% 40%,#6b7f45 0%,#3e5530 45%,#2a3a2c 100%)" },
    { id: "hybrid", label: "Satellite with labels", kind: "google", mapTypeId: "hybrid", preview: [gTile("y")], swatch: "radial-gradient(circle at 30% 30%,#5d7a3a 0%,#33502a 40%,#24384a 70%,#1d2b3a 100%)" },
    { id: "terrain", label: "Terrain", kind: "google", mapTypeId: "terrain", preview: [gTile("p")], swatch: "linear-gradient(135deg,#dfe8d0 0%,#c6d6a8 40%,#e9e2cf 70%,#f4efe4 100%)" },
    { id: "liberty", label: "OSM", kind: "vector", style: "https://tiles.openfreemap.org/styles/liberty", preview: [OSM_PREVIEW], maxZoom: 19, providers: ["openfreemap", "osm"], swatch: "linear-gradient(135deg,#f8f4ec 0%,#e9e4d8 50%,#a9d2ea 51%)" },
    { id: "esriLabels", label: "Esri aerial with labels", listingLabel: "Esri aerial", kind: "tiles", labelFree: true, url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, overlay: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, maxZoom: 19, overlayMaxZoom: 19, providers: ["esri"], swatch: "radial-gradient(circle at 60% 40%,#7d8a55 0%,#4b5a36 45%,#2d3a2c 100%)" },
    { id: "transport", label: "Public transport", kind: "tiles", url: "https://tileserver.memomaps.de/tilegen/{z}/{x}/{y}.png", maxZoom: 18, providers: ["opnv", "osm"], swatch: "linear-gradient(135deg,#f5f5f5 0%,#f5f5f5 45%,#d43f3a 46%,#d43f3a 52%,#f5f5f5 53%)" },
    { id: "winter", label: "Winter sports", kind: "tiles", url: `${ESRI}/World_Topo_Map/MapServer/tile/{z}/{y}/{x}`, overlay: "https://tiles.opensnowmap.org/pistes/{z}/{x}/{y}.png", maxZoom: 19, overlayMaxZoom: 18, providers: ["opensnowmap", "esri", "osm"], swatch: "linear-gradient(135deg,#ffffff 0%,#eef3f8 50%,#c9dbea 51%)" },
    { id: "cycle", label: "Cycling", kind: "tiles", url: "https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png", maxZoom: 20, providers: ["cyclosm", "osm"], swatch: "linear-gradient(135deg,#f4f1ea 0%,#f4f1ea 45%,#7b3fa0 46%,#7b3fa0 52%,#f4f1ea 53%)" }
  ];

  const LISTING_ORDER = ["default", "satellite", "hybrid", "esriLabels", "liberty", "transport"];
  const LISTING_LAYERS = LISTING_ORDER.map(id => {
    const base = SEARCH_LAYERS.find(l => l.id === id);
    return base.listingLabel ? Object.assign({}, base, { label: base.listingLabel }) : base;
  });

  const Kit = window.WhereMapKit;
  const SUBDOMAINS = ["a", "b", "c"];
  const OVERLAYS = [
    { id: "transit", label: "Transit lines", ctor: "TransitLayer", tiles: gOverlayTile("transit"), maxZoom: 20 },
    { id: "bike", label: "Bike lanes", ctor: "BicyclingLayer", tiles: "https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm-lite/{z}/{x}/{y}.png", maxZoom: 20, providers: ["cyclosm", "osm"] },
    { id: "traffic", label: "Traffic", ctor: "TrafficLayer", tiles: gOverlayTile("h@159000000,traffic|seconds_into_week:-1"), maxZoom: 20, opacity: 0.9 }
  ];

  const maps = new Set();
  let patched = false;
  let mapProtoPatched = false;
  let pickedThisSession = false;

  const layersFor = listing => (listing ? LISTING_LAYERS : SEARCH_LAYERS);

  const readLayer = () => {
    try {
      const id = localStorage.getItem(LAYER_KEY);
      return SEARCH_LAYERS.some(l => l.id === id) ? id : "default";
    } catch (e) {
      return "default";
    }
  };

  const readOverlays = () => {
    try {
      return JSON.parse(localStorage.getItem(OVERLAY_KEY) || "[]").filter(id => OVERLAYS.some(o => o.id === id));
    } catch (e) {
      return [];
    }
  };

  const save = (key, value) => {
    try {
      localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
    } catch (e) {}
  };

  let currentLayer = readLayer();
  const currentOverlays = new Set(readOverlays());
  const layerFor = listing => {
    const list = layersFor(listing);
    return list.find(l => l.id === currentLayer) || list[0];
  };

  function resolveUrl(template, z, x, y) {
    let out = template;
    if (out.includes("{s}")) {
      const idx = (((x + y) % SUBDOMAINS.length) + SUBDOMAINS.length) % SUBDOMAINS.length;
      out = out.replace("{s}", SUBDOMAINS[idx]);
    }
    return out.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
  }

  function currentDpr() {
    return Math.max(1, Math.min(3, Number(window.devicePixelRatio) || 1));
  }

  function needsHiRes(map, zoom, nativeMaxZoom, isOverlay, labelFree) {
    if (zoom < 0 || zoom >= nativeMaxZoom) return false;
    let mapZoom = zoom;
    try {
      const z = map && map.getZoom && map.getZoom();
      if (typeof z === "number" && isFinite(z)) mapZoom = z;
    } catch (e) {}
    const frac = mapZoom - zoom;
    const dpr = currentDpr();
    if (labelFree) return frac >= 0.3 || dpr >= 1.5;
    if (isOverlay) return frac >= 0.65;
    return frac >= (dpr >= 1.5 ? 0.5 : 0.65);
  }

  function createTileImage(doc, src, styleText) {
    const img = doc.createElement("img");
    img.alt = "";
    img.draggable = false;
    img.decoding = "async";
    img.style.cssText = styleText;
    img.src = src;
    return img;
  }

  function syncTileMode(tile, wantHiRes) {
    if (!tile || tile.__wbbReleased) return;
    tile.__wbbWantHiRes = wantHiRes;
    if (tile.__wbbGroup && !tile.__wbbSubFailed) {
      tile.__wbbGroup.style.display = wantHiRes ? "block" : "none";
      if (tile.__wbbBase) {
        tile.__wbbBase.style.display = wantHiRes && tile.__wbbSubReady ? "none" : "block";
      }
    } else if (tile.__wbbBase) {
      tile.__wbbBase.style.display = "block";
    }
  }

  function mountSubTiles(tile, doc, url, zoom, x, y, opacity, isOverlay) {
    if (tile.__wbbReleased) return;
    if (tile.__wbbUpgraded) {
      syncTileMode(tile, true);
      return;
    }
    tile.__wbbUpgraded = true;
    tile.__wbbWantHiRes = true;
    tile.__wbbSubReady = false;
    tile.__wbbSubFailed = false;
    const subZ = zoom + 1;
    const bx = x * 2;
    const by = y * 2;
    const group = doc.createElement("div");
    group.style.cssText = `position:absolute;left:0;top:0;width:${TILE_SIZE}px;height:${TILE_SIZE}px;pointer-events:none;opacity:${opacity};`;
    const half = TILE_SIZE / 2;
    const offsets = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1]
    ];
    let loaded = 0;
    const imgs = offsets.map(([dx, dy]) => {
      const left = dx * half;
      const top = dy * half;
      const style = `position:absolute;left:${left}px;top:${top}px;width:${half}px;height:${half}px;max-width:none;border:0;margin:0;padding:0;display:block;opacity:${isOverlay && !tile.__wbbBase ? "1" : "0"};`;
      const img = doc.createElement("img");
      img.alt = "";
      img.draggable = false;
      img.decoding = "async";
      img.style.cssText = style;
      const markLoaded = () => {
        if (tile.__wbbReleased || tile.__wbbSubFailed || img.__wbbDone) return;
        img.__wbbDone = true;
        if (!isOverlay) img.style.opacity = "1";
        loaded++;
        if (loaded === 4) {
          if (isOverlay) imgs.forEach(node => { node.style.opacity = "1"; });
          tile.__wbbSubReady = true;
          syncTileMode(tile, !!tile.__wbbWantHiRes);
        }
      };
      img.addEventListener("load", markLoaded);
      img.addEventListener("error", () => {
        if (tile.__wbbReleased) return;
        tile.__wbbSubFailed = true;
        group.style.display = "none";
        if (tile.__wbbBase) tile.__wbbBase.style.display = "block";
      });
      img.src = resolveUrl(url, subZ, bx + dx, by + dy);
      if (img.complete && img.naturalWidth > 0) markLoaded();
      group.appendChild(img);
      return img;
    });
    tile.__wbbGroup = group;
    tile.__wbbSubImgs = imgs;
    tile.appendChild(group);
  }

  function tileType(g, url, { name, maxZoom = 19, opacity = 1, isOverlay = false, labelFree = false, map = null }) {
    const live = new Set();
    const nativeMax = maxZoom;
    const type = {
      tileSize: new g.Size(TILE_SIZE, TILE_SIZE),
      maxZoom: 22,
      minZoom: 0,
      name,
      getTile(coord, zoom, ownerDocument) {
        const doc = ownerDocument || document;
        const div = doc.createElement("div");
        div.style.cssText = `position:relative;width:${TILE_SIZE}px;height:${TILE_SIZE}px;overflow:hidden;margin:0;padding:0;pointer-events:none;`;
        if (zoom < 0) return div;
        const count = Math.pow(2, zoom);
        if (coord.y < 0 || coord.y >= count) return div;
        const x = ((coord.x % count) + count) % count;
        const y = coord.y;

        if (zoom > nativeMax) {
          const diff = zoom - nativeMax;
          const scale = Math.pow(2, diff);
          const px = Math.floor(x / scale);
          const py = Math.floor(y / scale);
          const ox = x - px * scale;
          const oy = y - py * scale;
          const full = TILE_SIZE * scale;
          const img = createTileImage(
            doc,
            resolveUrl(url, nativeMax, px, py),
            `position:absolute;left:${-ox * TILE_SIZE}px;top:${-oy * TILE_SIZE}px;width:${full}px;height:${full}px;max-width:none;border:0;margin:0;padding:0;display:block;opacity:${opacity};`
          );
          img.addEventListener("error", () => {
            img.style.display = "none";
          });
          div.__wbbBase = img;
          div.appendChild(img);
          return div;
        }

        const hiRes = needsHiRes(map, zoom, nativeMax, isOverlay, labelFree);
        const base = createTileImage(
          doc,
          resolveUrl(url, zoom, x, y),
          `position:absolute;left:0;top:0;width:${TILE_SIZE}px;height:${TILE_SIZE}px;max-width:none;border:0;margin:0;padding:0;display:block;opacity:${opacity};`
        );
        base.addEventListener("error", () => {
          base.style.display = "none";
        });
        div.__wbbBase = base;
        div.appendChild(base);

        div.__wbbCoord = { zoom, x, y, doc };
        if (zoom < nativeMax) live.add(div);
        if (hiRes) mountSubTiles(div, doc, url, zoom, x, y, opacity, isOverlay);
        return div;
      },
      releaseTile(tile) {
        if (!tile) return;
        tile.__wbbReleased = true;
        live.delete(tile);
        if (tile.__wbbBase) {
          tile.__wbbBase.removeAttribute("src");
          tile.__wbbBase = null;
        }
        if (tile.__wbbSubImgs) {
          tile.__wbbSubImgs.forEach(img => img.removeAttribute("src"));
          tile.__wbbSubImgs = null;
        }
        tile.__wbbGroup = null;
      },
      refreshResolution() {
        if (live.size === 0) return;
        live.forEach(tile => {
          const info = tile.__wbbCoord;
          if (!info || tile.__wbbReleased) {
            live.delete(tile);
            return;
          }
          const want = needsHiRes(map, info.zoom, nativeMax, isOverlay, labelFree);
          if (want) mountSubTiles(tile, info.doc, url, info.zoom, info.x, info.y, opacity, isOverlay);
          else if (tile.__wbbUpgraded) syncTileMode(tile, false);
        });
      }
    };
    return type;
  }

  function removeOverlayType(map, type) {
    const index = type ? map.overlayMapTypes.getArray().indexOf(type) : -1;
    if (index !== -1) map.overlayMapTypes.removeAt(index);
  }

  function addOverlayType(map, type, below) {
    const index = below ? map.overlayMapTypes.getArray().indexOf(below) : -1;
    if (index === -1) map.overlayMapTypes.push(type);
    else map.overlayMapTypes.insertAt(index, type);
  }

  function previewTile(map, maxZoom) {
    let lat = 48.8566;
    let lng = 2.3522;
    let zoom = 12;
    try {
      const c = map.getCenter();
      if (c) {
        lat = c.lat();
        lng = c.lng();
      }
      zoom = map.getZoom() || zoom;
    } catch (e) {}
    const z = Math.round(Math.max(2, Math.min(maxZoom || 19, zoom)));
    const n = Math.pow(2, z);
    const rad = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
    const x = (((Math.floor(((lng + 180) / 360) * n)) % n) + n) % n;
    const y = Math.max(0, Math.min(n - 1, Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n)));
    return { z, x, y };
  }

  function previewCss(templates, swatch, t) {
    const urls = templates.map(tpl => `url("${resolveUrl(tpl, t.z, t.x, t.y)}")`);
    return [...urls, swatch].join(",");
  }

  function refreshPreviews(map) {
    const state = map.__wbb;
    const el = state && state.control;
    if (!el) return;
    layersFor(state.isListing).forEach(l => {
      const templates = l.preview || (l.overlay ? [l.overlay, l.url] : [l.url]);
      const cap = l.overlay && l.overlayMaxZoom ? Math.min(l.maxZoom || 19, l.overlayMaxZoom) : l.maxZoom || 19;
      const node = el.querySelector(`[data-layer="${l.id}"] .airbxb-layers-preview`);
      if (node) node.style.backgroundImage = previewCss(templates, l.swatch, previewTile(map, cap));
    });
  }

  function refreshActiveTileResolution(map) {
    const state = map.__wbb;
    if (!state) return;
    if (state.activeBaseType && state.activeBaseType.refreshResolution) state.activeBaseType.refreshResolution();
    if (state.labelOverlay && state.labelOverlay.refreshResolution) state.labelOverlay.refreshResolution();
    Object.values(state.tileOverlays).forEach(t => {
      if (t && t.refreshResolution) t.refreshResolution();
    });
  }

  function applyLayer(map, g) {
    const state = map.__wbb;
    if (!state) return;
    const layer = layerFor(state.isListing);
    state.applying = true;
    state.activeBaseType = null;
    try {
      removeOverlayType(map, state.labelOverlay);
      state.labelOverlay = null;
      if (layer.kind === "original") {
        map.setMapTypeId(state.originalType || "roadmap");
      } else if (layer.kind === "google") {
        map.setMapTypeId(layer.mapTypeId);
      } else if (layer.kind === "vector") {
        if (!state.registered.has("wbb_blank")) {
          const blank = new g.ImageMapType({ getTileUrl: () => null, tileSize: new g.Size(TILE_SIZE, TILE_SIZE), maxZoom: 22, minZoom: 0, name: layer.label });
          map.mapTypes.set("wbb_blank", blank);
          state.registered.set("wbb_blank", blank);
        }
        map.setMapTypeId("wbb_blank");
      } else {
        const typeId = `wbb_${layer.id}`;
        let baseType = state.registered.get(typeId);
        if (!baseType) {
          baseType = tileType(g, layer.url, { name: layer.label, maxZoom: layer.maxZoom, isOverlay: false, labelFree: !!layer.labelFree, map });
          map.mapTypes.set(typeId, baseType);
          state.registered.set(typeId, baseType);
        }
        state.activeBaseType = baseType;
        map.setMapTypeId(typeId);
        if (layer.overlay) {
          state.labelOverlay = tileType(g, layer.overlay, {
            name: `${layer.label} labels`,
            maxZoom: layer.overlayMaxZoom || layer.maxZoom,
            isOverlay: true,
            map
          });
          map.overlayMapTypes.push(state.labelOverlay);
        }
      }
    } catch (e) {}
    state.applying = false;
    syncVectorLayer(map, layer.kind === "vector" ? layer : null);
    state.expectedType = map.getMapTypeId();
    applyOverlays(map, g);
    syncControl(map);
  }

  function applyOverlays(map, g) {
    const state = map.__wbb;
    const allow = !state.isListing;
    const native = layerFor(state.isListing).kind === "original";
    OVERLAYS.forEach(o => {
      const on = allow && currentOverlays.has(o.id);
      const asTiles = on && !native;
      try {
        if (on && native && !state.overlays[o.id] && typeof g[o.ctor] === "function") state.overlays[o.id] = new g[o.ctor]();
        if (state.overlays[o.id]) state.overlays[o.id].setMap(on && native ? map : null);
        const tiles = state.tileOverlays[o.id];
        if (asTiles && !tiles) {
          state.tileOverlays[o.id] = tileType(g, o.tiles, { name: o.label, maxZoom: o.maxZoom, opacity: o.opacity || 1, isOverlay: true, map });
          addOverlayType(map, state.tileOverlays[o.id], state.labelOverlay);
        } else if (tiles && !asTiles) {
          removeOverlayType(map, tiles);
          delete state.tileOverlays[o.id];
        }
      } catch (e) {}
    });
  }

  function syncControl(map) {
    const state = map.__wbb;
    const el = state && state.control;
    if (!el) return;
    const layer = layerFor(state.isListing);
    const named = pickedThisSession && layer.id !== "default";
    el.querySelector(".airbxb-layers-current").textContent = named ? layer.label : "Map layers";
    el.classList.toggle("is-named", named);
    el.querySelectorAll(".airbxb-layers-option[data-layer]").forEach(b => b.classList.toggle("active", b.dataset.layer === layer.id));
    if (!state.isListing) {
      el.querySelectorAll(".airbxb-layers-option[data-overlay]").forEach(b => b.classList.toggle("active", currentOverlays.has(b.dataset.overlay)));
    }
    if (state.attribution) {
      const providers = layer.kind === "tiles" || layer.kind === "vector" ? [...layer.providers] : [];
      if (!state.isListing) {
        OVERLAYS.forEach(o => {
          if (o.providers && state.tileOverlays[o.id]) providers.push(...o.providers);
        });
      }
      state.attribution.update(providers);
    }
  }

  function removeControl(map, g) {
    const state = map.__wbb;
    if (!state || !state.control) return;
    const pos = state.controlPos;
    try {
      const arr = map.controls[pos];
      if (arr) {
        const idx = arr.getArray().indexOf(state.control);
        if (idx !== -1) arr.removeAt(idx);
      }
    } catch (e) {}
    state.control.remove();
    state.control = null;
    state.controlPos = null;
    void g;
  }

  function applyAll() {
    const g = window.google && window.google.maps;
    if (!g) return;
    const listingNow = isListingPage();
    maps.forEach(m => {
      const div = m.getDiv && m.getDiv();
      if (div && !div.isConnected) {
        if (m.__wbb) removeVectorLayer(m.__wbb);
        maps.delete(m);
        return;
      }
      const state = m.__wbb;
      if (state && state.control && state.isListing !== listingNow) {
        state.isListing = listingNow;
        removeControl(m, g);
        mountControl(m, g);
      }
      applyLayer(m, g);
    });
  }

  let mapLibreWaiters = null;

  function requestMapLibre(callback) {
    if (window.maplibregl && window.__wbbWorkerReady) {
      callback();
      return;
    }
    if (mapLibreWaiters) {
      mapLibreWaiters.push(callback);
      return;
    }
    mapLibreWaiters = [callback];
    const done = () => {
      window.removeEventListener("wbb-maplibre-ready", done);
      const list = mapLibreWaiters || [];
      mapLibreWaiters = null;
      list.forEach(fn => {
        try {
          fn();
        } catch (e) {}
      });
    };
    window.addEventListener("wbb-maplibre-ready", done);
    window.postMessage({ __wbb: "need-maplibre" }, "*");
    setTimeout(() => {
      if (mapLibreWaiters) {
        window.removeEventListener("wbb-maplibre-ready", done);
        mapLibreWaiters = null;
      }
    }, 20000);
  }

  function watchDpr(onChange) {
    let media = null;
    let active = true;
    const bind = () => {
      if (!active || typeof window.matchMedia !== "function") return;
      media = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      const handler = () => {
        if (!active) return;
        onChange();
        bind();
      };
      if (media.addEventListener) media.addEventListener("change", handler, { once: true });
    };
    bind();
    return () => {
      active = false;
    };
  }

  function removeVectorLayer(state) {
    const v = state.vector;
    if (!v) return;
    v.listeners.forEach(l => l.remove());
    if (v.ro) v.ro.disconnect();
    if (v.stopDpr) v.stopDpr();
    try {
      v.map.remove();
    } catch (e) {}
    v.el.remove();
    state.vector = null;
  }

  function syncVectorLayer(map, layer) {
    const state = map.__wbb;
    if (!state) return;
    if (!layer) {
      removeVectorLayer(state);
      return;
    }
    if (state.vector && state.vector.styleUrl === layer.style && state.vector.el.isConnected) return;
    removeVectorLayer(state);
    if (!window.maplibregl || !window.__wbbWorkerReady) {
      requestMapLibre(() => {
        if (layerFor(state.isListing).id === layer.id) applyAll();
      });
      return;
    }
    const div = map.getDiv && map.getDiv();
    if (!div) return;
    const host = div.querySelector(".gm-style") || div;
    const el = document.createElement("div");
    el.className = "airbxb-vector-layer";
    host.insertBefore(el, host.firstChild);
    const view = () => {
      const c = map.getCenter();
      return c ? { center: [c.lng(), c.lat()], zoom: Math.max(0, (map.getZoom() || 1) - 1) } : { center: [0, 20], zoom: 1 };
    };
    let ml;
    try {
      ml = Kit.createMap(
        Object.assign({ container: el, interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: currentDpr() }, view()),
        layer.style
      );
    } catch (e) {
      el.remove();
      return;
    }
    ml.on("error", () => {});
    const sync = () => ml.jumpTo(Object.assign({ bearing: 0, pitch: 0 }, view()));
    const listeners = ["bounds_changed", "center_changed", "zoom_changed", "idle"].map(ev => map.addListener(ev, sync));
    let ro = null;
    if (typeof ResizeObserver === "function") {
      ro = new ResizeObserver(() => {
        ml.resize();
        sync();
      });
      ro.observe(el);
    }
    const stopDpr = watchDpr(() => {
      try {
        if (typeof ml.setPixelRatio === "function") ml.setPixelRatio(currentDpr());
        ml.resize();
        sync();
      } catch (e) {}
    });
    requestAnimationFrame(() => {
      if (state.vector && state.vector.map === ml) {
        ml.resize();
        sync();
      }
    });
    state.vector = { map: ml, el, styleUrl: layer.style, listeners, ro, stopDpr };
    syncControl(map);
  }

  const LAYERS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>';

  function buildControl(map, listing) {
    const list = layersFor(listing);
    const wrap = document.createElement("div");
    wrap.className = listing ? "airbxb-layers is-bottom-left" : "airbxb-layers";
    const option = (attr, def) => {
      const art = attr === "data-overlay" ? Kit.overlayIcons[def.id] : null;
      const preview = art ? `<span class="airbxb-layers-preview is-icon">${art}</span>` : `<span class="airbxb-layers-preview" style="background-image:${def.swatch}"></span>`;
      return `<button type="button" class="airbxb-layers-option" ${attr}="${def.id}">${preview}<span>${def.label}</span></button>`;
    };
    const overlaysHtml = listing
      ? ""
      : `<div class="airbxb-layers-title">Overlays</div><div class="airbxb-layers-grid">${OVERLAYS.map(o => option("data-overlay", o)).join("")}</div>`;
    const ariaLabel = listing ? "Change the map style" : "Change the map style and overlays";
    wrap.innerHTML = `
      <button type="button" class="airbxb-layers-toggle" aria-label="${ariaLabel}">
        <span class="airbxb-layers-icon">${LAYERS_ICON}</span>
        <span class="airbxb-layers-current">Map layers</span>
      </button>
      <div class="airbxb-layers-panel" role="dialog" aria-label="Map layers">
        <div class="airbxb-layers-title">Map style</div>
        <div class="airbxb-layers-grid">${list.map(l => option("data-layer", l)).join("")}</div>
        ${overlaysHtml}
      </div>
    `;
    const stop = e => e.stopPropagation();
    ["click", "dblclick", "mousedown", "pointerdown", "wheel", "touchstart"].forEach(ev => wrap.addEventListener(ev, stop));
    wrap.querySelector(".airbxb-layers-toggle").addEventListener("click", () => {
      wrap.classList.toggle("open");
      if (!wrap.classList.contains("open")) return;
      const div = map.getDiv && map.getDiv();
      const panel = wrap.querySelector(".airbxb-layers-panel");
      if (div && panel) {
        const limit = listing ? Math.max(160, Math.min(420, div.clientHeight - 86)) : Math.max(180, Math.min(480, div.clientHeight - 70));
        panel.style.maxHeight = `${limit}px`;
      }
      refreshPreviews(map);
    });
    wrap.querySelectorAll("[data-layer]").forEach(btn =>
      btn.addEventListener("click", () => {
        currentLayer = btn.dataset.layer;
        pickedThisSession = true;
        save(LAYER_KEY, currentLayer);
        applyAll();
      })
    );
    if (!listing) {
      wrap.querySelectorAll("[data-overlay]").forEach(btn =>
        btn.addEventListener("click", () => {
          const id = btn.dataset.overlay;
          if (currentOverlays.has(id)) currentOverlays.delete(id);
          else currentOverlays.add(id);
          save(OVERLAY_KEY, Array.from(currentOverlays));
          applyAll();
        })
      );
    }
    return wrap;
  }

  function buildAttribution() {
    if (!window.WhereMapAttribution) return null;
    const attribution = window.WhereMapAttribution.create();
    const holder = document.createElement("div");
    holder.className = "airbxb-attrib-holder";
    holder.appendChild(attribution.el);
    attribution.holder = holder;
    return attribution;
  }

  function mountControl(map, g) {
    const state = map.__wbb;
    state.control = buildControl(map, state.isListing);
    state.controlPos = state.isListing ? g.ControlPosition.LEFT_BOTTOM : g.ControlPosition.TOP_LEFT;
    map.controls[state.controlPos].push(state.control);
  }

  function attachControlWhenSized(map, g) {
    const state = map.__wbb;
    const tryAttach = () => {
      if (state.control) return true;
      const div = map.getDiv && map.getDiv();
      if (!div) return false;
      const rect = div.getBoundingClientRect();
      if (rect.width < 200 || rect.height < 150) return false;
      state.isListing = isListingPage();
      mountControl(map, g);
      state.attribution = buildAttribution();
      if (state.attribution) {
        state.attribution.holder.index = -2;
        map.controls[g.ControlPosition.RIGHT_BOTTOM].insertAt(0, state.attribution.holder);
      }
      if (state.isListing && (currentLayer !== "default" || currentOverlays.size > 0)) applyLayer(map, g);
      else syncControl(map);
      return true;
    };
    if (!tryAttach()) {
      const listener = map.addListener("idle", () => {
        if (tryAttach()) listener.remove();
      });
    }
  }

  function register(map, g) {
    if (maps.has(map) || map.__wbb) return;
    maps.add(map);
    map.__wbb = {
      originalType: null,
      registered: new Map(),
      activeBaseType: null,
      overlays: {},
      tileOverlays: {},
      labelOverlay: null,
      applying: false,
      expectedType: null,
      control: null,
      controlPos: null,
      attribution: null,
      vector: null,
      isListing: isListingPage()
    };
    setTimeout(() => {
      const state = map.__wbb;
      const t = map.getMapTypeId && map.getMapTypeId();
      state.originalType = t && !String(t).startsWith("wbb_") && !["satellite", "hybrid", "terrain"].includes(t) ? t : "roadmap";
      map.addListener("maptypeid_changed", () => {
        const wanted = layerFor(state.isListing);
        if (state.applying || wanted.id === "default") return;
        if (map.getMapTypeId() !== state.expectedType) setTimeout(() => applyLayer(map, g), 0);
      });
      map.addListener("zoom_changed", () => refreshActiveTileResolution(map));
      attachControlWhenSized(map, g);
      const layer = layerFor(state.isListing);
      if (layer.id !== "default" || (!state.isListing && currentOverlays.size > 0)) applyLayer(map, g);
    }, 0);
  }

  function wrapMethod(proto, name, g) {
    const orig = proto && proto[name];
    if (typeof orig !== "function" || orig.__wbbWrapped) return;
    const wrapped = function (...args) {
      try {
        if (g.Map && this instanceof g.Map && !this.__wbb) register(this, g);
      } catch (e) {}
      return orig.apply(this, args);
    };
    wrapped.__wbbWrapped = true;
    proto[name] = wrapped;
  }

  function patch() {
    const g = window.google && window.google.maps;
    if (g && g.MVCObject && !patched) {
      patched = true;
      ["get", "set", "notify", "changed"].forEach(n => wrapMethod(g.MVCObject.prototype, n, g));
    }
    if (g && g.Map && g.Map.prototype && !mapProtoPatched) {
      mapProtoPatched = true;
      ["get", "set", "getBounds", "getCenter", "getZoom", "setCenter", "setZoom", "panTo", "panBy", "fitBounds", "setOptions", "getDiv", "getMapTypeId", "panToBounds"].forEach(n =>
        wrapMethod(g.Map.prototype, n, g)
      );
    }
    if (!patched || !mapProtoPatched) setTimeout(patch, 200);
  }

  const closePanels = target =>
    maps.forEach(m => {
      const el = m.__wbb && m.__wbb.control;
      if (el && !(target && el.contains(target))) el.classList.remove("open");
    });
  document.addEventListener("click", e => closePanels(e.target));
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") closePanels(null);
  });

  let lastPath = window.location.pathname;
  const checkRoute = () => {
    const next = window.location.pathname;
    if (next === lastPath) return;
    lastPath = next;
    applyAll();
  };
  window.addEventListener("popstate", checkRoute);
  ["pushState", "replaceState"].forEach(fn => {
    const orig = history[fn];
    if (typeof orig !== "function") return;
    history[fn] = function (...args) {
      const out = orig.apply(this, args);
      checkRoute();
      return out;
    };
  });

  watchDpr(() => maps.forEach(refreshActiveTileResolution));

  patch();
})();
