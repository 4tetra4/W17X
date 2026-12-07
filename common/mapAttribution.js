(() => {
  if (window.WhereMapAttribution) return;

  const OSM_COPY = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

  const PROVIDERS = {
    openfreemap: {
      name: "OpenFreeMap",
      badge: "Free service",
      about: "Free, open-source vector map tiles with no API key and no usage limits. Run by an independent developer and funded entirely by donations.",
      licence: { label: "OpenFreeMap terms, OpenMapTiles schema (BSD 3 / CC BY 4.0)", url: "https://openfreemap.org/tos/" },
      site: "https://openfreemap.org",
      support: { label: "Sponsor OpenFreeMap", url: "https://github.com/sponsors/hyperknot" },
      attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a>'
    },
    opensnowmap: {
      name: "OpenSnowMap",
      badge: "Free service",
      about: "Ski slopes, cross-country trails, ski lifts and snow parks from OpenStreetMap, drawn as a transparent layer and coloured by difficulty. Run by volunteers.",
      licence: { label: "CC BY-SA 2.0", url: "https://creativecommons.org/licenses/by-sa/2.0/" },
      site: "https://www.opensnowmap.org",
      support: { label: "Support OpenSnowMap", url: "https://www.opensnowmap.org" },
      attribution: 'Slopes &copy; <a href="https://www.opensnowmap.org" target="_blank" rel="noopener">OpenSnowMap.org</a> (CC BY-SA)'
    },
    osm: {
      name: "OpenStreetMap",
      badge: "Community project",
      about: "The open map data behind almost every map here, created and maintained by millions of volunteers around the world. Spotted a mistake? You can fix it yourself.",
      licence: { label: "Open Database License (ODbL)", url: "https://www.openstreetmap.org/copyright" },
      site: "https://www.openstreetmap.org/fixthemap",
      siteLabel: "Improve the map",
      support: { label: "Donate to OpenStreetMap", url: "https://supporting.openstreetmap.org/donate/" },
      attribution: OSM_COPY
    },
    esri: {
      name: "Esri",
      badge: "Free for non-commercial use",
      about: "Satellite imagery, labels, and vector topographic basemaps from Esri, TomTom, Garmin, FAO, NOAA, USGS, Maxar, Earthstar Geographics, OpenStreetMap contributors, and the GIS user community.",
      licence: { label: "Esri terms of use", url: "https://www.esri.com/en-us/legal/terms/full-master-agreement" },
      site: "https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9",
      attribution: '&copy; <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>, TomTom, Garmin, FAO, NOAA, USGS, Maxar, Earthstar Geographics'
    },
    opentopomap: {
      name: "OpenTopoMap",
      badge: "Free service",
      about: "A topographic map rendered from OpenStreetMap and SRTM elevation data, operated by volunteers on donated servers.",
      licence: { label: "CC BY-SA 3.0", url: "https://creativecommons.org/licenses/by-sa/3.0/" },
      site: "https://opentopomap.org/about",
      support: { label: "Support OpenTopoMap", url: "https://opentopomap.org/about" },
      attribution: '&copy; <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a> (CC BY-SA), SRTM'
    },
    cyclosm: {
      name: "CyclOSM",
      badge: "Free service",
      about: "A cycling-focused map style showing bike lanes, routes, parking and repair stations. The tiles are hosted for free by OpenStreetMap France.",
      licence: { label: "CC BY-SA 2.0", url: "https://creativecommons.org/licenses/by-sa/2.0/" },
      site: "https://www.cyclosm.org",
      support: { label: "Donate to OpenStreetMap France", url: "https://www.openstreetmap.fr/dons/" },
      attribution: '<a href="https://www.cyclosm.org" target="_blank" rel="noopener">CyclOSM</a> hosted by <a href="https://openstreetmap.fr" target="_blank" rel="noopener">OSM France</a>'
    },
    opnv: {
      name: "ÖPNVKarte",
      badge: "Free service",
      about: "A public transport map by MeMoMaps that highlights bus, tram, metro and rail lines from OpenStreetMap data.",
      licence: { label: "CC BY-SA 2.0", url: "https://creativecommons.org/licenses/by-sa/2.0/" },
      site: "https://memomaps.de",
      attribution: 'Map &copy; <a href="https://memomaps.de" target="_blank" rel="noopener">MeMoMaps</a>'
    },
    terrain: {
      name: "Terrain Tiles",
      badge: "Open data",
      about: "Global elevation data from Mapzen used for 3D terrain, hosted on the AWS Open Data Registry.",
      licence: { label: "Mixed open licences", url: "https://github.com/tilezen/joerd/blob/master/docs/attribution.md" },
      site: "https://registry.opendata.aws/terrain-tiles/",
      attribution: 'Terrain: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Mapzen</a>, AWS Open Data'
    },
    googletransit: {
      name: "Google transit",
      about: "Public transport lines shown as a transparent layer on top of the selected map.",
      licence: { label: "Google Maps terms", url: "https://www.google.com/intl/en/help/terms_maps/" },
      site: "https://www.google.com/maps",
      attribution: "Transit &copy; Google"
    },
    google: {
      name: "Google traffic",
      badge: "Live data",
      about: "Live traffic conditions shown as a transparent layer on top of the selected map.",
      licence: { label: "Google Maps terms", url: "https://www.google.com/intl/en/help/terms_maps/" },
      site: "https://www.google.com/maps",
      attribution: "Traffic &copy; Google"
    }
  };

  const INFO_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M4 10a6 6 0 1 0 12 0 6 6 0 1 0-12 0m5-3a1 1 0 1 0 2 0 1 1 0 1 0-2 0m0 3a1 1 0 1 1 2 0v3a1 1 0 1 1-2 0"/></svg>';
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function itemMarkup(id) {
    const p = PROVIDERS[id];
    if (!p) return "";
    const links = [
      p.site ? `<a href="${esc(p.site)}" target="_blank" rel="noopener">${esc(p.siteLabel || "Website")}</a>` : "",
      p.support ? `<a href="${esc(p.support.url)}" target="_blank" rel="noopener">${esc(p.support.label)}</a>` : ""
    ].filter(Boolean);
    return `
      <div class="wbb-attrib-item">
        <div class="wbb-attrib-name">${esc(p.name)}${p.badge ? ` <span class="wbb-attrib-note">(${esc(p.badge.toLowerCase())})</span>` : ""}</div>
        <p class="wbb-attrib-about">${esc(p.about)}</p>
        <div class="wbb-attrib-licence">Licence: <a href="${esc(p.licence.url)}" target="_blank" rel="noopener">${esc(p.licence.label)}</a></div>
        ${links.length ? `<div class="wbb-attrib-links">${links.join(" &middot; ")}</div>` : ""}
      </div>`;
  }

  function create() {
    const el = document.createElement("div");
    el.className = "wbb-attrib";
    el.innerHTML = `
      <div class="wbb-attrib-panel" role="dialog" aria-label="About these maps">
        <div class="wbb-attrib-head"><strong>About these maps</strong></div>
        <p class="wbb-attrib-intro">These maps are offered free of charge by open projects, small teams and volunteers. If you find them useful, please consider supporting or contributing to them so they can stay free for everyone.</p>
        <div class="wbb-attrib-list"></div>
      </div>
      <div class="wbb-attrib-bar">
        <span class="wbb-attrib-text"></span>
        <button type="button" class="wbb-attrib-i" aria-label="About these maps and their licences" title="About these maps" aria-expanded="false">${INFO_ICON}</button>
      </div>
    `;
    const textEl = el.querySelector(".wbb-attrib-text");
    const listEl = el.querySelector(".wbb-attrib-list");
    const infoBtn = el.querySelector(".wbb-attrib-i");
    let providers = [];

    const setOpen = open => {
      el.classList.toggle("open", open);
      infoBtn.setAttribute("aria-expanded", open ? "true" : "false");
    };
    infoBtn.addEventListener("click", () => setOpen(!el.classList.contains("open")));
    ["click", "dblclick", "mousedown", "pointerdown", "wheel", "touchstart", "contextmenu"].forEach(ev => el.addEventListener(ev, e => e.stopPropagation()));
    const onDocDown = e => {
      if (!el.contains(e.target)) setOpen(false);
    };
    const onKey = e => {
      if (e.key === "Escape" && el.classList.contains("open")) setOpen(false);
    };
    document.addEventListener("mousedown", onDocDown, true);
    document.addEventListener("keydown", onKey);

    return {
      el,
      update(ids, textHtml) {
        providers = Array.from(new Set((ids || []).filter(id => PROVIDERS[id])));
        const html = textHtml || providers.map(id => PROVIDERS[id].attribution).filter(Boolean).join(" | ");
        if (textEl.innerHTML !== html) textEl.innerHTML = html;
        textEl.querySelectorAll("a").forEach(a => {
          a.target = "_blank";
          a.rel = "noopener";
        });
        listEl.innerHTML = providers.map(itemMarkup).join("");
        el.classList.toggle("is-empty", providers.length === 0 && !html);
        if (providers.length === 0) setOpen(false);
      },
      destroy() {
        document.removeEventListener("mousedown", onDocDown, true);
        document.removeEventListener("keydown", onKey);
        el.remove();
      }
    };
  }

  window.WhereMapAttribution = { PROVIDERS, create };
})();
