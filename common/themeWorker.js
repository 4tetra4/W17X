(() => {
  const DOC_PATH = "common/theme.html";
  const DOC_URL = chrome.runtime.getURL(DOC_PATH);
  const STATE_KEY = "wbbColorScheme";
  const SIZES = [16, 32, 48, 128];
  const PAIR_DELAY = 450;
  let state = null;
  let painted = null;
  let queue = Promise.resolve();
  let creating = null;
  let pairTimer = null;

  const iconPaths = dark =>
    Object.fromEntries(SIZES.map(size => [String(size), `/icons/icon${size}${dark ? "_white_dark_theme" : "_black_light_theme"}.png`]));

  async function iconImageData(dark) {
    const result = {};
    for (const [size, path] of Object.entries(iconPaths(dark))) {
      const edge = Number(size);
      const response = await fetch(chrome.runtime.getURL(path.slice(1)));
      const bitmap = await createImageBitmap(await response.blob());
      const canvas = new OffscreenCanvas(edge, edge);
      const context = canvas.getContext("2d");
      context.clearRect(0, 0, edge, edge);
      context.drawImage(bitmap, 0, 0, edge, edge);
      result[size] = context.getImageData(0, 0, edge, edge);
    }
    return result;
  }

  async function paint(dark) {
    if (painted === dark) return;
    try {
      await chrome.action.setIcon({ path: iconPaths(dark) });
    } catch (error) {
      await chrome.action.setIcon({ imageData: await iconImageData(dark) });
    }
    painted = dark;
  }

  async function loadState() {
    if (state) return state;
    let stored = null;
    try {
      stored = (await chrome.storage.local.get(STATE_KEY))[STATE_KEY];
    } catch (e) {}
    state = Object.assign(
      { dark: null, os: null, page: null, pairPage: null, pairOs: null, decoupled: false },
      stored && typeof stored === "object" ? stored : {}
    );
    return state;
  }

  function update(mutate) {
    const run = queue.then(async () => {
      const current = await loadState();
      const before = JSON.stringify(current);
      const target = mutate(current);
      if (typeof target === "boolean") {
        await paint(target);
        current.dark = target;
      }
      if (JSON.stringify(current) !== before) {
        await chrome.storage.local.set({ [STATE_KEY]: Object.assign({}, current) });
      }
    });
    queue = run.catch(() => {});
    return run;
  }

  async function readOs() {
    try {
      const reply = await chrome.runtime.sendMessage({ action: "wbbOffscreenScheme" });
      return reply && typeof reply.dark === "boolean" ? reply.dark : null;
    } catch (e) {
      return null;
    }
  }

  function fromOs(dark) {
    return update(current => {
      current.os = dark;
      return current.decoupled ? undefined : dark;
    });
  }

  function pairSoon() {
    clearTimeout(pairTimer);
    pairTimer = setTimeout(async () => {
      pairTimer = null;
      const os = await readOs();
      if (typeof os !== "boolean") return;
      update(current => {
        current.os = os;
        const page = current.page;
        if (typeof page !== "boolean") return undefined;
        if (page !== os) {
          current.decoupled = true;
        } else if (typeof current.pairPage === "boolean" && current.pairPage !== page && current.pairOs !== os) {
          current.decoupled = false;
        }
        current.pairPage = page;
        current.pairOs = os;
        return undefined;
      }).catch(() => {});
    }, PAIR_DELAY);
  }

  function fromPage(dark) {
    const run = update(current => {
      current.page = dark;
      return dark;
    });
    pairSoon();
    return run;
  }

  async function hasDocument() {
    try {
      const contexts = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"], documentUrls: [DOC_URL] });
      return contexts.length > 0;
    } catch (e) {
      return false;
    }
  }

  async function ensureDocument() {
    if (!chrome.offscreen || typeof chrome.offscreen.createDocument !== "function") return false;
    if (await hasDocument()) return true;
    if (!creating) {
      creating = chrome.offscreen
        .createDocument({
          url: DOC_PATH,
          reasons: ["MATCH_MEDIA"],
          justification: "Reads the browser light or dark mode so the toolbar icon stays visible."
        })
        .then(
          () => true,
          async error => {
            if (await hasDocument()) return true;
            throw error;
          }
        )
        .finally(() => {
          creating = null;
        });
    }
    return creating;
  }

  async function sync() {
    try {
      await ensureDocument();
    } catch (e) {}
    const os = await readOs();
    if (typeof os === "boolean") await fromOs(os).catch(() => {});
  }

  async function start() {
    await update(current => (typeof current.dark === "boolean" ? current.dark : undefined)).catch(() => {});
    await sync();
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.action !== "wbbColorScheme" || typeof message.dark !== "boolean") return false;
    if (!sender || sender.id !== chrome.runtime.id) return false;
    const task = sender.url === DOC_URL ? fromOs(message.dark) : fromPage(message.dark);
    task.then(
      () => sendResponse({ ok: true }),
      () => sendResponse({ ok: false })
    );
    return true;
  });

  chrome.runtime.onStartup.addListener(() => {
    sync();
  });

  chrome.runtime.onInstalled.addListener(() => {
    sync();
  });

  if (chrome.windows && chrome.windows.onFocusChanged) {
    chrome.windows.onFocusChanged.addListener(windowId => {
      if (windowId !== chrome.windows.WINDOW_ID_NONE) sync();
    });
  }

  start();
})();
