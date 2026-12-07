(() => {
  const DETAILS = "airbxbShortlistDetails";
  const IDS = "airbxbShortlisted";
  const snapshots = new WeakMap();
  const cleanKey = key => !["__proto__", "constructor", "prototype"].includes(key);
  const plain = value => value && typeof value === "object" && !Array.isArray(value);
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let knownIds = [];

  function track(value) {
    if (value && typeof value === "object") snapshots.set(value, structuredClone(value));
    return value;
  }

  async function get(keys) {
    const result = await chrome.storage.local.get(keys);
    if (result[DETAILS]) track(result[DETAILS]);
    if (result[IDS]) knownIds = [...result[IDS]];
    return result;
  }

  function changes(before, after, path = [], out = []) {
    if (equal(before, after)) return out;
    if (plain(before) && plain(after)) {
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (cleanKey(key)) changes(before[key], after[key], [...path, key], out);
      }
    } else {
      out.push({ path, value: after, remove: after === undefined, before });
    }
    return out;
  }

  async function write(values) {
    if (!(DETAILS in values) && !(IDS in values)) return chrome.storage.local.set(values);
    const other = { ...values };
    const next = values[DETAILS];
    const baseline = next && snapshots.get(next);
    const edits = next ? changes(baseline || {}, next) : [];
    const order = values[IDS];
    const removeIds = order ? knownIds.filter(id => !order.includes(id)) : [];
    const addIds = order ? order.filter(id => !knownIds.includes(id)) : [];
    delete other[DETAILS];
    delete other[IDS];
    const response = await chrome.runtime.sendMessage({ action: "commitListingChanges", edits, order, removeIds, addIds, other });
    if (!response?.success) throw new Error(response?.error || "The shortlist could not be saved");
    if (next) track(next);
    if (response.ids) knownIds = response.ids;
  }

  function apply(all, edits, allowed, deleted) {
    for (const edit of edits || []) {
      const path = edit.path;
      if (!Array.isArray(path) || !path.length || path.length > 12 || !path.every(cleanKey)) continue;
      const id = path[0];
      if (!/^listing_\d+$/.test(id) || (!allowed.has(id) && !deleted.has(id))) continue;
      if (path.length === 1 && edit.remove && !deleted.has(id)) continue;
      let node = all;
      for (const key of path.slice(0, -1)) {
        if (!plain(node[key])) node[key] = {};
        node = node[key];
      }
      const key = path.at(-1);
      if (edit.remove) {
        if (equal(node[key], edit.before) || deleted.has(id)) delete node[key];
      } else if (path.length === 1 && plain(node[key]) && plain(edit.value)) {
        for (const [field, value] of Object.entries(edit.value)) {
          if (cleanKey(field) && (node[key][field] == null || edit.before !== undefined)) node[key][field] = value;
        }
      } else if (key === "entries" && path.includes("priceTracker") && Array.isArray(node[key]) && !equal(node[key], edit.before) && Array.isArray(edit.value)) {
        const entries = [...node[key], ...edit.value];
        node[key] = [...new Map(entries.map(entry => [`${entry.timestamp}|${entry.price}`, entry])).values()].sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
      } else if (equal(node[key], edit.before) || edit.value != null || node[key] == null) {
        node[key] = edit.value;
      }
    }
    return all;
  }

  globalThis.WhereRecords = { get, write, track, apply, changes };
})();