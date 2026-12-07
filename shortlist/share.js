(() => {
  "use strict";

  const modal = document.getElementById("shareModal");
  const W = window.WhereWbnb;
  if (!modal || !W) return;

  const KEYS = {
    shortlisted: "airbxbShortlisted",
    details: "airbxbShortlistDetails",
    notes: "airbxbShortlistComments",
    trips: "airbxbTrips",
    blocked: "airbxbBlocked"
  };
  const STORE_URL = "https://chromewebstore.google.com/search/WhereB&B";
  const UNASSIGNED = "unassigned";
  const TOAST_MS = 6000;
  const enc = encodeURIComponent;

  const $ = id => document.getElementById(id);
  const tripList = $("shareTripList");
  const notesBox = $("shareNotes");
  const hiddenBox = $("shareHidden");
  const hiddenCount = $("shareHiddenCount");
  const hint = $("shareHint");
  const status = $("shareStatus");
  const sendBtn = $("shareSendBtn");
  const downloadBtn = $("shareDownloadBtn");
  const importBtn = $("shareImportBtn");
  const importInput = $("shareImportFile");

  const toast = document.createElement("div");
  toast.className = "share-toast";
  toast.setAttribute("role", "status");
  document.body.appendChild(toast);
  let toastTimer = null;

  const getStore = keys => new Promise(resolve => chrome.storage.local.get(keys, resolve));
  const setStore = values => new Promise(resolve => chrome.storage.local.set(values, resolve));
  const countLabel = (count, noun) => `${count} ${count === 1 ? noun : noun === "property" ? "properties" : `${noun}s`}`;
  const fileNameFor = selected => {
    const trips = selected.filter(group => group.isTrip);
    const base = trips.length === 1 && selected.length === 1 ? trips[0].name.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 40) : "";
    return `WhereB&B ${base ? `${base} trip` : selected.length === 1 ? "Trip" : "Trips"}${W.EXTENSION}`;
  };
  const selectedGroups = () => groups.filter(group => group.box.checked);
  const mailtoUrl = (subject, body) => `mailto:?subject=${enc(subject)}&body=${enc(body.replace(/\n/g, "\r\n"))}`;

  let groups = [];
  let snapshot = { details: {}, notes: {}, blocked: [] };
  let wbnbSnapshot = null;

  function makeFile(text, fileName) {
    try {
      return new File([text], fileName, { type: W.MIME });
    } catch (e) {
      return null;
    }
  }

  function shareable(payload) {
    try {
      return typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare(payload);
    } catch (e) {
      return false;
    }
  }

  const hasShareMenu = () => {
    const probe = makeFile("{}\n", `x${W.EXTENSION}`);
    return !!probe && shareable({ files: [probe] });
  };

  function setStatus(text, isError) {
    status.textContent = text || "";
    status.classList.toggle("is-error", !!isError);
  }

  function showToast(text, isError) {
    clearTimeout(toastTimer);
    toast.textContent = text;
    toast.classList.toggle("is-error", !!isError);
    toast.classList.add("show");
    toastTimer = setTimeout(() => toast.classList.remove("show"), TOAST_MS);
  }

  function refresh() {
    const selected = selectedGroups();
    const fileName = fileNameFor(selected);
    sendBtn.disabled = selected.length === 0;
    downloadBtn.disabled = selected.length === 0;
    hiddenCount.textContent = `(${snapshot.blocked.length})`;
    if (groups.length === 0) {
      hint.textContent = "Your shortlist is empty. Shortlist a few properties on Airbnb, then come back to share them.";
    } else if (selected.length === 0) {
      hint.textContent = "Select at least one trip to share.";
    } else if (hasShareMenu()) {
      hint.textContent = `Share opens the share menu of your computer with ${fileName} and a ready-made message. Choose Mail or any other app and the file is attached for you.`;
    } else {
      hint.textContent = `Share saves ${fileName} to your Downloads folder and opens an email with a ready-made message. Attach the file and press Send.`;
    }
  }

  function renderGroups(preselected) {
    tripList.textContent = "";
    groups.forEach(group => {
      const row = document.createElement("label");
      row.className = "share-check";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = preselected.includes(group.key);
      const name = document.createElement("span");
      name.className = "share-check-name";
      name.textContent = group.name;
      const count = document.createElement("span");
      count.className = "share-check-count";
      count.textContent = countLabel(group.ids.length, "property");
      row.append(box, name, count);
      tripList.appendChild(row);
      group.box = box;
    });
    tripList.hidden = groups.length === 0;
  }

  async function load() {
    const stored = await getStore(Object.values(KEYS));
    const tripsData = stored[KEYS.trips] || {};
    const trips = Array.isArray(tripsData.trips) ? tripsData.trips : [];
    const propertyTrips = tripsData.propertyTrips || {};
    const byTrip = new Map(trips.map(trip => [trip.id, []]));
    const loose = [];
    (stored[KEYS.shortlisted] || []).forEach(id => (byTrip.get(propertyTrips[id]) || loose).push(id));

    groups = trips.map(trip => ({ key: trip.id, name: trip.name, ids: byTrip.get(trip.id), isTrip: true })).filter(group => group.ids.length > 0);
    if (loose.length > 0) {
      groups.push({ key: UNASSIGNED, name: trips.length > 0 ? "Properties without a trip" : "All shortlisted properties", ids: loose, isTrip: false });
    }
    snapshot = { details: stored[KEYS.details] || {}, notes: stored[KEYS.notes] || {}, blocked: stored[KEYS.blocked] || [] };
    wbnbSnapshot = await W.snapshot();

    const active = tripsData.activeTrip;
    renderGroups(groups.some(group => group.key === active) ? [active] : groups.map(group => group.key));
    refresh();
  }

  async function open() {
    setStatus("");
    await load();
    modal.classList.add("show");
  }

  const close = () => modal.classList.remove("show");

  function hasTravel(selected) {
    if (!wbnbSnapshot) return false;
    return selected.some(group => group.isTrip && wbnbSnapshot.travel.trips[group.key] && wbnbSnapshot.travel.trips[group.key].places.length > 0);
  }

  function buildFile(selected) {
    return W.buildShare(wbnbSnapshot, {
      tripIds: selected.filter(group => group.isTrip).map(group => group.key),
      listingIds: selected.reduce((all, group) => all.concat(group.ids), []),
      notes: notesBox.checked,
      hidden: hiddenBox.checked
    });
  }

  function composeMessage(selected, fileName) {
    const count = selected.reduce((sum, group) => sum + group.ids.length, 0);
    const tripNames = selected.filter(group => group.isTrip).map(group => group.name);
    const listed = tripNames.length > 3 ? `${tripNames.slice(0, 3).join(", ")} and ${tripNames.length - 3} more` : tripNames.join(", ");
    const singleTrip = selected.length === 1 && tripNames.length === 1;
    const plan = singleTrip ? `a trip (${listed})` : tripNames.length > 0 ? `a few trips (${listed})` : "a trip";
    const hiddenTotal = hiddenBox.checked ? snapshot.blocked.length : 0;
    const extras = ["prices", "ratings", "amenities", "map locations"];
    if (hasTravel(selected)) extras.push("travel times");
    if (notesBox.checked) extras.push("my notes");
    const lines = [
      "Hi,",
      "",
      `I am planning ${plan} and I would love to hear what you think. The attached file ${fileName} contains the ${count === 1 ? "property" : `${count} properties`} I have shortlisted on Airbnb, with ${extras.slice(0, -1).join(", ")} and ${extras[extras.length - 1]}.`,
      hiddenTotal > 0 ? `It also lists the ${countLabel(hiddenTotal, "property")} I have already ruled out, so they will be hidden in your Airbnb search results as well.` : null,
      "",
      "How to open it:",
      `1. Add the free WhereB&B extension to Chrome: ${STORE_URL}`,
      '2. Click the WhereB&B icon in the Chrome toolbar and choose "Open comparison table".',
      `3. Click Share, then "Import a shared trip", and select ${fileName}.`,
      "",
      "You will see the same properties side by side and on a map, and you can add your own notes.",
      "",
      "Let me know which ones you like best!"
    ];
    return {
      subject: singleTrip ? `My Airbnb shortlist for ${tripNames[0]}` : "My Airbnb shortlist",
      body: lines.filter(line => line !== null).join("\n")
    };
  }

  function openMailDraft(url) {
    const link = document.createElement("a");
    link.href = url;
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function shareByEmail(text, fileName, message) {
    W.download(fileName, text);
    openMailDraft(mailtoUrl(message.subject, message.body));
    showToast(`${fileName} was saved to your Downloads folder. Attach it to the email that just opened.`);
  }

  function prepare() {
    const selected = selectedGroups();
    if (selected.length === 0 || !wbnbSnapshot) return null;
    const fileName = fileNameFor(selected);
    return { fileName, text: buildFile(selected), message: composeMessage(selected, fileName) };
  }

  function download() {
    const prepared = prepare();
    if (!prepared) return;
    W.download(prepared.fileName, prepared.text);
    setStatus(`${prepared.fileName} was saved to your Downloads folder.`);
  }

  function share() {
    const prepared = prepare();
    if (!prepared) return;
    const { fileName, text, message } = prepared;
    close();
    const file = makeFile(text, fileName);
    const candidates = file ? [{ files: [file], title: message.subject, text: message.body }, { files: [file], title: message.subject }, { files: [file] }] : [];
    const payload = candidates.find(shareable);
    if (!payload) {
      shareByEmail(text, fileName, message);
      return;
    }
    let request;
    try {
      request = navigator.share(payload);
    } catch (error) {
      request = Promise.reject(error);
    }
    request
      .then(() => showToast("Your trip was handed over to the app you chose."))
      .catch(error => {
        if (error && error.name === "AbortError") return;
        shareByEmail(text, fileName, message);
      });
  }

  async function importFile(file) {
    const parsed = await W.readFile(file);
    const counts = W.summarize(parsed);
    if (counts.shortlist + counts.hidden === 0) throw new Error("No properties were found in this file.");
    const result = await W.apply(parsed, {
      mode: "merge",
      source: "share",
      categories: { shortlist: true, trips: true, hidden: counts.hidden > 0, seen: false, settings: false }
    });
    return {
      added: result.shortlistAdded,
      existing: result.shortlistExisting + result.shortlistUpdated,
      hidden: result.hiddenAdded,
      places: result.places,
      trips: result.tripIds
    };
  }

  function describeImport(summary) {
    const parts = [`Imported ${countLabel(summary.added, "property")}${summary.trips.size > 0 ? ` into ${countLabel(summary.trips.size, "trip")}` : ""}.`];
    if (summary.existing > 0) parts.push(`${countLabel(summary.existing, "property")} ${summary.existing === 1 ? "was" : "were"} already on your shortlist.`);
    if (summary.hidden > 0) parts.push(`${countLabel(summary.hidden, "property")} ${summary.hidden === 1 ? "was" : "were"} added to your hidden list.`);
    if (summary.places > 0) parts.push(`${countLabel(summary.places, "place")} with travel times ${summary.places === 1 ? "was" : "were"} added.`);
    return parts.join(" ");
  }

  const shareBtn = $("shareTripBtn");
  if (shareBtn) shareBtn.addEventListener("click", open);
  $("closeShareModal").addEventListener("click", close);
  modal.addEventListener("click", e => {
    if (e.target === modal) close();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && modal.classList.contains("show")) close();
  });

  [tripList, notesBox, hiddenBox].forEach(el =>
    el.addEventListener("change", () => {
      setStatus("");
      refresh();
    })
  );
  downloadBtn.addEventListener("click", download);
  sendBtn.addEventListener("click", share);

  importBtn.addEventListener("click", () => importInput.click());
  importInput.addEventListener("change", async () => {
    const file = importInput.files[0];
    importInput.value = "";
    if (!file) return;
    try {
      const summary = await importFile(file);
      await load();
      setStatus(describeImport(summary));
    } catch (error) {
      setStatus(error.message || "The file could not be imported.", true);
    }
  });
})();
