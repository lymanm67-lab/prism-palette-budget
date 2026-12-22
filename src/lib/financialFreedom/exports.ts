// Financial Freedom exports: one table written as CSV, Excel or PDF. Files are built in the browser and saved to the user's device only.
export type ExportFormat = 'csv' | 'xlsx' | 'pdf';
type Cell = string | number | null | undefined;
const save = (blob: Blob, name: string) => { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url); };
const text = (v: Cell) => (v == null ? '' : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })) : String(v));

export async function exportTable(format: ExportFormat, name: string, title: string, lines: string[], header: string[], rows: Cell[][]) {
  if (format === 'csv') {
    const esc = (v: Cell) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    save(new Blob([[[title], ...lines.map((l) => [l]), [], header, ...rows].map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv' }), `${name}.csv`); return;
  }
  if (format === 'xlsx') {
    const { default: writeExcelFile } = await import('write-excel-file/browser');
    const data = [[title], ...lines.map((l) => [l]), [], header, ...rows.map((r) => r.map((c) => (c === undefined || c === '' ? null : c)))];
    await writeExcelFile(data as any).toFile(`${name}.xlsx`); return;
  }
  const { default: jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'landscape' }); const W = pdf.internal.pageSize.getWidth(); const H = pdf.internal.pageSize.getHeight(); const M = 30; const colW = (W - M * 2) / header.length;
  let y = M + 6; pdf.setFontSize(13); pdf.setFont('helvetica', 'bold'); pdf.text(title, M, y); y += 16; pdf.setFontSize(8); pdf.setFont('helvetica', 'normal');
  for (const l of lines) for (const part of pdf.splitTextToSize(l, W - M * 2) as string[]) { pdf.text(part, M, y); y += 11; }
  const head = () => { y += 8; pdf.setFont('helvetica', 'bold'); pdf.setFontSize(6.5); const wrapped = header.map((h) => pdf.splitTextToSize(h, colW - 4) as string[]); const tall = Math.max(...wrapped.map((w) => w.length));
    wrapped.forEach((w, i) => pdf.text(w, M + i * colW, y)); y += tall * 8 + 2; pdf.line(M, y - 6, W - M, y - 6); pdf.setFont('helvetica', 'normal'); };
  head();
  for (const r of rows) { if (y > H - M) { pdf.addPage('letter', 'landscape'); y = M; head(); }
    r.forEach((c, i) => { const s = text(c); pdf.text(s.length > 24 ? `${s.slice(0, 23)}…` : s, M + i * colW, y); }); y += 9; }
  pdf.save(`${name}.pdf`);
}
