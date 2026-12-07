(() => {
  if (window.WhereCsv) return;

  const COLUMNS = ["listingId", "status", "url", "price", "rating", "notes", "trip", "details_json", "seen_seconds"];

  const escapeCell = value => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };

  const stringify = rows => [COLUMNS, ...rows].map(row => COLUMNS.map((_, index) => escapeCell(row[index])).join(",")).join("\n") + "\n";

  function parse(source) {
    const text = String(source || "").replace(/^\ufeff/, "");
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    const endRow = () => {
      row.push(cell);
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
      cell = "";
    };

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === '"') {
        if (quoted && text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = !quoted;
        }
      } else if (char === "," && !quoted) {
        row.push(cell);
        cell = "";
      } else if ((char === "\r" || char === "\n") && !quoted) {
        if (char === "\r" && text[i + 1] === "\n") i++;
        endRow();
      } else {
        cell += char;
      }
    }
    if (cell || row.length > 0) endRow();
    return rows;
  }

  function download(filename, text) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    link.download = filename;
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  window.WhereCsv = { COLUMNS, stringify, parse, download };
})();
