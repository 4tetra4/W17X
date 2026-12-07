(() => {
  if (typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.id) return;
  if (window.__wbbSchemeReporter) return;
  window.__wbbSchemeReporter = true;

  const query = matchMedia("(prefers-color-scheme: dark)");
  const extensionPage = location.protocol === "chrome-extension:";

  function report() {
    try {
      chrome.runtime.sendMessage({ action: "wbbColorScheme", dark: query.matches }).catch(() => {});
    } catch (e) {}
  }

  function setFavicon() {
    const head = document.head || document.documentElement;
    if (!head) return;
    const suffix = query.matches ? "_white_dark_theme" : "_black_light_theme";
    document.querySelectorAll('link[rel~="icon"]:not([data-wbb-scheme])').forEach(link => link.remove());
    [16, 32].forEach(size => {
      let link = head.querySelector(`link[data-wbb-scheme="${size}"]`);
      if (!link) {
        link = document.createElement("link");
        link.rel = "icon";
        link.type = "image/png";
        link.setAttribute("sizes", `${size}x${size}`);
        link.setAttribute("data-wbb-scheme", String(size));
        head.appendChild(link);
      }
      const href = chrome.runtime.getURL(`icons/icon${size}${suffix}.png`);
      if (link.href !== href) link.href = href;
    });
  }

  function refresh() {
    if (extensionPage) setFavicon();
    report();
  }

  query.addEventListener("change", refresh);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) refresh();
  });

  refresh();
})();
