import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';

export type PdfPageFormat = 'a4' | 'a4-landscape' | 'receipt' | 'card';

function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 90);
  const base = cleaned || 'Dream_Academy_Document';
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

async function waitForImages(root: HTMLElement): Promise<void> {
  const imgs = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      if (img.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 2500);
        img.addEventListener(
          'load',
          () => {
            window.clearTimeout(timer);
            resolve();
          },
          { once: true }
        );
        img.addEventListener(
          'error',
          () => {
            window.clearTimeout(timer);
            resolve();
          },
          { once: true }
        );
      });
    })
  );
}

async function captureElementCanvas(el: HTMLElement, targetWidthPx: number): Promise<HTMLCanvasElement> {
  await waitForImages(el);
  return html2canvas(el, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
    windowWidth: Math.max(targetWidthPx + 80, 960),
    onclone: (clonedDoc, clonedEl) => {
      const style = clonedDoc.createElement('style');
      style.textContent = `
        .no-print { display: none !important; }
        .print-only { display: block !important; }
        .pdf-show-inline { display: inline !important; }
        .overflow-x-auto { overflow: visible !important; }
      `;
      clonedDoc.head.appendChild(style);

      // Ensure Tailwind's hidden + print:inline spans show cleanly during PDF export
      clonedEl.querySelectorAll<HTMLElement>('[class*="print:inline"]').forEach((node) => {
        node.style.display = 'inline';
      });

      clonedEl.style.width = `${targetWidthPx}px`;
      clonedEl.style.maxWidth = `${targetWidthPx}px`;
      clonedEl.style.margin = '0';
      clonedEl.style.boxShadow = 'none';
    },
  });
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = sanitizeFilename(filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function saveContainerAsPdf(
  container: HTMLElement,
  options: { filename: string; format?: PdfPageFormat }
): Promise<string> {
  const format = options.format ?? 'a4';
  const safeName = sanitizeFilename(options.filename);

  const sheetNodes = Array.from(container.querySelectorAll<HTMLElement>('.print-sheet'));
  const targets = sheetNodes.length > 0 ? sheetNodes : [container];

  if (format === 'receipt') {
    const canvas = await captureElementCanvas(targets[0], 340);
    const receiptWidthMm = 80;
    const printableWidthMm = 72;
    const imgHeightMm = (canvas.height / canvas.width) * printableWidthMm;
    const pageHeightMm = Math.max(115, imgHeightMm + 12);

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [receiptWidthMm, pageHeightMm],
    });
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 4, 6, printableWidthMm, imgHeightMm, undefined, 'FAST');
    downloadBlob(pdf.output('blob'), safeName);
    return safeName;
  }

  if (format === 'card') {
    const canvas = await captureElementCanvas(targets[0], 384);
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const cardWidthMm = 95;
    const cardHeightMm = (canvas.height / canvas.width) * cardWidthMm;
    const xOffset = (210 - cardWidthMm) / 2;
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', xOffset, 20, cardWidthMm, cardHeightMm, undefined, 'FAST');
    downloadBlob(pdf.output('blob'), safeName);
    return safeName;
  }

  // Standard A4 (portrait or landscape) multi-sheet / multi-page layout
  const isLandscape = format === 'a4-landscape';
  const pdf = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const pageW = isLandscape ? 297 : 210;
  const pageH = isLandscape ? 210 : 297;
  const marginMm = isLandscape ? 8 : 10;
  const contentW = pageW - marginMm * 2;
  const contentH = pageH - marginMm * 2;
  const captureWidthPx = isLandscape ? 1220 : 794;
  let cursorY = marginMm;

  for (let i = 0; i < targets.length; i += 1) {
    const canvas = await captureElementCanvas(targets[i], captureWidthPx);
    const renderW = contentW;
    const renderH = (canvas.height / canvas.width) * renderW;

    if (renderH <= contentH) {
      const prevRequestedBreak = i > 0 && targets[i - 1].classList.contains('page-break');
      if (i > 0 && (prevRequestedBreak || cursorY + renderH > marginMm + contentH)) {
        pdf.addPage();
        cursorY = marginMm;
      }
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', marginMm, cursorY, renderW, renderH, undefined, 'FAST');
      cursorY += renderH + 6;
    } else {
      // Slice tall document cleanly across multiple A4 pages
      if (i > 0 && cursorY > marginMm) {
        pdf.addPage();
        cursorY = marginMm;
      }
      const pxPerMm = canvas.width / contentW;
      const sliceHeightPx = Math.max(1, Math.floor(contentH * pxPerMm));
      let offsetY = 0;

      while (offsetY < canvas.height) {
        if (offsetY > 0) {
          pdf.addPage();
        }
        const thisSlicePx = Math.min(sliceHeightPx, canvas.height - offsetY);
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = thisSlicePx;
        const ctx = sliceCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(canvas, 0, offsetY, canvas.width, thisSlicePx, 0, 0, canvas.width, thisSlicePx);
        }
        const thisSliceMm = thisSlicePx / pxPerMm;
        pdf.addImage(
          sliceCanvas.toDataURL('image/png'),
          'PNG',
          marginMm,
          marginMm,
          contentW,
          thisSliceMm,
          undefined,
          'FAST'
        );
        offsetY += thisSlicePx;
      }
      cursorY = marginMm + contentH + 1;
    }
  }

  downloadBlob(pdf.output('blob'), safeName);
  return safeName;
}

export async function triggerPrintWithPdfFallback(
  container: HTMLElement | null,
  options: { filename: string; format?: PdfPageFormat }
): Promise<{ mode: 'printed' | 'pdf-fallback'; savedFilename?: string }> {
  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }

  try {
    const start = performance.now();
    window.print();
    const elapsed = performance.now() - start;

    // When sandboxed iframe blocks window.print(), the call returns instantaneously (< 40ms)
    if (inIframe && elapsed < 40 && container) {
      const savedFilename = await saveContainerAsPdf(container, options);
      return { mode: 'pdf-fallback', savedFilename };
    }
    return { mode: 'printed' };
  } catch {
    if (container) {
      const savedFilename = await saveContainerAsPdf(container, options);
      return { mode: 'pdf-fallback', savedFilename };
    }
    throw new Error('Printing is blocked in this preview window.');
  }
}
