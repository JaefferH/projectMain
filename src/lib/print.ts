type Add = (parent: Element, tag: string, text?: string, css?: string) => HTMLElement;

/** Opens the print window, where a page can also be saved as PDF. Text is inserted as text, never as HTML. */
function printPage(title: string, width: string, fill: (add: Add, body: HTMLElement) => void) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.append(frame);
  const doc = frame.contentDocument!;
  const add: Add = (parent, tag, text = '', css = '') => {
    const el = doc.createElement(tag);
    el.textContent = text;
    el.setAttribute('style', css);
    parent.append(el);
    return el;
  };
  doc.title = title;
  doc.body.setAttribute('style', `font-family:system-ui,sans-serif;color:#111;padding:32px;max-width:${width};margin:auto`);
  add(doc.body, 'h1', 'Al Imam Hassan Mosque & Madrasah', 'font-size:20px;margin:0');
  add(doc.body, 'h2', title, 'font-size:15px;font-weight:600;color:#047857;margin:4px 0 20px');
  fill(add, doc.body);
  frame.contentWindow!.onafterprint = () => frame.remove();
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
}

/** Prints a one-page document (receipt, payslip). */
export const printSlip = (title: string, rows: [string, string][]) =>
  printPage(title, '640px', (add, body) => {
    const table = add(body, 'table', '', 'width:100%;border-collapse:collapse;font-size:14px');
    for (const [label, value] of rows) {
      const row = add(table, 'tr');
      add(row, 'td', label, 'padding:9px 0;border-bottom:1px solid #ddd;color:#555');
      add(row, 'td', value, 'padding:9px 0;border-bottom:1px solid #ddd;text-align:right;font-weight:600');
    }
    add(body, 'p', 'Signature: ______________________', 'margin-top:48px;font-size:13px');
  });

export type PrintSection = { title: string; lines?: string[]; tables?: { head: string[]; rows: string[][] }[] };

/** Prints a longer document made of headed sections, over as many pages as it needs. */
export const printFile = (title: string, sections: PrintSection[]) =>
  printPage(title, '800px', (add, body) => {
    for (const { title: heading, lines = [], tables = [] } of sections) {
      add(body, 'h3', heading, 'font-size:14px;margin:22px 0 6px;break-after:avoid');
      for (const line of lines) add(body, 'p', line, 'font-size:12px;margin:4px 0');
      for (const { head, rows } of tables) {
        const table = add(body, 'table', '', 'width:100%;border-collapse:collapse;font-size:11px;margin:8px 0');
        const top = head.length ? add(add(table, 'thead'), 'tr') : table;
        for (const h of head) add(top, 'th', h, 'padding:5px;border:1px solid #ccc;background:#eef5f1;text-align:start');
        const rest = add(table, 'tbody');
        for (const cells of rows) {
          const row = add(rest, 'tr', '', 'break-inside:avoid');
          for (const cell of cells) add(row, 'td', cell, 'padding:5px;border:1px solid #ccc');
        }
      }
    }
  });
