(function () {
  if (window.__wbbInfoTips) return;
  window.__wbbInfoTips = true;

  const GLYPH =
    '<svg class="info-tip-icon" viewBox="0 0 16 16" aria-hidden="true">' +
    '<circle cx="8" cy="8" r="6.7" fill="none" stroke="currentColor" stroke-width="0.8"/>' +
    '<circle cx="8" cy="5" r="0.92" fill="currentColor"/>' +
    '<line x1="8" y1="7.9" x2="8" y2="11.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
    "</svg>";

  const style = document.createElement("style");
  style.textContent = `
    .info-tip {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 12px;
      height: 12px;
      padding: 0;
      margin-left: 5px;
      border: 0;
      border-radius: 50%;
      color: #a1a1aa;
      background: transparent;
      line-height: 0;
      font-size: 0;
      cursor: help;
      flex-shrink: 0;
      vertical-align: middle;
      position: relative;
      top: -0.5px;
      user-select: none;
      text-transform: none;
      letter-spacing: 0;
      box-sizing: border-box;
      transition: color 0.14s ease;
    }
    .info-tip .info-tip-icon {
      display: block;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }
    .info-tip:hover,
    .info-tip:focus,
    .info-tip:focus-visible {
      color: #18181b;
      outline: none;
    }
    .wbb-tip-window {
      position: fixed;
      z-index: 2147483647;
      max-width: 290px;
      padding: 10px 12px;
      border-radius: 10px;
      background: #18181b;
      color: #fafafa;
      font: 500 12px/1.5 "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      box-shadow: 0 12px 32px rgba(24, 24, 27, 0.28);
      pointer-events: none;
      opacity: 0;
      transform: translateY(4px);
      transition: opacity 0.12s ease, transform 0.12s ease;
      white-space: pre-line;
      text-align: left;
      text-transform: none;
      letter-spacing: normal;
    }
    .wbb-tip-window.show {
      opacity: 1;
      transform: none;
    }
  `;
  document.head.appendChild(style);

  function upgradeTip(el) {
    if (!el || el.dataset.wbbTipIcon === "1") return;
    el.dataset.wbbTipIcon = "1";
    if (!el.getAttribute("aria-label") && el.dataset.tip) {
      el.setAttribute("aria-label", el.dataset.tip);
    }
    el.innerHTML = GLYPH;
  }

  function hydrateTips(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.matches && root.matches(".info-tip[data-tip]")) upgradeTip(root);
    root.querySelectorAll(".info-tip[data-tip]").forEach(upgradeTip);
  }

  const win = document.createElement("div");
  win.className = "wbb-tip-window";
  win.setAttribute("role", "tooltip");

  const attach = () => {
    document.body.appendChild(win);
    hydrateTips(document);
    if (typeof MutationObserver === "function") {
      new MutationObserver(mutations => {
        mutations.forEach(m => {
          m.addedNodes.forEach(node => {
            if (node.nodeType === 1) hydrateTips(node);
          });
        });
      }).observe(document.body, { childList: true, subtree: true });
    }
  };
  if (document.body) attach();
  else document.addEventListener("DOMContentLoaded", attach);

  let current = null;
  const findTip = target => (target && target.closest ? target.closest(".info-tip[data-tip]") : null);

  function show(el) {
    current = el;
    win.textContent = el.dataset.tip;
    win.classList.add("show");
    const r = el.getBoundingClientRect();
    const w = win.offsetWidth;
    const h = win.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    let top = r.bottom + 8;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 8);
    win.style.left = `${left}px`;
    win.style.top = `${top}px`;
  }

  function hide() {
    current = null;
    win.classList.remove("show");
  }

  document.addEventListener("mouseover", e => {
    const el = findTip(e.target);
    if (el && el !== current) show(el);
    else if (!el && current) hide();
  });
  document.addEventListener("focusin", e => {
    const el = findTip(e.target);
    if (el) show(el);
  });
  document.addEventListener("focusout", hide);
  window.addEventListener("scroll", hide, true);
})();
