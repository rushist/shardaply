'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { INVOICE_PAPER, type InvoicePaperSize } from '@/lib/invoicePaper';

const PAPER_OPTIONS = ['A4', 'A5', 'A6'] as const;
const LAYOUT_WIDTH_MM = INVOICE_PAPER.A5.width - 2 * INVOICE_PAPER.A5.margin;
const CSS_PIXELS_PER_MM = 96 / 25.4;

export function InvoicePaperSelector({ size, onChange }: {
  size: InvoicePaperSize;
  onChange: (size: InvoicePaperSize) => void;
}) {
  const { width, height } = INVOICE_PAPER[size];

  return (
    <div role="group" aria-label="Bill paper size" className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 p-0.5">
        {PAPER_OPTIONS.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onChange(option)}
            aria-pressed={size === option}
            title={`${INVOICE_PAPER[option].width} × ${INVOICE_PAPER[option].height} mm`}
            className={`min-h-9 rounded px-2.5 text-xs font-bold transition-colors ${size === option
              ? 'bg-[#f76600] text-white'
              : 'text-zinc-300 hover:bg-zinc-700 hover:text-white'}`}
          >
            {option}
          </button>
        ))}
      </div>
      <span className="text-[11px] text-zinc-300">{width} × {height} mm</span>
    </div>
  );
}

export function InvoicePaper({ size, children }: { size: InvoicePaperSize; children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState<number | null>(null);
  const { width, height, margin } = INVOICE_PAPER[size];
  const paperFit = Math.min(1, (availableWidth ?? width * CSS_PIXELS_PER_MM) / (width * CSS_PIXELS_PER_MM));
  const printScale = (width - 2 * margin) / LAYOUT_WIDTH_MM;
  const layoutHeight = (height - 2 * margin) / printScale;

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setAvailableWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="bg-zinc-200 p-2 print:bg-white print:p-0 sm:p-4">
      <style>{`
        @media print {
          @page { size: ${width}mm ${height}mm; margin: ${margin}mm; }
          .invoice-paper {
            width: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
          }
          .invoice-paper-content { zoom: var(--invoice-print-scale) !important; }
          .invoice-paper-content > .print-invoice-container {
            /* Leave room for the print engine to round page dimensions to pixels. */
            min-height: calc(var(--invoice-layout-height) - 1px);
          }
          .invoice-paper .invoice-items { overflow: visible; }
          .invoice-paper .invoice-items tr, .invoice-paper-footer { break-inside: avoid; }
          .invoice-paper .invoice-items tfoot { display: table-row-group; }
        }
        @media screen {
          .invoice-paper-content > .print-invoice-container {
            min-height: var(--invoice-layout-height);
          }
        }
        .invoice-paper-content > .print-invoice-container {
          display: flex;
          flex-direction: column;
        }
        .invoice-paper-footer { margin-top: auto; }
      `}</style>
      <div ref={stage}>
        <div
          className="invoice-paper mx-auto box-border bg-white shadow-md"
          style={{ width: `${width * paperFit}mm`, padding: `${margin * paperFit}mm` }}
        >
          <div
            className="invoice-paper-content"
            style={{
              '--invoice-print-scale': printScale,
              '--invoice-layout-height': `${layoutHeight}mm`,
              // Keep the invoice at the same layout width and scale it as a sheet on phones.
              zoom: printScale * paperFit,
              width: `${LAYOUT_WIDTH_MM}mm`,
            } as CSSProperties}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
