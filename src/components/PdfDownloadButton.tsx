'use client';

import { useState, type ReactNode } from 'react';
import { downloadPdfBlob, fetchPdf } from '@/lib/pdfDownload';

export function PdfDownloadButton({ src, filename, onError, className, title, children }: {
  src: string;
  filename: string;
  onError: (message: string) => void;
  className: string;
  title: string;
  children: ReactNode;
}) {
  const [downloading, setDownloading] = useState(false);

  async function download() {
    setDownloading(true);
    try {
      downloadPdfBlob(await fetchPdf(src), filename);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Please try again.';
      onError(`Could not download PDF. ${message}`);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <button type="button" onClick={download} disabled={downloading} aria-busy={downloading}
      className={className} title={title} aria-label={title}>
      {children}
    </button>
  );
}
