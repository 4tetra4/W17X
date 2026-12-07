(function () {
  "use strict";

  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
  const DAY_MS = 86400000;

  const pad = n => String(n).padStart(2, "0");
  const toIso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromIso = s => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || "");
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  };
  const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const nightsBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY_MS);
  const escapeHtml = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function formatRange(a, b) {
    if (!a) return "Select your check-in date";
    const day = d => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    if (!b) return `${day(a)} ${a.getFullYear()}: now select your check-out date`;
    const nights = nightsBetween(a, b);
    const left = a.getFullYear() === b.getFullYear() ? day(a) : `${day(a)} ${a.getFullYear()}`;
    return `${left} to ${day(b)} ${b.getFullYear()}, ${nights} ${nights === 1 ? "night" : "nights"}`;
  }

  let active = null;

  function close() {
    if (!active) return;
    const { root, onKey, onDown, onScroll } = active;
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("mousedown", onDown, true);
    window.removeEventListener("resize", onScroll);
    root.classList.remove("show");
    setTimeout(() => root.remove(), 140);
    active = null;
  }

  function open(config) {
    close();
    const today = startOfDay(new Date());
    let start = fromIso(config.start);
    let end = fromIso(config.end);
    const allowPast = !!config.allowPast;
    if (start && end && end <= start) end = null;
    if (!allowPast && start && start < today) {
      start = null;
      end = null;
    }
    let hover = null;
    const base = start && (allowPast || start >= today) ? start : today;
    let viewYear = base.getFullYear();
    let viewMonth = base.getMonth();

    const root = document.createElement("div");
    root.className = "drp";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", config.title || "Select dates");
    root.innerHTML = `
      <div class="drp-head">
        <div class="drp-title">${escapeHtml(config.title || "Select dates")}</div>
        ${config.subtitle ? `<div class="drp-sub">${escapeHtml(config.subtitle)}</div>` : ""}
      </div>
      <div class="drp-body">
        <button type="button" class="drp-nav drp-prev" aria-label="Previous month"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg></button>
        <button type="button" class="drp-nav drp-next" aria-label="Next month"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg></button>
        <div class="drp-months"></div>
      </div>
      <div class="drp-foot">
        <div class="drp-summary"></div>
        <div class="drp-actions">
          ${config.onReset ? `<button type="button" class="drp-btn drp-btn-ghost drp-reset">${escapeHtml(config.resetLabel || "Reset")}</button>` : ""}
          <button type="button" class="drp-btn drp-btn-secondary drp-cancel">Cancel</button>
          <button type="button" class="drp-btn drp-btn-primary drp-apply">${escapeHtml(config.applyLabel || "Apply")}</button>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    const monthsEl = root.querySelector(".drp-months");
    const summaryEl = root.querySelector(".drp-summary");
    const applyBtn = root.querySelector(".drp-apply");
    const prevBtn = root.querySelector(".drp-prev");

    const monthMarkup = (year, month) => {
      const first = new Date(year, month, 1);
      const offset = (first.getDay() + 6) % 7;
      const days = new Date(year, month + 1, 0).getDate();
      let cells = "";
      for (let i = 0; i < offset; i++) cells += '<span class="drp-cell drp-empty"></span>';
      for (let d = 1; d <= days; d++) {
        const date = new Date(year, month, d);
        const disabled = !allowPast && date < today;
        cells += `<button type="button" class="drp-cell drp-day${disabled ? " is-disabled" : ""}${+date === +today ? " is-today" : ""}" data-date="${toIso(date)}" ${disabled ? "disabled" : ""}><span>${d}</span></button>`;
      }
      return `
        <div class="drp-month">
          <div class="drp-month-title">${MONTHS[month]} ${year}</div>
          <div class="drp-grid">${WEEKDAYS.map(w => `<span class="drp-wd">${w}</span>`).join("")}${cells}</div>
        </div>`;
    };

    const paintSelection = () => {
      const rangeEnd = end || (start && hover && hover > start ? hover : null);
      monthsEl.querySelectorAll(".drp-day").forEach(btn => {
        const date = fromIso(btn.dataset.date);
        const isStart = start && +date === +start;
        const isEnd = rangeEnd && +date === +rangeEnd;
        const inRange = start && rangeEnd && date > start && date < rangeEnd;
        btn.classList.toggle("is-start", !!isStart);
        btn.classList.toggle("is-end", !!isEnd);
        btn.classList.toggle("in-range", !!inRange);
        btn.classList.toggle("has-range", !!(isStart && rangeEnd));
        btn.classList.toggle("is-preview", !end && !!(inRange || isEnd));
      });
      summaryEl.textContent = formatRange(start, end);
      summaryEl.classList.toggle("is-complete", !!(start && end));
      applyBtn.disabled = !(start && end);
    };

    const render = () => {
      const second = new Date(viewYear, viewMonth + 1, 1);
      monthsEl.innerHTML = monthMarkup(viewYear, viewMonth) + monthMarkup(second.getFullYear(), second.getMonth());
      prevBtn.disabled = !allowPast && viewYear === today.getFullYear() && viewMonth <= today.getMonth();
      paintSelection();
    };

    const shift = delta => {
      const d = new Date(viewYear, viewMonth + delta, 1);
      viewYear = d.getFullYear();
      viewMonth = d.getMonth();
      render();
    };

    prevBtn.addEventListener("click", () => shift(-1));
    root.querySelector(".drp-next").addEventListener("click", () => shift(1));

    monthsEl.addEventListener("click", e => {
      const btn = e.target.closest(".drp-day");
      if (!btn || btn.disabled) return;
      const date = fromIso(btn.dataset.date);
      if (!start || end || date <= start) {
        start = date;
        end = null;
      } else {
        end = date;
      }
      paintSelection();
    });
    monthsEl.addEventListener("mouseover", e => {
      const btn = e.target.closest(".drp-day");
      const next = btn && !btn.disabled ? fromIso(btn.dataset.date) : null;
      if (+next === +hover) return;
      hover = next;
      if (start && !end) paintSelection();
    });
    monthsEl.addEventListener("mouseleave", () => {
      hover = null;
      if (start && !end) paintSelection();
    });

    root.querySelector(".drp-cancel").addEventListener("click", close);
    applyBtn.addEventListener("click", () => {
      if (!start || !end) return;
      const a = toIso(start);
      const b = toIso(end);
      close();
      config.onApply && config.onApply(a, b);
    });
    const resetBtn = root.querySelector(".drp-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        close();
        config.onReset();
      });
    }

    const place = () => {
      const anchor = config.anchor;
      const rect = anchor ? anchor.getBoundingClientRect() : { left: window.innerWidth / 2 - 330, bottom: 120, top: 120 };
      const w = root.offsetWidth;
      const h = root.offsetHeight;
      let left = Math.min(Math.max(12, rect.left), window.innerWidth - w - 12);
      let top = rect.bottom + 8;
      if (top + h > window.innerHeight - 12) top = Math.max(12, rect.top - h - 8);
      root.style.left = `${left}px`;
      root.style.top = `${top}px`;
    };

    const onKey = e => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      } else if (e.key === "Enter" && !applyBtn.disabled) {
        e.preventDefault();
        applyBtn.click();
      }
    };
    const onDown = e => {
      if (!root.contains(e.target) && !(config.anchor && config.anchor.contains(e.target))) close();
    };
    const onScroll = () => place();
    document.addEventListener("keydown", onKey, true);
    setTimeout(() => document.addEventListener("mousedown", onDown, true), 0);
    window.addEventListener("resize", onScroll);

    active = { root, onKey, onDown, onScroll };
    render();
    place();
    requestAnimationFrame(() => root.classList.add("show"));
  }

  window.WhereDatePicker = { open, close, isOpen: () => !!active };
})();
