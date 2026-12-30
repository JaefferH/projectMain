/** Downloads an Excel file with one sheet per entry. The library is loaded only when someone exports. */
export async function exportWorkbook(name: string, sheets: Record<string, Record<string, unknown>[]>) {
  const XLSX = await import('xlsx');
  const book = XLSX.utils.book_new();
  for (const [title, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'No records': '' }]), title.slice(0, 31));
  }
  XLSX.writeFile(book, `${name}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
