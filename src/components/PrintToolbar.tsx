import React, { useState } from 'react';
import { FileDown, Printer } from 'lucide-react';
import {
  saveContainerAsPdf,
  triggerPrintWithPdfFallback,
  type PdfPageFormat,
} from '../utils/printPdf';

interface PrintToolbarProps {
  targetRef: React.RefObject<HTMLElement | null>;
  filename: string;
  format?: PdfPageFormat;
  printLabel?: string;
  pdfLabel?: string;
  disabled?: boolean;
  onClose?: () => void;
  closeLabel?: string;
  compact?: boolean;
}

export const PrintToolbar: React.FC<PrintToolbarProps> = ({
  targetRef,
  filename,
  format = 'a4',
  printLabel = 'Print',
  pdfLabel = 'Save PDF',
  disabled = false,
  onClose,
  closeLabel = 'Close',
  compact = false,
}) => {
  const [busy, setBusy] = useState<'pdf' | 'print' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handleSavePdf = async () => {
    const el = targetRef.current;
    if (!el) return;
    setBusy('pdf');
    setNotice(null);
    setErr(null);
    try {
      const saved = await saveContainerAsPdf(el, { filename, format });
      setNotice(`Saved ${saved} to your Downloads folder.`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to generate PDF.');
    } finally {
      setBusy(null);
    }
  };

  const handlePrint = async () => {
    const el = targetRef.current;
    setBusy('print');
    setNotice(null);
    setErr(null);
    try {
      const res = await triggerPrintWithPdfFallback(el, { filename, format });
      if (res.mode === 'pdf-fallback' && res.savedFilename) {
        setNotice(
          `Direct print dialog is blocked in this preview window — downloaded ${res.savedFilename} instead so you can open and print it.`
        );
      }
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to print document.');
    } finally {
      setBusy(null);
    }
  };

  const padClass = compact ? 'px-3 py-1.5' : 'px-3.5 py-2';

  return (
    <div className="no-print flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled || busy !== null}
          onClick={handleSavePdf}
          className={`flex items-center gap-1.5 ${padClass} rounded-lg border border-blue-700 bg-white text-blue-700 text-xs font-semibold hover:bg-blue-50 disabled:opacity-60 whitespace-nowrap`}
        >
          <FileDown className="w-3.5 h-3.5" />
          <span>{busy === 'pdf' ? 'Generating PDF...' : pdfLabel}</span>
        </button>
        <button
          type="button"
          disabled={disabled || busy !== null}
          onClick={handlePrint}
          className={`flex items-center gap-1.5 ${padClass} rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap`}
        >
          <Printer className="w-3.5 h-3.5" />
          <span>{busy === 'print' ? 'Preparing...' : printLabel}</span>
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className={`${padClass} rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 whitespace-nowrap`}
          >
            {closeLabel}
          </button>
        )}
      </div>
      {notice && (
        <div className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1 max-w-md text-right">
          {notice}
        </div>
      )}
      {err && (
        <div className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded px-2.5 py-1 max-w-md text-right">
          {err}
        </div>
      )}
    </div>
  );
};
