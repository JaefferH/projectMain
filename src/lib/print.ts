/** Prints a one-page document (receipt, payslip). Text is inserted as text, never as HTML. */
export function printSlip(title: string, rows: [string, string][]) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.append(frame);
  const doc = frame.contentDocument!;
  const add = (parent: Element, tag: string, text = '', css = '') => {
    const el = doc.createElement(tag);
    el.textContent = text;
    el.setAttribute('style', css);
    parent.append(el);
    return el;
  };
  doc.title = title;
  doc.body.setAttribute('style', 'font-family:system-ui,sans-serif;color:#111;padding:32px;max-width:640px;margin:auto');
  add(doc.body, 'h1', 'Al Imam Hassan Mosque & Madrasah', 'font-size:20px;margin:0');
  add(doc.body, 'h2', title, 'font-size:15px;font-weight:600;color:#047857;margin:4px 0 20px');
  const table = add(doc.body, 'table', '', 'width:100%;border-collapse:collapse;font-size:14px');
  for (const [label, value] of rows) {
    const row = add(table, 'tr');
    add(row, 'td', label, 'padding:9px 0;border-bottom:1px solid #ddd;color:#555');
    add(row, 'td', value, 'padding:9px 0;border-bottom:1px solid #ddd;text-align:right;font-weight:600');
  }
  add(doc.body, 'p', 'Signature: ______________________', 'margin-top:48px;font-size:13px');
  frame.contentWindow!.onafterprint = () => frame.remove();
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
}
