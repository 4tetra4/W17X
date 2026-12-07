(function () {
  "use strict";

  const W = window.WhereWbnb;
  if (!W) return;

  const $ = id => document.getElementById(id);
  const CATS = W.CATEGORIES;
  const CHOICE_KEYS = ["shortlist", "hidden", "seen", "settings"];
  const LABELS = {
    shortlist: "Shortlisted BnBs",
    hidden: "Blocked properties",
    seen: "New2Me history",
    settings: "Settings"
  };
  const DROP_TITLE = "Choose a backup file";
  const DROP_SUB = "A .wbnb or .csv file you exported earlier with WhereB&B";
  const number = value => Number(value || 0).toLocaleString("en-US");
  const plural = (count, one, many) => `${number(count)} ${count === 1 ? one : many}`;

  let els = null;
  let parsed = null;
  let exportNoteTimer = null;
  let busy = false;

  function popupUi() {
    return (
      window.WherePopup || {
        alert: (title, message) => window.alert(`${title}\n\n${message}`),
        confirm: (message, onConfirm) => {
          if (window.confirm(message)) onConfirm();
        }
      }
    );
  }

  const choiceBoxes = () => Array.from(els.importChoices.querySelectorAll("input[data-choice]"));

  function chosen() {
    const result = {};
    CHOICE_KEYS.forEach(key => {
      const box = els.importChoices.querySelector(`[data-choice="${key}"]`);
      result[key] = !!(box && box.checked && !box.disabled);
    });
    result.trips = result.shortlist;
    return result;
  }

  function setCount(key, text, title) {
    const el = els.importChoices.querySelector(`[data-count="${key}"]`);
    if (!el) return;
    el.textContent = text;
    const label = el.closest("label");
    if (label) label.title = title || "";
  }

  function setStat(key, value, title) {
    const el = els.modal.querySelector(`[data-stat="${key}"]`);
    if (!el) return;
    el.textContent = number(value);
    el.title = title || "";
  }

  function showTab(name) {
    const isExport = name === "export";
    els.tabExport.classList.toggle("active", isExport);
    els.tabImport.classList.toggle("active", !isExport);
    els.tabExport.setAttribute("aria-selected", String(isExport));
    els.tabImport.setAttribute("aria-selected", String(!isExport));
    els.panelExport.hidden = !isExport;
    els.panelImport.hidden = isExport;
  }

  function bind() {
    if (els) return true;
    const modal = $("dataModal");
    if (!modal) return false;
    els = {
      modal,
      close: $("closeDataModal"),
      tabExport: $("bkTabExport"),
      tabImport: $("bkTabImport"),
      panelExport: $("bkPanelExport"),
      panelImport: $("bkPanelImport"),
      exportBtn: $("exportDataBtn"),
      exportDesc: $("exportDesc"),
      importChoices: $("importChoices"),
      importBtn: $("importDataBtn"),
      file: $("importFile"),
      fileName: $("importFileName"),
      fileSub: $("importFileSub"),
      fileInfo: $("importFileInfo"),
      drop: $("importDrop")
    };
    els.exportDescDefault = els.exportDesc ? els.exportDesc.textContent : "";
    els.close.addEventListener("click", close);
    els.tabExport.addEventListener("click", () => showTab("export"));
    els.tabImport.addEventListener("click", () => showTab("import"));
    [els.tabExport, els.tabImport].forEach(tab => {
      tab.addEventListener("keydown", e => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const next = tab === els.tabExport ? els.tabImport : els.tabExport;
        next.focus();
        showTab(next.dataset.bkTab);
      });
    });
    modal.addEventListener("mousedown", e => {
      modal.__downOnBackdrop = e.target === modal;
    });
    modal.addEventListener("click", e => {
      if (e.target === modal && modal.__downOnBackdrop) close();
    });
    document.addEventListener(
      "keydown",
      e => {
        if (e.key !== "Escape" || !modal.classList.contains("show")) return;
        if (document.querySelector("#confirmationModal.show, #alertModal.show")) return;
        e.preventDefault();
        close();
      },
      true
    );
    els.importChoices.addEventListener("change", syncImportButton);
    els.exportBtn.addEventListener("click", doExport);
    els.importBtn.addEventListener("click", doImport);
    els.file.addEventListener("change", () => onFileChosen(els.file.files && els.file.files[0]));
    ["dragenter", "dragover"].forEach(type =>
      els.drop.addEventListener(type, e => {
        e.preventDefault();
        els.drop.classList.add("is-dragover");
      })
    );
    ["dragleave", "dragend"].forEach(type =>
      els.drop.addEventListener(type, () => els.drop.classList.remove("is-dragover"))
    );
    els.drop.addEventListener("drop", e => {
      e.preventDefault();
      els.drop.classList.remove("is-dragover");
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) onFileChosen(file);
    });
    return true;
  }

  function syncImportButton() {
    const selected = chosen();
    const any = CHOICE_KEYS.some(key => selected[key]);
    els.importBtn.disabled = busy || !parsed || !any;
  }

  async function refreshExportCounts() {
    const snap = await W.snapshot();
    const counts = W.localCounts(snap);
    setStat("shortlist", counts.shortlist, plural(counts.shortlist, "shortlisted property", "shortlisted properties"));
    setStat("hidden", counts.hidden, plural(counts.hidden, "hidden property", "hidden properties"));
    setStat("trips", counts.trips, plural(counts.trips, "trip", "trips"));
    setStat("places", counts.places, `${plural(counts.places, "custom location", "custom locations")} for travel times`);
  }

  function clearChoices() {
    choiceBoxes().forEach(box => {
      box.checked = false;
      box.disabled = true;
      setCount(box.dataset.choice, "");
    });
  }

  function resetImport() {
    parsed = null;
    els.file.value = "";
    els.fileName.textContent = DROP_TITLE;
    els.fileSub.textContent = DROP_SUB;
    els.drop.classList.remove("has-file", "has-error", "is-dragover");
    els.fileInfo.hidden = true;
    els.fileInfo.textContent = "";
    clearChoices();
    const merge = els.modal.querySelector('input[name="importMethod"][value="merge"]');
    if (merge) merge.checked = true;
    syncImportButton();
  }

  function formatWhen(value) {
    const time = Date.parse(value);
    if (!isFinite(time)) return "";
    return new Date(time).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  function infoLine(text, cls) {
    const p = document.createElement("p");
    p.textContent = text;
    if (cls) p.className = cls;
    els.fileInfo.appendChild(p);
    els.fileInfo.hidden = false;
  }

  function renderFileInfo(result, counts) {
    els.fileInfo.innerHTML = "";
    els.fileInfo.hidden = true;
    if (result.legacy) {
      const when = new Date(result.legacyDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
      infoLine(`Older CSV backup. Hidden properties and New2Me entries in it have no dates, so they will be dated ${when}, the date of the file.`);
    }
    if (counts.votes > 0) infoLine(`Also contains ${plural(counts.votes, "vote", "votes")}, imported with the shortlist.`);
    (result.warnings || []).forEach(text => infoLine(text, "is-warning"));
  }

  function fileSubtitle(result, file) {
    const header = result.header || {};
    const parts = [];
    if (result.legacy) parts.push("Older CSV backup");
    else parts.push(header.scope === "share" ? "Shared trip file" : "Backup");
    const when = result.legacy ? "" : formatWhen(header.createdAt);
    if (when) parts.push(`from ${when}`);
    const size = file && file.size ? ` (${file.size > 1048576 ? `${(file.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`})` : "";
    return `${parts.join(" ")}${size}`;
  }

  function shortlistTitle(counts) {
    const parts = [plural(counts.shortlist, "property", "properties")];
    if (counts.trips > 0) parts.push(plural(counts.trips, "trip", "trips"));
    if (counts.places > 0) parts.push(plural(counts.places, "custom location", "custom locations"));
    return parts.join(", ");
  }

  async function onFileChosen(file) {
    parsed = null;
    clearChoices();
    els.drop.classList.toggle("has-file", !!file);
    els.drop.classList.remove("has-error");
    els.fileInfo.hidden = true;
    els.fileInfo.innerHTML = "";
    if (!file) {
      els.fileName.textContent = DROP_TITLE;
      els.fileSub.textContent = DROP_SUB;
      syncImportButton();
      return;
    }
    els.fileName.textContent = file.name;
    els.fileSub.textContent = "Reading the file...";
    try {
      const result = await W.readFile(file);
      const counts = W.summarize(result);
      const available = {
        shortlist: counts.shortlist + counts.trips + counts.places + (counts.votes > 0 ? 1 : 0),
        hidden: counts.hidden,
        seen: counts.seen,
        settings: counts.settings
      };
      setCount("shortlist", counts.shortlist > 0 ? number(counts.shortlist) : "", available.shortlist ? shortlistTitle(counts) : "");
      setCount("hidden", available.hidden ? number(counts.hidden) : "", plural(counts.hidden, "property", "properties"));
      setCount("seen", available.seen ? number(counts.seen) : "", plural(counts.seen, "property", "properties"));
      setCount("settings", "", counts.settings > 0 ? `${plural(counts.settings, "group", "groups")} of settings` : "No settings in this file");
      CHOICE_KEYS.forEach(key => {
        const box = els.importChoices.querySelector(`[data-choice="${key}"]`);
        if (!box) return;
        box.disabled = !(available[key] > 0);
        box.checked = !box.disabled;
      });
      parsed = result;
      els.fileSub.textContent = fileSubtitle(result, file);
      renderFileInfo(result, counts);
      if (!CHOICE_KEYS.some(key => available[key] > 0)) {
        parsed = null;
        els.drop.classList.add("has-error");
        infoLine("There is nothing to import in this file.", "is-warning");
      }
    } catch (error) {
      parsed = null;
      els.drop.classList.remove("has-file");
      els.drop.classList.add("has-error");
      els.fileSub.textContent = "";
      infoLine(error && error.message ? error.message : "The file could not be read.", "is-error");
    }
    syncImportButton();
  }

  async function doExport() {
    const include = {};
    CATS.forEach(key => {
      include[key] = true;
    });
    els.exportBtn.disabled = true;
    try {
      const result = await W.exportBackup(include);
      if (els.exportDesc) {
        els.exportDesc.textContent = `Saved "${result.name}" to your Downloads folder.`;
        els.exportDesc.classList.add("is-success");
        clearTimeout(exportNoteTimer);
        exportNoteTimer = setTimeout(() => {
          els.exportDesc.textContent = els.exportDescDefault;
          els.exportDesc.classList.remove("is-success");
        }, 6000);
      }
    } catch (error) {
      popupUi().alert("Export failed", error && error.message ? error.message : "The file could not be created.");
    } finally {
      els.exportBtn.disabled = false;
    }
  }

  function describeImport(summary, categories) {
    const lines = [];
    const pair = (added, updated, one, many) => {
      const parts = [`${plural(added, one, many)} added`];
      if (updated > 0) parts.push(`${number(updated)} updated`);
      return parts.join(", ");
    };
    if (categories.shortlist) {
      let line = `${LABELS.shortlist}: ${pair(summary.shortlistAdded, summary.shortlistUpdated, "property", "properties")}`;
      if (summary.shortlistExisting > 0) line += `, ${number(summary.shortlistExisting)} kept as they were`;
      lines.push(line);
      if (summary.tripsAdded > 0) lines.push(`Trips: ${plural(summary.tripsAdded, "trip", "trips")} added`);
      if (summary.places > 0) lines.push(`Custom locations: ${plural(summary.places, "location", "locations")} added`);
    }
    if (categories.hidden) lines.push(`${LABELS.hidden}: ${number(summary.hiddenAdded)} added`);
    if (categories.seen) lines.push(`${LABELS.seen}: ${pair(summary.seenAdded, summary.seenUpdated, "property", "properties")}`);
    if (categories.settings) lines.push(`${LABELS.settings}: ${number(summary.settings)} restored`);
    if (summary.votes > 0) lines.push(`Votes: ${number(summary.votes)} imported`);
    if (summary.removed > 0) lines.push(`Removed because they were deleted later: ${number(summary.removed)}`);
    return lines.join("\n");
  }

  function doImport() {
    if (!parsed) return;
    const categories = chosen();
    if (!CHOICE_KEYS.some(key => categories[key])) return;
    const methodInput = els.modal.querySelector('input[name="importMethod"]:checked');
    const mode = methodInput ? methodInput.value : "merge";
    const run = async () => {
      busy = true;
      syncImportButton();
      const label = els.importBtn.textContent;
      els.importBtn.textContent = "Importing...";
      try {
        const summary = await W.apply(parsed, { categories, mode, source: "backup" });
        close();
        popupUi().alert("Import complete", describeImport(summary, categories));
      } catch (error) {
        popupUi().alert("Import failed", error && error.message ? error.message : "The file could not be imported.");
      } finally {
        busy = false;
        els.importBtn.textContent = label;
        syncImportButton();
      }
    };
    if (mode !== "replace") {
      run();
      return;
    }
    const replaceLabels = {
      shortlist: "shortlisted BnBs (including trips and custom locations)",
      hidden: "blocked properties",
      seen: "New2Me history",
      settings: "settings"
    };
    const names = CHOICE_KEYS.filter(key => categories[key]).map(key => replaceLabels[key]);
    const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
    popupUi().confirm(`Replace your current ${list} with the data in this file?`, run, { title: "Replace current data", confirmLabel: "Replace", danger: true });
  }

  async function open(tab) {
    if (!bind()) return;
    resetImport();
    showTab(tab === "import" ? "import" : "export");
    els.modal.classList.add("show");
    try {
      await refreshExportCounts();
    } catch (e) {}
  }

  function close() {
    if (!els) return;
    els.modal.classList.remove("show");
  }

  window.WhereBackup = { open, close };
})();
