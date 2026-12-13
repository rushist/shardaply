export async function fetchPdf(url: string): Promise<Blob> {
  // Use the workspace's window.fetch wrapper so prepared devices can generate the PDF locally.
  const response = await fetch(url);
  if (!response.ok) {
    const details = await response.json().catch(() => null);
    const message = typeof details?.error === 'string' ? details.error : 'The PDF could not be retrieved.';
    throw new Error(message);
  }

  const pdf = await response.blob();
  if (pdf.type.split(';')[0] !== 'application/pdf' || !pdf.size) {
    throw new Error('The device did not return a PDF.');
  }
  return pdf;
}

export function downloadPdfBlob(pdf: Blob, filename: string) {
  const url = URL.createObjectURL(pdf);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
