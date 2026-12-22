function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const raw = String(value);
  // Protège contre l'injection de formules tableur (Excel / LibreOffice)
  const str = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsv(headers, rows) {
  const headerLine = headers.map((h) => escapeCsvCell(h.label)).join(';');
  const lines = rows.map((row) =>
    headers.map((h) => escapeCsvCell(row[h.key])).join(';')
  );
  // BOM UTF-8 pour ouverture directe dans Excel avec accents préservés
  return '\uFEFF' + [headerLine, ...lines].join('\r\n');
}
