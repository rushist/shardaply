'use client';

import { Download, Printer, Truck, X } from 'lucide-react';
import { CHALLAN_DELIVERY_TERMS, challanPrintItems, type ChallanPrintData } from '@/lib/deliveryChallan';
import { generateDeliveryChallanPdf } from '@/lib/deliveryChallanPdf';

export default function DeliveryChallanPreview({ data, onClose }: { data: ChallanPrintData; onClose: () => void }) {
  const items = challanPrintItems(data);
  const meta = [
    ['Challan No.', data.challanNumber],
    ['Challan Date', data.challanDate],
    ['Dispatch Time', data.timestamp],
    ...(data.invoiceReference ? [['Invoice Ref.', data.invoiceReference]] : []),
    ...(data.status ? [['Dispatch Status', data.status]] : []),
    ...(data.transport ? [['Mode of Transport', data.transport]] : []),
    ['Document Type', 'Client / Consignee Copy'],
  ];

  const downloadPdf = () => {
    const bytes = generateDeliveryChallanPdf(data);
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }));
    const link = document.createElement('a');
    const reference = data.challanNumber.trim().replace(/[^\p{L}\p{N}._-]+/gu, '-');
    link.href = url;
    link.download = reference ? `Delivery-Challan-${reference}.pdf` : 'Delivery-Challan.pdf';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };

  return (
    <div className="delivery-challan-preview fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-2 sm:p-4 print:static print:block print:overflow-visible print:bg-white print:p-0">
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 5mm; }
          .delivery-challan-print-scope { margin: 0 !important; padding: 0 !important; }
          .delivery-challan-print-scope > :not(.delivery-challan-preview) { display: none !important; }
          .delivery-challan-preview .challan-table-wrapper { overflow: visible; }
          .delivery-challan-preview tr, .delivery-challan-preview .challan-acknowledgment { break-inside: avoid; }
          .delivery-challan-preview tfoot { display: table-row-group; }
        }
      `}</style>

      <div className="my-2 w-full min-w-0 max-w-4xl rounded border border-zinc-400 bg-white shadow-2xl print:m-0 print:max-w-none print:border-0 print:shadow-none">
        <div className="sticky top-[env(safe-area-inset-top)] z-10 flex flex-wrap items-center justify-between gap-2 rounded-t bg-[#004d40] px-3 py-2 text-white print:hidden sm:px-5">
          <div className="flex min-w-0 items-center gap-2 text-xs font-bold">
            <Truck size={16} className="shrink-0" aria-hidden="true" />
            <span>Delivery Challan {data.challanNumber}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => window.print()} className="inline-flex min-h-9 items-center gap-1.5 rounded bg-white px-3 text-xs font-bold text-black hover:bg-zinc-100">
              <Printer size={14} aria-hidden="true" />
              Print Challan
            </button>
            <button type="button" onClick={downloadPdf} className="inline-flex min-h-9 items-center gap-1.5 rounded border border-white/40 px-3 text-xs font-bold text-white hover:bg-white/10">
              <Download size={14} aria-hidden="true" />
              Download PDF
            </button>
            <button type="button" onClick={onClose} aria-label="Close challan preview" className="grid size-10 shrink-0 place-items-center rounded hover:bg-white/10">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="p-3 sm:p-6 print:p-0">
          <article className="print-challan-container border-[1.5px] border-black bg-white font-sans text-[11px] leading-tight text-black">
            <h1 className="border-b border-black bg-zinc-50 py-2 text-center text-[13px] font-extrabold tracking-widest">
              DELIVERY CHALLAN / GOODS DISPATCH MEMO
            </h1>
            <div className="grid grid-cols-2 border-b border-black">
              <div className="space-y-1 border-r border-black p-2.5">
                <h2 className="text-sm font-black uppercase">Shri Sharda Traders</h2>
                <p>Wholesale &amp; Retail: Commercial Plywood, Marine Ply, Veneers, Laminates, Flush Doors, Timber &amp; Adhesives</p>
                <p>Near Sharda Vijay Saw Mill, Opposite Agrawal Bhavan, Nandurbar 425412</p>
                <p>Maharashtra (Code: 27)</p>
                <p>Phone: 9372722722 / 9270702121</p>
              </div>
              <dl className="space-y-1.5 p-2.5">
                {meta.map(([label, value]) => (
                  <div key={label} className="flex flex-wrap justify-between gap-x-2">
                    <dt className="font-semibold">{label}</dt>
                    <dd className="break-words">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="grid grid-cols-2 border-b border-black">
              <div className="space-y-1 border-r border-black p-2.5">
                <h2 className="font-semibold">Consignee / Party</h2>
                <p className="font-bold uppercase">{data.partyName}</p>
                {data.billingAddress && <p className="whitespace-pre-line break-words">{data.billingAddress}</p>}
                {data.gstin && <p>GSTIN: {data.gstin}</p>}
                {data.contact && <p>Contact: {data.contact}</p>}
              </div>
              <div className="space-y-1 p-2.5">
                <h2 className="font-semibold">Delivery / Unloading Site</h2>
                <p className="whitespace-pre-line break-words">{data.shippingAddress || data.billingAddress || 'Same as consignee address'}</p>
              </div>
            </div>
            <div className="challan-table-wrapper overflow-x-auto">
              <table className="w-full table-fixed border-collapse text-[10.5px]">
                <thead className="border-b border-black bg-zinc-100">
                  <tr>
                    <th className="w-[6%] border-r border-black p-1.5">No.</th>
                    <th className="border-r border-black p-1.5 text-left">Item Description</th>
                    <th className="w-[13%] border-r border-black p-1.5">HSN/SAC</th>
                    <th className="w-[16%] border-r border-black p-1.5">Size</th>
                    <th className="w-[14%] border-r border-black p-1.5">Quantity</th>
                    <th className="w-[14%] p-1.5">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => (
                    <tr key={index} className="border-b border-black">
                      <td className="border-r border-black p-1.5 text-center">{index + 1}</td>
                      <td className="break-words border-r border-black p-1.5 font-bold uppercase">{item.description}</td>
                      <td className="break-words border-r border-black p-1.5 text-center">{item.hsn || '—'}</td>
                      <td className="border-r border-black p-1.5 text-center">{item.size || '—'}</td>
                      <td className="border-r border-black p-1.5 text-center font-bold">{item.quantity || '—'}</td>
                      <td className="p-1.5 text-center text-zinc-600">[&nbsp;&nbsp;&nbsp;&nbsp;]</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-b border-black bg-zinc-50">
                    <td colSpan={5} className="border-r border-black p-1.5 text-right font-semibold">
                      {items.length} item {items.length === 1 ? 'line' : 'lines'}
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="challan-acknowledgment space-y-2 p-2.5">
              <h2 className="font-bold">Terms of Delivery / Consignee Acknowledgment</h2>
              <ol className="list-inside list-decimal space-y-0.5">
                {CHALLAN_DELIVERY_TERMS.map((term) => <li key={term}>{term}</li>)}
              </ol>
              <div className="grid grid-cols-2 gap-4 pt-1">
                <p>Receiver Name: ________________________</p>
                <p>Vehicle / Transporter No: ________________________</p>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-8">
                <p className="border-t border-black pt-1">Receiver&apos;s Signature &amp; Stamp</p>
                <p className="border-t border-black pt-1 text-right">For Shri Sharda Traders / Authorised Signatory</p>
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
