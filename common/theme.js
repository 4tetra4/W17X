(() => {
  const query = matchMedia("(prefers-color-scheme: dark)");
  const ticker = new MessageChannel();
  let delivered = null;
  let sending = false;

  async function report() {
    const dark = query.matches;
    if (dark === delivered || sending) return;
    sending = true;
    try {
      const reply = await chrome.runtime.sendMessage({ action: "wbbColorScheme", dark });
      if (reply) delivered = dark;
    } catch (e) {
    } finally {
      sending = false;
    }
  }

  function tick() {
    report();
    ticker.port2.postMessage(0);
  }

  ticker.port1.onmessage = () => {
    setTimeout(tick, 1000);
  };

  query.addEventListener("change", report);

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.action !== "wbbOffscreenScheme") return false;
    sendResponse({ dark: query.matches });
    return false;
  });

  tick();
})();
