/** Downloads an Excel file with one sheet per entry. The library is loaded only when someone exports. */
export async function exportWorkbook(name: string, sheets: Record<string, Record<string, unknown>[]>) {
  const XLSX = await import('xlsx');
  const book = XLSX.utils.book_new();
  for (const [title, rows] of Object.entries(sheets)) {
    const sheet = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'No records': '' }]);
    // Wide enough to read names without dragging the columns.
    sheet['!cols'] = Object.keys(rows[0] ?? {}).map((key) => ({ wch: Math.min(40, rows.reduce((w, r) => Math.max(w, String(r[key] ?? '').length), key.length) + 2) }));
    XLSX.utils.book_append_sheet(book, sheet, title.slice(0, 31));
  }
  XLSX.writeFile(book, `${name}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/** Keeps letters of every alphabet; replaces only what file names can't hold. */
export const fileName = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' ').replace(/[^\p{L}\p{M}\p{N}]+/gu, '_');
