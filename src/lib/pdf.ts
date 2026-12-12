import { jsPDF } from 'jspdf';

function cleanMarkdownForPdf(input: string): string {
  return String(input || '')
    .replace(/\$\$([\s\S]*?)\$\$/g, '$1')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\s*\{([^{}]+)\}/g, 'sqrt($1)')
    .replace(/\\times/g, 'x')
    .replace(/\\div/g, '/')
    .replace(/\\pi/g, 'pi')
    .replace(/\\degree|\\circ/g, ' deg')
    .replace(/\\rightarrow|\\to/g, '->')
    .replace(/\\leftrightarrow/g, '<->')
    .replace(/\\([a-zA-Z]+)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/^\s*[-*_]{3,}\s*$/gm, '')
    .trim();
}

function safeFilename(name: string, ext: string): string {
  const base =
    String(name || 'home-study-notes')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64) || 'home-study-notes';
  return `${base}.${ext}`;
}

export function downloadStudyPdf(opts: {
  title: string;
  subtitle?: string;
  body: string;
  filename?: string;
}): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  // Header band
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(95, 110, 106);
  doc.text('HOME STUDY · UGANDA O-LEVEL', margin, y);
  y += 20;

  doc.setFont('times', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(26, 56, 50);
  const titleLines = doc.splitTextToSize(opts.title || 'Study Notes', maxWidth);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 24 + 4;

  if (opts.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(95, 110, 106);
    const subLines = doc.splitTextToSize(opts.subtitle, maxWidth);
    doc.text(subLines, margin, y);
    y += subLines.length * 14 + 8;
  }

  doc.setDrawColor(229, 222, 209);
  doc.line(margin, y, pageWidth - margin, y);
  y += 20;

  const cleanText = cleanMarkdownForPdf(opts.body);
  const paragraphs = cleanText.split(/\n{2,}/);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(22, 38, 35);

  for (const para of paragraphs) {
    const lines = doc.splitTextToSize(para.trim(), maxWidth);
    for (const line of lines) {
      if (y > pageHeight - margin - 24) {
        doc.addPage();
        y = margin;
      }
      doc.text(line, margin, y);
      y += 16;
    }
    y += 8;
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(125, 136, 132);
    doc.text(
      `Home Study · Page ${p} of ${totalPages}`,
      margin,
      pageHeight - 24,
    );
  }

  doc.save(safeFilename(opts.filename || opts.title, 'pdf'));
}

export function downloadStudyText(opts: { filename: string; content: string }): void {
  const blob = new Blob([opts.content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFilename(opts.filename, 'txt');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
