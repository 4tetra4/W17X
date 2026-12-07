(function () {
  "use strict";

  const H = window.WhereHistory;
  if (!H) return;

  const KEYS = H.KEYS;
  const ROW_HEIGHT = 34;
  const BUFFER = 10;
  const RELOAD_DELAY_MS = 900;
  const LARGE_LIST = 50000;
  const MAX_SCROLL_HEIGHT = 4000000;
  const $ = id => document.getElementById(id);
  const get = keys => new Promise(resolve => chrome.storage.local.get(keys, values => resolve(values || {})));
  const set = values => new Promise(resolve => chrome.storage.local.set(values, () => resolve()));
  const number = value => Number(value).toLocaleString("en-US");
  const plural = (count, one, many) => `${number(count)} ${count === 1 ? one : many}`;

  const KINDS = {
    hidden: {
      title: "Hidden properties",
      recordedLabel: "Hidden on",
      noun: ["hidden property", "hidden properties"],
      empty: "You have not hidden any properties yet. Use the eye icon on Airbnb to hide the ones you do not want to see again.",
      columns: [
        { key: "id", label: "Property" },
        { key: "recorded", label: "Hidden on" },
        { key: "travel", label: "Travel dates" }
      ]
    },
    seen: {
      title: "New2Me viewing history",
      recordedLabel: "Last seen",
      noun: ["property", "properties"],
      empty: "There is no viewing history yet. Turn on New2Me and browse Airbnb search results to start tracking.",
      columns: [
        { key: "id", label: "Property" },
        { key: "recorded", label: "Last seen" },
        { key: "travel", label: "Travel dates" },
        { key: "seconds", label: "Viewed" }
      ]
    }
  };

  const state = {
    kind: "hidden",
    entries: [],
    shown: [],
    selected: new Set(),
    anchor: null,
    basis: "recorded",
    sort: { key: "recorded", dir: -1 },
    open: false,
    reloadTimer: null,
    loading: false,
    renderQueued: false,
    loadToken: 0
  };
  let els = null;

  function confirmAction(message, onConfirm, options) {
    if (window.WherePopup && typeof window.WherePopup.confirm === "function") {
      window.WherePopup.confirm(message, onConfirm, options);
    } else if (window.confirm(message)) {
      onConfirm();
    }
  }

  function formatDate(ms) {
    if (!ms) return "Unknown";
    return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }

  function formatDateTime(ms) {
    if (!ms) return "Unknown";
    return new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  function parseDay(text) {
    if (!H.isDate(text)) return null;
    const [y, m, d] = text.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function formatRange(ci, co) {
    const a = parseDay(ci);
    const b = parseDay(co);
    if (!a || !b) return "";
    const month = date => date.toLocaleDateString("en-US", { month: "short" });
    if (a.getFullYear() === b.getFullYear()) {
      if (a.getMonth() === b.getMonth()) return `${a.getDate()}-${b.getDate()} ${month(a)} ${a.getFullYear()}`;
      return `${a.getDate()} ${month(a)}-${b.getDate()} ${month(b)} ${a.getFullYear()}`;
    }
    const short = date => `${date.getDate()} ${month(date)} ${String(date.getFullYear()).slice(2)}`;
    return `${short(a)}-${short(b)}`;
  }

  function formatSeconds(value) {
    const total = Math.round(Number(value) || 0);
    if (total < 60) return `${total}s`;
    const minutes = Math.floor(total / 60);
    if (minutes < 10) return `${minutes}m ${total % 60}s`;
    if (minutes < 60) return `${minutes}m`;
    return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  }

  const listingDigits = id => String(id || "").replace(/^listing_/, "");

  function bind() {
    if (els) return true;
    const modal = $("historyModal");
    if (!modal) return false;
    els = {
      modal,
      title: $("historyTitle"),
      total: $("historyTotal"),
      close: $("closeHistoryModal"),
      auto: $("historyAuto"),
      autoToggle: $("historyAutoToggle"),
      autoDays: $("historyAutoDays"),
      segment: modal.querySelector(".history-segment"),
      from: $("historyFrom"),
      to: $("historyTo"),
      resetRange: $("historyResetRange"),
      age: $("historyAge"),
      ageUnit: $("historyAgeUnit"),
      selectOlder: $("historySelectOlder"),
      deleteOlder: $("historyDeleteOlder"),
      table: modal.querySelector(".history-table"),
      head: $("historyHead"),
      scroll: $("historyScroll"),
      spacer: $("historySpacer"),
      empty: $("historyEmpty"),
      deleteAll: $("historyDeleteAll"),
      deleteSelected: $("historyDeleteSelected")
    };

    els.close.addEventListener("click", close);
    modal.addEventListener("mousedown", e => {
      modal.__downOnBackdrop = e.target === modal;
    });
    modal.addEventListener("click", e => {
      if (e.target === modal && modal.__downOnBackdrop) close();
    });
    document.addEventListener("keydown", onKeyDown, true);

    els.segment.addEventListener("click", e => {
      const button = e.target.closest("[data-basis]");
      if (!button || button.dataset.basis === state.basis) return;
      state.basis = button.dataset.basis;
      syncSegment();
      applyFilter();
    });
    [els.from, els.to].forEach(input => input.addEventListener("change", applyFilter));
    els.resetRange.addEventListener("click", () => {
      els.from.value = "";
      els.to.value = "";
      applyFilter();
    });
    els.selectOlder.addEventListener("click", selectOlder);
    els.deleteOlder.addEventListener("click", deleteOlder);
    els.deleteSelected.addEventListener("click", deleteSelected);
    els.deleteAll.addEventListener("click", deleteAll);
    els.head.addEventListener("click", e => {
      const button = e.target.closest("[data-sort]");
      if (!button) return;
      const key = button.dataset.sort;
      state.sort = state.sort.key === key ? { key, dir: -state.sort.dir } : { key, dir: key === "id" ? 1 : -1 };
      applyFilter();
    });

    els.scroll.addEventListener("scroll", queueRender, { passive: true });
    els.scroll.addEventListener("mousedown", e => {
      if (e.shiftKey || e.ctrlKey || e.metaKey) e.preventDefault();
    });
    els.scroll.addEventListener("click", onListClick);

    els.autoToggle.addEventListener("change", saveAutoDelete);
    els.autoDays.addEventListener("change", saveAutoDelete);

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !state.open) return;
      const watched = state.kind === "hidden" ? [KEYS.BLOCKED, KEYS.BLOCKED_META] : [KEYS.SEEN, KEYS.SEEN_META];
      if (!watched.some(key => changes[key])) return;
      clearTimeout(state.reloadTimer);
      state.reloadTimer = setTimeout(reload, state.entries.length > LARGE_LIST ? RELOAD_DELAY_MS * 4 : RELOAD_DELAY_MS);
    });
    return true;
  }

  function queueRender() {
    if (state.renderQueued) return;
    state.renderQueued = true;
    requestAnimationFrame(() => {
      state.renderQueued = false;
      renderRows();
    });
  }

  function scrollGeometry() {
    const total = state.shown.length;
    const virtual = total * ROW_HEIGHT;
    const real = Math.min(virtual, MAX_SCROLL_HEIGHT);
    const view = els.scroll.clientHeight || 220;
    const ratio = real > view && virtual > real ? (virtual - view) / (real - view) : 1;
    return { total, virtual, real, view, ratio };
  }

  function scrollToIndex(index) {
    const { ratio } = scrollGeometry();
    els.scroll.scrollTop = Math.max(0, (index * ROW_HEIGHT - ROW_HEIGHT) / ratio);
  }

  const yieldToUi = () => new Promise(resolve => setTimeout(resolve, 0));

  function syncSegment() {
    els.segment.querySelectorAll("[data-basis]").forEach(button => {
      const active = button.dataset.basis === state.basis;
      button.classList.toggle("active", active);
      button.setAttribute("aria-checked", String(active));
    });
  }

  function renderHead() {
    const config = KINDS[state.kind];
    els.table.classList.toggle("is-seen", state.kind === "seen");
    els.head.innerHTML = "";
    config.columns.forEach(column => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "history-cell history-sort";
      button.dataset.sort = column.key;
      const active = state.sort.key === column.key;
      button.classList.toggle("active", active);
      button.innerHTML = `<span></span><i class="history-sort-arrow">${active ? (state.sort.dir > 0 ? "&#9650;" : "&#9660;") : ""}</i>`;
      button.firstChild.textContent = column.label;
      button.title = `Sort by ${column.label.toLowerCase()}`;
      els.head.appendChild(button);
    });
  }

  async function reload() {
    const token = ++state.loadToken;
    const firstLoad = state.entries.length === 0;
    if (firstLoad) {
      state.loading = true;
      renderRows();
    }
    const keys = state.kind === "hidden" ? [KEYS.BLOCKED, KEYS.BLOCKED_META, KEYS.SETTINGS] : [KEYS.SEEN, KEYS.SEEN_META, KEYS.SETTINGS];
    const data = await get(keys);
    if (token !== state.loadToken) return;
    const settings = data[KEYS.SETTINGS] || {};
    const entries = [];
    if (state.kind === "hidden") {
      const meta = data[KEYS.BLOCKED_META] || {};
      const blocked = Array.isArray(data[KEYS.BLOCKED]) ? data[KEYS.BLOCKED] : [];
      const unique = new Set();
      for (let i = 0; i < blocked.length; i++) {
        const id = blocked[i];
        if (typeof id !== "string" || unique.has(id)) continue;
        unique.add(id);
        const entry = H.normalizeHidden(meta[id]);
        entries.push({ id, key: idKey(id), recorded: entry ? entry.at || 0 : 0, ci: entry && entry.ci, co: entry && entry.co, est: !!(entry && entry.est), src: entry && entry.src });
        if (i > 0 && i % 40000 === 0) {
          await yieldToUi();
          if (token !== state.loadToken) return;
        }
      }
    } else {
      const seen = data[KEYS.SEEN] || {};
      const meta = data[KEYS.SEEN_META] || {};
      const ids = Object.keys(seen);
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        const seconds = Number(seen[id]);
        if (!(seconds > 0)) continue;
        const entry = H.normalizeSeen(meta[id]);
        entries.push({ id, key: idKey(id), recorded: entry ? entry.last || 0 : 0, first: entry ? entry.first : null, ci: entry && entry.ci, co: entry && entry.co, est: !!(entry && entry.est), seconds });
        if (i > 0 && i % 40000 === 0) {
          await yieldToUi();
          if (token !== state.loadToken) return;
        }
      }
      els.autoToggle.checked = !!settings.seenAutoDelete;
      if (document.activeElement !== els.autoDays) els.autoDays.value = String(Math.max(1, Math.round(Number(settings.seenAutoDeleteDays) || H.DEFAULT_AUTO_DELETE_DAYS)));
      els.autoDays.disabled = !settings.seenAutoDelete;
    }
    state.entries = entries;
    state.loading = false;
    const valid = new Set(entries.map(entry => entry.id));
    state.selected.forEach(id => {
      if (!valid.has(id)) state.selected.delete(id);
    });
    if (state.anchor && !valid.has(state.anchor)) state.anchor = null;
    els.total.textContent = number(state.entries.length);
    applyFilter();
  }

  function rangeActive() {
    return !!(els.from.value || els.to.value);
  }

  function idKey(id) {
    return listingDigits(id).padStart(24, "0");
  }

  function matchesRange(entry) {
    const from = els.from.value;
    const to = els.to.value;
    if (!from && !to) return true;
    if (state.basis === "travel") return H.travelOverlaps(entry, from, to);
    if (!entry.recorded) return false;
    if (from && entry.recorded < H.dayStart(from)) return false;
    if (to && entry.recorded > H.dayEnd(to)) return false;
    return true;
  }

  function comparator(key, dir) {
    const byKey = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
    if (key === "id") return (a, b) => byKey(a, b) * dir;
    if (key === "travel") return (a, b) => {
      const x = a.ci || "";
      const y = b.ci || "";
      return (x < y ? -1 : x > y ? 1 : 0) * dir || byKey(a, b);
    };
    const field = key === "seconds" ? "seconds" : "recorded";
    return (a, b) => ((a[field] || 0) - (b[field] || 0)) * dir || byKey(a, b);
  }

  function applyFilter() {
    const { key, dir } = state.sort;
    const filtering = rangeActive();
    state.shown = filtering ? state.entries.filter(matchesRange) : state.entries.slice();
    state.shown.sort(comparator(key, dir));
    if (state.selected.size > 0 && filtering) {
      const shownIds = new Set(state.shown.map(entry => entry.id));
      state.selected.forEach(id => {
        if (!shownIds.has(id)) state.selected.delete(id);
      });
    }
    els.resetRange.hidden = !filtering;
    renderHead();
    renderRows();
    refreshSelection();
  }

  function rowElement(entry, index) {
    const row = document.createElement("div");
    row.className = "history-row";
    row.dataset.index = String(index);
    row.setAttribute("role", "option");
    row.style.top = `${index * ROW_HEIGHT}px`;
    const selected = state.selected.has(entry.id);
    row.classList.toggle("selected", selected);
    row.setAttribute("aria-selected", String(selected));

    const property = document.createElement("div");
    property.className = "history-cell history-property";
    const url = H.roomUrl(entry.id);
    const label = document.createElement("span");
    label.className = "history-id";
    label.textContent = listingDigits(entry.id);
    property.appendChild(label);
    if (url) {
      const link = document.createElement("a");
      link.className = "history-open";
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.title = "Open this property on Airbnb";
      link.setAttribute("aria-label", "Open this property on Airbnb");
      link.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>';
      property.appendChild(link);
    }
    if (entry.src === "share") {
      const tag = document.createElement("span");
      tag.className = "history-tag";
      tag.textContent = "Shared";
      tag.title = "Added from a trip someone shared with you";
      property.appendChild(tag);
    }
    row.appendChild(property);

    const recorded = document.createElement("div");
    recorded.className = "history-cell history-date-cell";
    recorded.textContent = entry.recorded ? `${entry.est ? "Before " : ""}${formatDate(entry.recorded)}` : "Unknown";
    if (entry.est) {
      recorded.classList.add("is-estimate");
      recorded.title = `The exact date is not known. It was recorded on or before ${formatDate(entry.recorded)}.`;
    } else if (state.kind === "seen") {
      recorded.title = `First seen: ${formatDateTime(entry.first)}\nLast seen: ${formatDateTime(entry.recorded)}`;
    } else {
      recorded.title = formatDateTime(entry.recorded);
    }
    row.appendChild(recorded);

    const travel = document.createElement("div");
    travel.className = "history-cell history-travel-cell";
    const range = formatRange(entry.ci, entry.co);
    travel.textContent = range || "No dates";
    if (!range) travel.classList.add("is-muted");
    row.appendChild(travel);

    if (state.kind === "seen") {
      const seconds = document.createElement("div");
      seconds.className = "history-cell history-seconds-cell";
      seconds.textContent = formatSeconds(entry.seconds);
      row.appendChild(seconds);
    }
    return row;
  }

  function renderRows() {
    if (!els) return;
    const { total, real, view, ratio } = scrollGeometry();
    els.spacer.style.height = `${real}px`;
    els.scroll.querySelectorAll(".history-row").forEach(row => row.remove());
    const config = KINDS[state.kind];
    if (state.loading) {
      els.empty.hidden = false;
      els.empty.innerHTML = '<span class="history-loading"><span class="travel-dots"><i></i><i></i><i></i></span>Loading the list...</span>';
      return;
    }
    els.empty.hidden = total > 0;
    if (total === 0) {
      els.empty.textContent = state.entries.length === 0 ? config.empty : "No entries match this date range.";
      return;
    }
    const top = els.scroll.scrollTop;
    const virtualTop = top * ratio;
    const offset = top - virtualTop;
    const start = Math.max(0, Math.floor(virtualTop / ROW_HEIGHT) - BUFFER);
    const end = Math.min(total, Math.ceil((virtualTop + view) / ROW_HEIGHT) + BUFFER);
    const fragment = document.createDocumentFragment();
    for (let index = start; index < end; index++) {
      const row = rowElement(state.shown[index], index);
      row.style.top = `${index * ROW_HEIGHT + offset}px`;
      fragment.appendChild(row);
    }
    els.scroll.appendChild(fragment);
  }

  function refreshSelection() {
    if (!els) return;
    els.scroll.querySelectorAll(".history-row[data-index]").forEach(row => {
      const entry = state.shown[Number(row.dataset.index)];
      const selected = !!entry && state.selected.has(entry.id);
      row.classList.toggle("selected", selected);
      row.setAttribute("aria-selected", String(selected));
    });
    const count = state.selected.size;
    const total = state.entries.length;
    els.deleteSelected.disabled = count === 0;
    els.deleteSelected.textContent = count > 0 ? `Delete selected (${number(count)})` : "Delete selected";
    els.deleteAll.disabled = total === 0;
    els.selectOlder.disabled = total === 0;
    els.deleteOlder.disabled = total === 0;
  }

  function onListClick(e) {
    if (e.target.closest(".history-open")) return;
    const row = e.target.closest(".history-row[data-index]");
    if (!row) return;
    const index = Number(row.dataset.index);
    const entry = state.shown[index];
    if (!entry) return;
    const id = entry.id;
    if (e.shiftKey && state.anchor) {
      const from = state.shown.findIndex(item => item.id === state.anchor);
      if (from !== -1) {
        if (!(e.ctrlKey || e.metaKey)) state.selected.clear();
        const [low, high] = from < index ? [from, index] : [index, from];
        for (let i = low; i <= high; i++) state.selected.add(state.shown[i].id);
      }
    } else if (e.ctrlKey || e.metaKey) {
      if (state.selected.has(id)) state.selected.delete(id);
      else state.selected.add(id);
      state.anchor = id;
    } else {
      const only = state.selected.size === 1 && state.selected.has(id);
      state.selected.clear();
      if (!only) state.selected.add(id);
      state.anchor = id;
    }
    refreshSelection();
  }

  function onKeyDown(e) {
    if (!state.open) return;
    const typing = e.target instanceof Element && e.target.matches("input, select, textarea");
    if (e.key === "Escape") {
      if (document.querySelector("#confirmationModal.show, #alertModal.show")) return;
      e.preventDefault();
      e.stopPropagation();
      if (state.selected.size > 0 && !typing) {
        state.selected.clear();
        refreshSelection();
      } else {
        close();
      }
      return;
    }
    if (typing || document.querySelector("#confirmationModal.show, #alertModal.show")) return;
    if ((e.key === "Delete" || e.key === "Backspace") && state.selected.size > 0) {
      e.preventDefault();
      deleteSelected();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && state.shown.length > 0) {
      e.preventDefault();
      state.shown.forEach(entry => state.selected.add(entry.id));
      refreshSelection();
    } else if ((e.key === "Home" || e.key === "End") && e.target === els.scroll) {
      e.preventDefault();
      els.scroll.scrollTop = e.key === "Home" ? 0 : els.scroll.scrollHeight;
    }
  }

  function olderThanCutoff() {
    const amount = Math.max(1, Math.round(Number(els.age.value) || 1));
    const unit = Number(els.ageUnit.value) || 1;
    els.age.value = String(amount);
    return { cutoff: Date.now() - amount * unit * H.DAY_MS, label: `${amount} ${els.ageUnit.options[els.ageUnit.selectedIndex].text.replace(/s$/, amount === 1 ? "" : "s")}` };
  }

  function olderEntries() {
    const { cutoff } = olderThanCutoff();
    return state.entries.filter(entry => entry.recorded && entry.recorded < cutoff);
  }

  function selectOlder() {
    const matches = olderEntries();
    if (rangeActive()) {
      els.from.value = "";
      els.to.value = "";
    }
    state.selected = new Set(matches.map(entry => entry.id));
    applyFilter();
    const first = state.shown.findIndex(entry => state.selected.has(entry.id));
    if (first > -1) scrollToIndex(first);
    renderRows();
    refreshSelection();
  }

  function describe(count) {
    const [one, many] = KINDS[state.kind].noun;
    return plural(count, one, many);
  }

  function confirmDelete(ids, intro) {
    if (ids.length === 0) return;
    const hidden = state.kind === "hidden";
    const message = hidden
      ? `${intro}Delete ${describe(ids.length)} from your hidden list? They will appear in Airbnb search results again.`
      : `${intro}Delete the viewing history for ${describe(ids.length)}? They will be treated as new again in New2Me.`;
    confirmAction(message, () => remove(ids), { title: hidden ? "Delete hidden properties" : "Delete viewing history", confirmLabel: "Delete", danger: true });
  }

  function deleteOlder() {
    const matches = olderEntries();
    const { label } = olderThanCutoff();
    if (matches.length === 0) {
      if (window.WherePopup && typeof window.WherePopup.alert === "function") {
        window.WherePopup.alert("No matching entries", `There are no entries older than ${label}.`);
      }
      return;
    }
    confirmDelete(
      matches.map(entry => entry.id),
      `${number(matches.length)} ${matches.length === 1 ? "entry is" : "entries are"} older than ${label}. `
    );
  }

  function deleteSelected() {
    confirmDelete(Array.from(state.selected), "");
  }

  function deleteAll() {
    const ids = state.entries.map(entry => entry.id);
    confirmDelete(ids, "This affects every entry in the list. ");
  }

  async function remove(ids) {
    const doomed = new Set(ids);
    if (state.kind === "hidden") {
      const data = await get([KEYS.BLOCKED, KEYS.BLOCKED_META]);
      const blocked = (data[KEYS.BLOCKED] || []).filter(id => !doomed.has(id));
      const meta = Object.assign({}, data[KEYS.BLOCKED_META] || {});
      doomed.forEach(id => delete meta[id]);
      await set({ [KEYS.BLOCKED]: blocked, [KEYS.BLOCKED_META]: meta });
    } else {
      const data = await get([KEYS.SEEN, KEYS.SEEN_META]);
      const seen = Object.assign({}, data[KEYS.SEEN] || {});
      const meta = Object.assign({}, data[KEYS.SEEN_META] || {});
      doomed.forEach(id => {
        delete seen[id];
        delete meta[id];
      });
      await set({ [KEYS.SEEN]: seen, [KEYS.SEEN_META]: meta });
    }
    doomed.forEach(id => state.selected.delete(id));
    clearTimeout(state.reloadTimer);
    await reload();
  }

  async function saveAutoDelete() {
    const days = Math.max(1, Math.min(3650, Math.round(Number(els.autoDays.value) || H.DEFAULT_AUTO_DELETE_DAYS)));
    els.autoDays.value = String(days);
    els.autoDays.disabled = !els.autoToggle.checked;
    const data = await get([KEYS.SETTINGS]);
    const settings = Object.assign({}, data[KEYS.SETTINGS] || {}, { seenAutoDelete: els.autoToggle.checked, seenAutoDeleteDays: days });
    await set({ [KEYS.SETTINGS]: settings });
    if (!settings.seenAutoDelete) {
      refreshSelection();
      return;
    }
    await H.pruneSeen();
    clearTimeout(state.reloadTimer);
    await reload();
  }

  async function open(kind) {
    if (!bind()) return;
    state.kind = KINDS[kind] ? kind : "hidden";
    state.selected = new Set();
    state.anchor = null;
    state.basis = "recorded";
    state.sort = { key: "recorded", dir: -1 };
    state.entries = [];
    state.shown = [];
    els.from.value = "";
    els.to.value = "";
    els.title.textContent = KINDS[state.kind].title;
    els.auto.hidden = state.kind !== "seen";
    els.modal.querySelector('[data-basis="recorded"]').textContent = state.kind === "seen" ? "Date last seen" : "Date hidden";
    els.deleteAll.textContent = "Delete all";
    syncSegment();
    state.open = true;
    els.modal.classList.add("show");
    els.scroll.scrollTop = 0;
    await reload();
    els.scroll.focus({ preventScroll: true });
  }

  function close() {
    if (!els) return;
    state.open = false;
    clearTimeout(state.reloadTimer);
    els.modal.classList.remove("show");
  }

  window.WhereHistoryManager = { open, close };
})();
