'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search,
  Plus,
  FileSpreadsheet,
  Download,
  Calendar,
  Sparkles,
  Edit3,
  FileText,
  MoreVertical,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  X,
  Trash2,
  MessageCircle,
  CheckCircle,
  AlertCircle,
  Phone,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { getPrintedItemName } from '@/lib/hsn';
import { InvoicePaper, InvoicePaperSelector } from '@/components/InvoicePaper';
import { invoiceClock, type InvoicePaperSize } from '@/lib/invoicePaper';
import { getInvoiceCharges } from '@/lib/invoiceCharges';
import { partyNameKey } from '@/lib/partyName';
import { useSyncRefresh } from '@/lib/useSyncRefresh';
import { getSalesPriceUnitSuffix, getSalesQuantityDisplay, getSalesQuantityOptions, getSalesUnitPriceDisplay } from '@/lib/salesQuantity';

// Format timestamp in Indian Standard Time (IST)
const getIstTimestamp = (dateInput?: Date | string | null): string => {
  const d = dateInput ? new Date(dateInput) : new Date();
  const validDate = isNaN(d.getTime()) ? new Date() : d;
  try {
    const parts = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).formatToParts(validDate);

    const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '';
    const day = getPart('day');
    const month = getPart('month');
    const year = getPart('year');
    const hour = getPart('hour');
    const minute = getPart('minute');
    const second = getPart('second');
    const dayPeriod = (getPart('dayPeriod') || '').toUpperCase();

    return `${day}-${month}-${year} ${hour}:${minute}:${second} ${dayPeriod} IST`;
  } catch (e) {
    return new Date().toLocaleString('en-IN') + ' IST';
  }
};

// Convert numeric amount into Indian Currency Words
const numberToWords = (num: number): string => {
  if (!num || isNaN(num) || num <= 0) return 'Rupees Zero Only';
  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const convertLessThanOneThousand = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return a[n];
    const digit = n % 10;
    return b[Math.floor(n / 10)] + (digit ? ' ' + a[digit] : '');
  };

  const integerPart = Math.floor(Math.abs(num));
  const paisePart = Math.round((Math.abs(num) - integerPart) * 100);

  let str = '';
  const crore = Math.floor(integerPart / 10000000);
  let rem = integerPart % 10000000;
  const lakh = Math.floor(rem / 100000);
  rem = rem % 100000;
  const thousand = Math.floor(rem / 1000);
  rem = rem % 1000;
  const hundred = Math.floor(rem / 100);
  rem = rem % 100;

  if (crore > 0) {
    str += (crore < 100 ? convertLessThanOneThousand(crore) : numberToWords(crore).replace(' Rupees Only', '')) + ' Crore ';
  }
  if (lakh > 0) {
    str += convertLessThanOneThousand(lakh) + ' Lakh ';
  }
  if (thousand > 0) {
    str += convertLessThanOneThousand(thousand) + ' Thousand ';
  }
  if (hundred > 0) {
    str += a[hundred] + ' Hundred ';
  }
  if (rem > 0) {
    str += convertLessThanOneThousand(rem) + ' ';
  }

  str = str.trim() || 'Zero';
  str = 'Rupees ' + str;

  if (paisePart > 0) {
    str += ' and ' + convertLessThanOneThousand(paisePart) + ' Paise';
  }
  return str + ' Only';
};

interface SaleItem {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  partyName: string;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  invoiceAmount: number;
  paidAmount?: number;
  dueAmount: number;
  paymentStatus: string;
  paymentMode?: string | null;
  upiId?: string | null;
  transactionId?: string | null;
  invoiceTime?: string | null;
  itemsJson?: string | null;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export default function SalesPage() {
  const syncVersion = useSyncRefresh();
  const router = useRouter();
  const [sales, setSales] = useState<SaleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteConfirmIds, setDeleteConfirmIds] = useState<string[] | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  // Filters & Sorting (Default: ALWAYS sort in latest bill created)
  const [sortField, setSortField] = useState<keyof SaleItem | 'latestCreated'>('latestCreated');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [searchGlobal, setSearchGlobal] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('All');
  const [partyNameFilter, setPartyNameFilter] = useState('All');
  const [colPartyFilter, setColPartyFilter] = useState('');
  const [colInvoiceFilter, setColInvoiceFilter] = useState('');
  const [colDateFilter, setColDateFilter] = useState('');
  const [dateRange] = useState('01-04-2026 - 31-03-2027');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pageSize, setPageSize] = useState(150);
  const [currentPage, setCurrentPage] = useState(1);

  // Add Sale Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newParty, setNewParty] = useState('Counter Sales');
  const [newTaxable, setNewTaxable] = useState('');
  const [newRoundOff, setNewRoundOff] = useState('0.00');
  const [newGstRate, setNewGstRate] = useState('0');
  const [newPaymentStatus, setNewPaymentStatus] = useState('Unpaid');
  const [saving, setSaving] = useState(false);

  // Bill Preview Modal for any Sale row
  const [billPreviewSale, setBillPreviewSale] = useState<SaleItem | null>(null);
  const [printPaperSize, setPrintPaperSize] = useState<InvoicePaperSize>('A5');
  const [includeBankDetails, setIncludeBankDetails] = useState<boolean>(false);
  const [billLength, setBillLength] = useState(8);
  const [billWidth, setBillWidth] = useState(4);
  const [billQty, setBillQty] = useState(10);
  const [billRatePerSqft, setBillRatePerSqft] = useState(50);

  // WhatsApp Send Modal & Toast
  const [whatsAppModalSale, setWhatsAppModalSale] = useState<SaleItem | null>(null);
  const [whatsAppPhone, setWhatsAppPhone] = useState<string>('');
  const [savePhoneToContact, setSavePhoneToContact] = useState<boolean>(true);
  const [toastMessage, setToastMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const showToast = (text: string, type: 'error' | 'success' = 'error') => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 3500);
  };

  const generateWhatsAppMessage = (sale: SaleItem, includeBank: boolean) => {
    let itemsSummary = '';
    try {
      if (sale.itemsJson) {
        const parsed = JSON.parse(sale.itemsJson);
        if (Array.isArray(parsed.items) && parsed.items.length > 0) {
          itemsSummary = parsed.items
            .map((it: any) => {
              const name = it.itemName || 'Item';
              const qty = it.quantity || 1;
              const uom = it.uom || 'PCS';
              const amt = Number(it.total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });
              return `• ${name}: ${qty} ${uom} - ₹${amt}`;
            })
            .slice(0, 8)
            .join('\n');
          if (parsed.items.length > 8) {
            itemsSummary += `\n...and ${parsed.items.length - 8} more items`;
          }
        }
      }
    } catch {}

    const invoiceAmt = Number(sale.invoiceAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });
    const paidAmt = Number(sale.paidAmount || (sale.paymentStatus === 'Paid' ? sale.invoiceAmount : 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 });
    const dueAmt = Number(sale.dueAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });
    const statusStr = sale.paymentStatus === 'Paid' ? 'PAID ✅' : `DUE ₹${dueAmt} ⏳`;

    let msg = `*TAX INVOICE — SHRI SHARDA TRADERS*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `*Invoice No:* #${sale.invoiceNumber}\n`;
    msg += `*Date:* ${sale.invoiceDate}\n`;
    msg += `*Customer:* ${sale.partyName}\n`;
    msg += `*Total Amount:* ₹${invoiceAmt}\n`;
    msg += `*Payment Status:* ${statusStr}\n`;
    if (sale.paymentStatus !== 'Paid' && Number(sale.paidAmount || 0) > 0) {
      msg += `*Paid Amount:* ₹${paidAmt}\n`;
      msg += `*Balance Due:* ₹${dueAmt}\n`;
    }
    if (itemsSummary) {
      msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
      msg += `*Items:*\n${itemsSummary}\n`;
    }
    if (includeBank) {
      msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
      msg += `*Bank Details for Payment (RTGS/NEFT/UPI):*\n`;
      msg += `Bank: HDFC Bank Ltd. | Branch: Nandurbar\n`;
      msg += `A/C: 50200084930219 | IFSC: HDFC0000214\n`;
      msg += `UPI: 9372722722@upi\n`;
    }
    if (typeof window !== 'undefined') {
      msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
      msg += `*Download / View Official Bill PDF:*\n`;
      msg += `${window.location.origin}/api/sales/pdf?invoice=${sale.invoiceNumber}\n`;
    }
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `Thank you for your business! 🙏\n`;
    msg += `*Shri Sharda Traders, Nandurbar*\n`;
    msg += `Phone: 9372722722 / 9270702121`;

    return msg;
  };

  const handleOpenWhatsAppModal = async (sale: SaleItem) => {
    setWhatsAppModalSale(sale);
    let defaultPhone = '';
    let bankPref = false;
    try {
      if (sale.itemsJson) {
        const parsed = JSON.parse(sale.itemsJson);
        if (parsed.partyPhone) defaultPhone = String(parsed.partyPhone);
        if (parsed.phone) defaultPhone = String(parsed.phone);
        if (typeof parsed.includeBankDetails === 'boolean') {
          bankPref = parsed.includeBankDetails;
        }
      }
    } catch {}

    // If not found in invoice, check the party database ledger
    if (!defaultPhone && sale.partyName && sale.partyName !== 'Counter Sales') {
      try {
        const res = await fetch(`/api/ledgers?search=${encodeURIComponent(sale.partyName)}`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            const matched = data.find((l: any) => l.name.toLowerCase() === sale.partyName.toLowerCase());
            if (matched && matched.phone) {
              defaultPhone = matched.phone;
            }
          }
        }
      } catch {}
    }

    setIncludeBankDetails(bankPref);

    const digits = defaultPhone.replace(/\D/g, '');
    if (digits.length === 10) {
      setWhatsAppPhone(digits);
    } else if (digits.length === 12 && digits.startsWith('91')) {
      setWhatsAppPhone(digits.slice(2));
    } else {
      setWhatsAppPhone(digits);
    }
  };

  const handleSendWhatsApp = async () => {
    if (!whatsAppModalSale) return;
    const digits = whatsAppPhone.replace(/\D/g, '');
    let fullNumber = '';

    if (digits.length === 10) {
      fullNumber = '91' + digits;
    } else if (digits.length === 12 && digits.startsWith('91')) {
      fullNumber = digits;
    } else if (digits.length === 11 && digits.startsWith('0')) {
      fullNumber = '91' + digits.slice(1);
    }

    if (!fullNumber || fullNumber.length !== 12) {
      showToast('Please enter a valid 10-digit WhatsApp phone number', 'error');
      return;
    }

    // Auto-persist phone number permanently to contact in ledger database
    const pDigits = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    if (savePhoneToContact && whatsAppModalSale.partyName && whatsAppModalSale.partyName !== 'Counter Sales') {
      try {
        await fetch(`/api/ledgers/${encodeURIComponent(whatsAppModalSale.partyName)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: pDigits }),
        });
      } catch (err) {
        console.warn('Failed to auto-update party phone in database:', err);
      }
    }

    // Try Native Share API to send the PDF file directly
    const cleanCustomer = (whatsAppModalSale.partyName || 'Customer')
      .replace(/[/\\:*?"<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const cleanDate = (whatsAppModalSale.invoiceDate || '')
      .replace(/[/\\:*?"<>|]/g, '-')
      .trim();
    const invoicePdfFileName = `${whatsAppModalSale.invoiceNumber}-${cleanCustomer}-${cleanDate}.pdf`;

    try {
      const pdfRes = await fetch(
        `/api/sales/pdf?invoice=${whatsAppModalSale.invoiceNumber}&size=${printPaperSize}&bank=${includeBankDetails}`
      );
      if (pdfRes.ok) {
        const pdfBlob = await pdfRes.blob();
        const pdfFile = new File([pdfBlob], invoicePdfFileName, {
          type: 'application/pdf',
        });

        if (
          typeof navigator !== 'undefined' &&
          navigator.canShare &&
          navigator.canShare({ files: [pdfFile] })
        ) {
          const shareText = generateWhatsAppMessage(whatsAppModalSale, includeBankDetails);
          await navigator.share({
            files: [pdfFile],
            title: `Tax Invoice #${whatsAppModalSale.invoiceNumber}`,
            text: shareText,
          });
          showToast(`Invoice PDF shared via WhatsApp!`, 'success');
          setWhatsAppModalSale(null);
          return;
        }

        // On desktop without Web Share: automatically download PDF so user can attach it directly in chat
        const dlUrl = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = invoicePdfFileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(dlUrl), 5000);
      }
    } catch (e) {
      console.warn('PDF share/download fallback:', e);
    }

    // Open WhatsApp Web with pre-filled message + direct PDF link
    const text = generateWhatsAppMessage(whatsAppModalSale, includeBankDetails);
    window.open(`https://wa.me/${fullNumber}?text=${encodeURIComponent(text)}`, '_blank');
    showToast(`PDF downloaded & opening WhatsApp for #${whatsAppModalSale.invoiceNumber}...`, 'success');
    setWhatsAppModalSale(null);
  };

  useEffect(() => {
    if (billPreviewSale) {
      let isZeroGst = false;
      const gstTotal = (billPreviewSale.cgst || 0) + (billPreviewSale.sgst || 0) + (billPreviewSale.igst || 0);
      if (gstTotal === 0) isZeroGst = true;

      let savedPref: boolean | undefined = undefined;
      if (billPreviewSale.itemsJson) {
        try {
          const parsed = JSON.parse(billPreviewSale.itemsJson);
          if (parsed && typeof parsed.includeBankDetails === 'boolean') {
            savedPref = parsed.includeBankDetails;
          }
        } catch {}
      }

      // Default to FALSE unless saved as true
      setIncludeBankDetails(savedPref ?? false);
    }
  }, [billPreviewSale]);

  const fetchSales = async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true);
      const res = await fetch('/api/sales');
      const data = await res.json();
      if (Array.isArray(data)) {
        setSales(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => fetchSales(false));
  }, [syncVersion]);

  const handleDelete = (ids: string[]) => {
    if (!ids || ids.length === 0) return;
    setDeleteConfirmIds(ids);
  };

  const confirmDelete = async () => {
    if (!deleteConfirmIds || deleteConfirmIds.length === 0) return;
    try {
      setDeleting(true);
      const res = await fetch('/api/sales', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: deleteConfirmIds }),
      });
      if (res.ok) {
        setSales((prev) => prev.filter((s) => !deleteConfirmIds.includes(s.id)));
        setSelectedIds((prev) => prev.filter((id) => !deleteConfirmIds.includes(id)));
        setDeleteConfirmIds(null);
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to delete sale invoice(s)');
      }
    } catch (e) {
      console.error('Delete error:', e);
      alert('Failed to delete sale invoice(s)');
    } finally {
      setDeleting(false);
    }
  };

  // Keyboard shortcut: Press Delete key to delete selected rows
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Delete') {
        const tag = document.activeElement?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        if (selectedIds.length > 0) {
          e.preventDefault();
          handleDelete(selectedIds);
        }
      } else if (e.key === 'Escape') {
        if (deleteConfirmIds) {
          setDeleteConfirmIds(null);
        } else if (selectedIds.length > 0) {
          setSelectedIds([]);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedIds, deleteConfirmIds]);

  const handleCreateSale = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      const taxable = parseFloat(newTaxable) || 0;
      const gstPct = parseFloat(newGstRate) || 0;
      const gstTotal = (taxable * gstPct) / 100;
      const cgst = parseFloat((gstTotal / 2).toFixed(2));
      const sgst = parseFloat((gstTotal / 2).toFixed(2));
      const round = parseFloat(newRoundOff) || 0;
      const total = parseFloat((taxable + cgst + sgst + round).toFixed(2));

      const res = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partyName: newParty,
          taxableValue: taxable,
          cgst,
          sgst,
          igst: 0,
          roundOff: round,
          invoiceAmount: total,
          dueAmount: newPaymentStatus === 'Paid' ? 0 : total,
          paymentStatus: newPaymentStatus,
          invoiceTime: getIstTimestamp(),
        }),
      });

      if (res.ok) {
        setShowAddModal(false);
        setNewTaxable('');
        setNewGstRate('0');
        fetchSales();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    const dataToExport = sales.map((s) => ({
      'Party Name': s.partyName,
      'Invoice Number': s.invoiceNumber,
      'Invoice Date': s.invoiceDate,
      'Taxable Value': s.taxableValue,
      'CGST': s.cgst,
      'SGST': s.sgst,
      'IGST': s.igst,
      'Round Off': s.roundOff,
      'Invoice Amount': s.invoiceAmount,
      'Due Amount': s.dueAmount,
      'Payment Status': s.paymentStatus,
    }));
    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sales');
    XLSX.writeFile(wb, `Sales_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleSort = (field: keyof SaleItem) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'partyName' ? 'asc' : 'desc');
    }
  };

  const filteredSales = sales.filter((s) => {
    const matchGlobal =
      !searchGlobal ||
      s.invoiceNumber.toLowerCase().includes(searchGlobal.toLowerCase()) ||
      s.partyName.toLowerCase().includes(searchGlobal.toLowerCase());
    const matchStatus =
      paymentStatusFilter === 'All' ? true : s.paymentStatus === paymentStatusFilter;
    const matchParty =
      partyNameFilter === 'All' || partyNameKey(s.partyName) === partyNameKey(partyNameFilter);
    const matchColParty =
      !colPartyFilter || s.partyName.toLowerCase().includes(colPartyFilter.toLowerCase());
    const matchColInvoice =
      !colInvoiceFilter || s.invoiceNumber.toLowerCase().includes(colInvoiceFilter.toLowerCase());
    const matchColDate =
      !colDateFilter || s.invoiceDate.toLowerCase().includes(colDateFilter.toLowerCase());
    return matchGlobal && matchStatus && matchParty && matchColParty && matchColInvoice && matchColDate;
  });

  // Always sort in latest bill created (createdAt descending, numeric invoice descending)
  const sortedSales = [...filteredSales].sort((a, b) => {
    // 1. Default: latest bill created
    if (sortField === 'latestCreated') {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (timeA && timeB && timeA !== timeB) {
        return sortDirection === 'desc' ? timeB - timeA : timeA - timeB;
      }
      const numA = parseInt(String(a.invoiceNumber).replace(/\D/g, ''), 10);
      const numB = parseInt(String(b.invoiceNumber).replace(/\D/g, ''), 10);
      if (!isNaN(numA) && !isNaN(numB) && numA !== numB) {
        return sortDirection === 'desc' ? numB - numA : numA - numB;
      }
      return sortDirection === 'desc'
        ? String(b.invoiceNumber).localeCompare(String(a.invoiceNumber), undefined, { numeric: true })
        : String(a.invoiceNumber).localeCompare(String(b.invoiceNumber), undefined, { numeric: true });
    }

    // 2. Invoice Number: natural numeric order (12 > 11 > 10 > 9 > 8...)
    if (sortField === 'invoiceNumber') {
      const numA = parseInt(String(a.invoiceNumber).replace(/\D/g, ''), 10);
      const numB = parseInt(String(b.invoiceNumber).replace(/\D/g, ''), 10);
      if (!isNaN(numA) && !isNaN(numB) && numA !== numB) {
        return sortDirection === 'desc' ? numB - numA : numA - numB;
      }
      return sortDirection === 'desc'
        ? String(b.invoiceNumber).localeCompare(String(a.invoiceNumber), undefined, { numeric: true })
        : String(a.invoiceNumber).localeCompare(String(b.invoiceNumber), undefined, { numeric: true });
    }

    // 3. Invoice Date: DD-MM-YYYY sort
    if (sortField === 'invoiceDate') {
      const parseDate = (dStr: string) => {
        if (!dStr) return 0;
        const [d, m, y] = dStr.split('-').map(Number);
        return new Date(y || 2026, (m || 1) - 1, d || 1).getTime();
      };
      const timeA = parseDate(a.invoiceDate);
      const timeB = parseDate(b.invoiceDate);
      if (timeA !== timeB) {
        return sortDirection === 'desc' ? timeB - timeA : timeA - timeB;
      }
      const numA = parseInt(String(a.invoiceNumber).replace(/\D/g, ''), 10) || 0;
      const numB = parseInt(String(b.invoiceNumber).replace(/\D/g, ''), 10) || 0;
      return numB - numA;
    }

    // 4. Numeric fields
    const valA = a[sortField];
    const valB = b[sortField];
    if (typeof valA === 'number' && typeof valB === 'number') {
      return sortDirection === 'desc' ? valB - valA : valA - valB;
    }

    // 5. String fields
    const strA = String(valA ?? '');
    const strB = String(valB ?? '');
    return sortDirection === 'desc'
      ? strB.localeCompare(strA, undefined, { numeric: true })
      : strA.localeCompare(strB, undefined, { numeric: true });
  });

  // Calculate totals for top summary bar
  const totalTaxable = sortedSales.reduce((acc, curr) => acc + curr.taxableValue, 0);
  const totalCgst = sortedSales.reduce((acc, curr) => acc + curr.cgst, 0);
  const totalSgst = sortedSales.reduce((acc, curr) => acc + curr.sgst, 0);
  const totalIgst = sortedSales.reduce((acc, curr) => acc + curr.igst, 0);
  const totalRoundOff = sortedSales.reduce((acc, curr) => acc + curr.roundOff, 0);
  const totalInvoice = sortedSales.reduce((acc, curr) => acc + curr.invoiceAmount, 0);
  const totalDue = sortedSales.reduce((acc, curr) => acc + curr.dueAmount, 0);

  const totalEntries = sortedSales.length;
  const paginatedSales = sortedSales.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );
  const totalPages = Math.ceil(totalEntries / pageSize) || 1;

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(sortedSales.map((s) => s.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const openBillPreview = (sale: SaleItem) => {
    setBillLength(8);
    setBillWidth(4);
    setBillQty(10);
    setBillRatePerSqft(Math.round(((sale.taxableValue || 16000) / (10 * 32)) * 100) / 100);
    setBillPreviewSale(sale);
  };

  return (
    <>
    <div className={`sales-register p-3 lg:p-4 space-y-3 ${billPreviewSale ? 'print:hidden' : ''}`}>
      <h1 className="text-lg font-bold text-zinc-900 lg:hidden print:hidden">Sales</h1>
      {/* Top Filter & Actions Bar (Matching Screenshot 2) */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-t-md shadow-xs border border-zinc-200">
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 lg:w-auto [&_select]:max-w-full [&_select]:max-lg:min-h-11">
          {/* Global Search Input */}
          <div className="relative w-full lg:w-auto">
            <Search className="absolute left-2.5 top-2 text-zinc-400" size={14} />
            <input
              type="text"
              aria-label="Search sales"
              placeholder="Search sales"
              value={searchGlobal}
              onChange={(e) => setSearchGlobal(e.target.value)}
              className="w-full min-h-11 lg:min-h-0 lg:w-48 pl-8 pr-3 py-1 text-base lg:text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] bg-zinc-50"
            />
          </div>

          {/* Payment Status Dropdown */}
          <select
            value={paymentStatusFilter}
            onChange={(e) => setPaymentStatusFilter(e.target.value)}
            className="px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
          >
            <option value="All">Payment Status</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Paid">Paid</option>
            <option value="Partially Paid">Partial</option>
          </select>

          {/* Party Name Dropdown */}
          <select
            value={partyNameFilter}
            onChange={(e) => setPartyNameFilter(e.target.value)}
            className="px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
          >
            <option value="All">Party Name</option>
            <option value="Counter Sales">Counter Sales</option>
          </select>

          {/* Date Range Picker Pill */}
          <div className="flex items-center gap-1.5 px-3 py-1 text-xs border border-zinc-300 rounded bg-white text-zinc-700 font-medium">
            <Calendar size={13} className="text-zinc-500" />
            <span>{dateRange}</span>
          </div>

          {/* Column Selector */}
          <button className="hidden lg:flex items-center gap-1.5 px-3 py-1 bg-white hover:bg-zinc-50 text-[#420f48] border border-[#420f48] rounded text-xs font-semibold shadow-xs">
            <SlidersHorizontal size={12} />
            <span>Column Selector</span>
          </button>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 [&_button]:max-lg:min-h-11 [&_a]:max-lg:min-h-11">
          {/* Delete Selected */}
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => handleDelete(selectedIds)}
              className="flex items-center gap-1.5 px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-semibold shadow-xs transition-colors"
              title="Delete selected sales"
            >
              <Trash2 size={13} />
              <span>Delete ({selectedIds.length})</span>
            </button>
          )}

          {/* Sale + */}
          <Link
            href="/company/sales/create"
            className="flex items-center gap-1 px-3 py-1 bg-[#420f48] hover:bg-[#53145a] text-white rounded text-xs font-semibold shadow-xs"
          >
            <span>Sale</span> <Plus size={13} />
          </Link>


          {/* Excel Import */}
          <button className="flex items-center gap-1 px-3 py-1 bg-[#10b981] hover:bg-[#059669] text-white rounded text-xs font-semibold shadow-xs">
            <FileSpreadsheet size={13} />
            <span>Excel Import</span>
          </button>

          {/* Export */}
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-1 px-3 py-1 bg-white hover:bg-zinc-50 border border-zinc-300 text-zinc-700 rounded text-xs font-semibold shadow-xs"
          >
            <Download size={13} />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* Main Table with Totals Summary Bar (Matching Screenshot 2) */}
      <div className="bg-white border border-zinc-200 rounded-b-md shadow-xs overflow-hidden">
        <ul className="divide-y divide-black/10 lg:hidden" aria-label="Sales invoices">
          {loading || paginatedSales.length === 0 ? (
            <li className="p-6 text-center text-sm text-zinc-500">{loading ? 'Loading sales invoices…' : 'No sales invoices found.'}</li>
          ) : paginatedSales.map((sale) => {
            const partial = sale.paymentStatus === 'Partially Paid' || sale.paymentStatus === 'Partial';
            return (
              <li key={sale.id} data-payment-status={sale.paymentStatus === 'Paid' ? 'paid' : partial ? 'partial' : 'unpaid'} className={`p-3 ${sale.paymentStatus === 'Paid' ? 'bg-green-100' : partial ? 'bg-yellow-100' : 'bg-red-100'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/company/sales/create?edit=${encodeURIComponent(sale.invoiceNumber)}`} className="block break-words text-sm font-bold text-[#420f48] underline underline-offset-2">
                      {sale.partyName || 'Counter Sales'}
                    </Link>
                    <p className="mt-1 text-xs text-zinc-700">Bill #{sale.invoiceNumber} · {sale.invoiceDate}</p>
                  </div>
                  <span className="text-sm font-semibold">{partial ? 'Partial' : sale.paymentStatus}</span>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div><dt className="text-xs text-zinc-600">Bill total</dt><dd className="font-semibold">₹{sale.invoiceAmount.toFixed(2)}</dd></div>
                  <div><dt className="text-xs text-zinc-600">Balance due</dt><dd className="font-semibold">₹{sale.dueAmount.toFixed(2)}</dd></div>
                </dl>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold text-[#420f48]">
                  <label className="flex min-h-11 items-center gap-2 font-normal text-zinc-700">
                    <input type="checkbox" checked={selectedIds.includes(sale.id)} onChange={() => handleSelectOne(sale.id)} aria-label={`Select bill ${sale.invoiceNumber}`} className="size-5 accent-[#420f48]" />
                    Select
                  </label>
                  <button type="button" onClick={() => openBillPreview(sale)} className="min-h-11">View bill</button>
                  <button type="button" onClick={() => handleOpenWhatsAppModal(sale)} className="min-h-11">WhatsApp</button>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full text-left text-xs border-collapse min-w-[1200px]">
            <thead>
              {/* Purple Totals Summary Bar */}
              <tr className="bg-[#420f48] text-white font-semibold text-right border-b border-[#521559]">
                <th className="py-1 px-2"></th>
                <th className="py-1 px-3"></th>
                <th className="py-1 px-3"></th>
                <th className="py-1 px-3"></th>
                <th className="py-1.5 px-3 bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalTaxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </th>
                <th className="py-1.5 px-3 bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalCgst.toFixed(2)}
                </th>
                <th className="py-1.5 px-3 bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalSgst.toFixed(2)}
                </th>
                <th className="py-1.5 px-3 bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalIgst.toFixed(2)}
                </th>
                <th className="py-1.5 px-3 bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalRoundOff.toFixed(2)}
                </th>
                <th className="py-1.5 px-3 bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalInvoice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </th>
                <th className="py-1.5 px-3 bg-[#340b3a] font-mono text-[11px]">
                  ₹{totalDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </th>
                <th className="py-1 px-2"></th>
                <th className="py-1 px-2"></th>
              </tr>

              {/* Column Titles */}
              <tr className="bg-[#420f48] text-white font-semibold">
                <th className="py-2.5 px-2 text-center w-10">
                  <input
                    type="checkbox"
                    checked={
                      sortedSales.length > 0 &&
                      selectedIds.length === sortedSales.length
                    }
                    onChange={(e) => handleSelectAll(e.target.checked)}
                    className="rounded text-[#420f48] focus:ring-0 cursor-pointer"
                  />
                </th>
                <th
                  onClick={() => handleSort('partyName')}
                  className="py-2.5 px-3 cursor-pointer hover:bg-[#521559] select-none"
                  title="Click to sort by Party Name"
                >
                  <div className="flex items-center justify-between">
                    <span>Party Name</span>
                    <span className="text-[10px] opacity-70">
                      {sortField === 'partyName' ? (sortDirection === 'asc' ? '▲' : '▼') : '▲▼'}
                    </span>
                  </div>
                </th>
                <th
                  onClick={() => handleSort('invoiceNumber')}
                  className="py-2.5 px-3 cursor-pointer hover:bg-[#521559] select-none"
                  title="Click to sort by Invoice Number"
                >
                  <div className="flex items-center justify-between">
                    <span>Invoice Number</span>
                    <span className="text-[10px] opacity-70">
                      {sortField === 'invoiceNumber' || sortField === 'latestCreated'
                        ? (sortDirection === 'asc' ? '▲' : '▼')
                        : '▲▼'}
                    </span>
                  </div>
                </th>
                <th
                  onClick={() => handleSort('invoiceDate')}
                  className="py-2.5 px-3 cursor-pointer hover:bg-[#521559] select-none"
                  title="Click to sort by Invoice Date"
                >
                  <div className="flex items-center justify-between">
                    <span>Invoice Date</span>
                    <span className="text-[10px] opacity-70">
                      {sortField === 'invoiceDate' ? (sortDirection === 'asc' ? '▲' : '▼') : '▲▼'}
                    </span>
                  </div>
                </th>
                <th
                  onClick={() => handleSort('taxableValue')}
                  className="py-2.5 px-3 text-right cursor-pointer hover:bg-[#521559] select-none"
                  title="Click to sort by Taxable Value"
                >
                  <div className="flex items-center justify-between">
                    <span>Taxable Value</span>
                    <span className="text-[10px] opacity-70">
                      {sortField === 'taxableValue' ? (sortDirection === 'asc' ? '▲' : '▼') : '▲▼'}
                    </span>
                  </div>
                </th>
                <th
                  onClick={() => handleSort('cgst')}
                  className="py-2.5 px-3 text-right cursor-pointer hover:bg-[#521559] select-none"
                  title="Click to sort by CGST"
                >
                  <div className="flex items-center justify-between">
                    <span>CGST</span>
                    <span className="text-[10px] opacity-70">
                      {sortField === 'cgst' ? (sortDirection === 'asc' ? '▲' : '▼') : '▲▼'}
                    </span>
                  </div>
                </th>
                <th
                  onClick={() => handleSort('sgst')}
                  className="py-2.5 px-3 text-right cursor-pointer hover:bg-[#521559] select-none"
                  title="Click to sort by SGST"
                >
                  <div className="flex items-center justify-between">
                    <span>SGST</span>
                    <span className="text-[10px] opacity-70">
                      {sortField === 'sgst' ? (sortDirection === 'asc' ? '▲' : '▼') : '▲▼'}
                    </span>
                  </div>
                </th>
                <th
                  onClick={() => handleSort('igst')}
                  className="py-2.5 px-3 text-right cursor-pointer hover:bg-[#521559] select-none"
                  title="Click to sort by IGST"
                >
                  <div className="flex items-center justify-between">
                    <span>IGST</span>
                    <span className="text-[10px] opacity-70">
                      {sortField === 'igst' ? (sortDirection === 'asc' ? '▲' : '▼') : '▲▼'}
                    </span>
                  </div>
                </th>
                <th
                  onClick={() => handleSort('roundOff')}
                  className="py-2.5 px-3 text-right cursor-pointer hover:bg-[#521559] select-none"
                  title="Click to sort by Round Off"
                >
                  <div className="flex items-center justify-between">
                    <span>Round Off</span>
                    <span className="text-[10px] opacity-70">
                      {sortField === 'roundOff' ? (sortDirection === 'asc' ? '▲' : '▼') : '▲▼'}
                    </span>
                  </div>
                </th>
                <th
                  onClick={() => handleSort('invoiceAmount')}
                  className="py-2.5 px-3 text-right cursor-pointer hover:bg-[#521559] select-none"
                  title="Click to sort by Invoice Amount"
                >
                  <div className="flex items-center justify-between">
                    <span>Invoice Amount</span>
                    <span className="text-[10px] opacity-70">
                      {sortField === 'invoiceAmount' ? (sortDirection === 'asc' ? '▲' : '▼') : '▲▼'}
                    </span>
                  </div>
                </th>
                <th
                  onClick={() => handleSort('dueAmount')}
                  className="py-2.5 px-3 text-right cursor-pointer hover:bg-[#521559] select-none"
                  title="Click to sort by Due Amount"
                >
                  <div className="flex items-center justify-between">
                    <span>Due Amount</span>
                    <span className="text-[10px] opacity-70">
                      {sortField === 'dueAmount' ? (sortDirection === 'asc' ? '▲' : '▼') : '▲▼'}
                    </span>
                  </div>
                </th>
                <th className="py-2.5 px-2 text-center w-24">
                  Payment Status
                </th>
                <th className="py-2.5 px-2 text-center w-20">Action</th>
              </tr>

              {/* Column Filter Row */}
              <tr className="bg-zinc-100 border-b border-zinc-200">
                <th className="p-1"></th>
                <th className="p-1 font-normal">
                  <input
                    type="text"
                    placeholder="Search"
                    value={colPartyFilter}
                    onChange={(e) => setColPartyFilter(e.target.value)}
                    className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
                  />
                </th>
                <th className="p-1 font-normal">
                  <input
                    type="text"
                    placeholder="Search"
                    value={colInvoiceFilter}
                    onChange={(e) => setColInvoiceFilter(e.target.value)}
                    className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
                  />
                </th>
                <th className="p-1 font-normal">
                  <input
                    type="text"
                    placeholder="Search"
                    value={colDateFilter}
                    onChange={(e) => setColDateFilter(e.target.value)}
                    className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
                  />
                </th>
                <th className="p-1 font-normal">
                  <span className="text-[10px] text-zinc-400 block px-1 text-right">Search</span>
                </th>
                <th className="p-1 font-normal">
                  <span className="text-[10px] text-zinc-400 block px-1 text-right">Search</span>
                </th>
                <th className="p-1 font-normal">
                  <span className="text-[10px] text-zinc-400 block px-1 text-right">Search</span>
                </th>
                <th className="p-1 font-normal">
                  <span className="text-[10px] text-zinc-400 block px-1 text-right">Search</span>
                </th>
                <th className="p-1 font-normal">
                  <span className="text-[10px] text-zinc-400 block px-1 text-right">Search</span>
                </th>
                <th className="p-1 font-normal">
                  <span className="text-[10px] text-zinc-400 block px-1 text-right">Search</span>
                </th>
                <th className="p-1 font-normal">
                  <span className="text-[10px] text-zinc-400 block px-1 text-right">Search</span>
                </th>
                <th className="p-1 font-normal">
                  <span className="text-[10px] text-zinc-400 block px-1 text-center">Search</span>
                </th>
                <th className="p-1"></th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={13} className="py-8 text-center text-zinc-500">
                    Loading sales invoices...
                  </td>
                </tr>
              ) : paginatedSales.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-8 text-center text-zinc-500">
                    No sales invoices found.
                  </td>
                </tr>
              ) : (
                paginatedSales.map((sale) => (
                  <tr
                    key={sale.id}
                    data-payment-status={sale.paymentStatus === 'Paid' ? 'paid' : sale.paymentStatus === 'Partially Paid' || sale.paymentStatus === 'Partial' ? 'partial' : 'unpaid'}
                    onClick={() => router.push(`/company/sales/create?edit=${sale.invoiceNumber}`)}
                    className={`border-b border-black/10 cursor-pointer transition-colors ${
                      sale.paymentStatus === 'Paid'
                        ? 'bg-green-100 hover:bg-green-200'
                        : sale.paymentStatus === 'Partially Paid' || sale.paymentStatus === 'Partial'
                          ? 'bg-yellow-100 hover:bg-yellow-200'
                          : 'bg-red-100 hover:bg-red-200'
                    }`}
                  >
                    <td
                      className="py-2.5 px-2 text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(sale.id)}
                        onChange={() => handleSelectOne(sale.id)}
                        className="rounded text-[#420f48] focus:ring-0 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-3 font-medium text-zinc-800">
                      {sale.partyName}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-zinc-800">
                      {sale.invoiceNumber}
                    </td>
                    <td className="py-2.5 px-3 text-zinc-600 font-mono text-[11px]">
                      {sale.invoiceDate}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-700 font-mono">
                      ₹{sale.taxableValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-500 font-mono">
                      ₹{sale.cgst.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-500 font-mono">
                      ₹{sale.sgst.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-500 font-mono">
                      ₹{sale.igst.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-700 font-mono">
                      ₹{sale.roundOff.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-zinc-800 font-mono">
                      ₹{sale.invoiceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-zinc-800 font-mono">
                      ₹{sale.dueAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <span className="text-[11px] font-semibold text-zinc-800">
                        {sale.paymentStatus === 'Partially Paid' ? 'Partial' : sale.paymentStatus}
                      </span>
                    </td>
                    <td
                      className="py-2.5 px-2 text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-center gap-1.5 text-zinc-500">
                        <button
                          type="button"
                          onClick={() => openBillPreview(sale)}
                          title="View / Print Bill"
                          className="hover:text-blue-600 p-1 rounded hover:bg-zinc-100"
                        >
                          <FileText size={13} />
                        </button>
                        <a
                          href={`/api/sales/pdf?invoice=${sale.invoiceNumber}&size=A5&bank=false`}
                          download={`${sale.invoiceNumber}-${(sale.partyName || 'Customer').replace(/[/\\:*?"<>|]/g, '').replace(/\s+/g, ' ').trim()}-${(sale.invoiceDate || '').replace(/[/\\:*?"<>|]/g, '-').trim()}.pdf`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Download Invoice PDF"
                          className="hover:text-rose-600 p-1 rounded hover:bg-zinc-100 text-zinc-500 transition-colors"
                        >
                          <Download size={13} />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleOpenWhatsAppModal(sale)}
                          title="Send Invoice to WhatsApp"
                          className="hover:text-emerald-600 p-1 rounded hover:bg-zinc-100"
                        >
                          <MessageCircle size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete([sale.id])}
                          title="Delete invoice"
                          className="hover:text-red-600 p-1 rounded hover:bg-zinc-100"
                        >
                          <Trash2 size={13} />
                        </button>
                        <button title="Options" className="hover:text-zinc-700 p-1 rounded hover:bg-zinc-100">
                          <MoreVertical size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer (Matching Screenshot 2) */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white border-t border-zinc-200 text-xs text-zinc-600">
          <div className="flex items-center gap-2">
            <span>Show</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="border border-zinc-300 rounded px-2 py-1 bg-white focus:outline-none focus:border-[#420f48]"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={150}>150</option>
            </select>
            <span>
              Showing {totalEntries === 0 ? 0 : (currentPage - 1) * pageSize + 1} to{' '}
              {Math.min(currentPage * pageSize, totalEntries)} of {totalEntries} results
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="p-1.5 border border-zinc-300 rounded hover:bg-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft size={13} />
            </button>
            <span className="px-2.5 py-1 bg-[#420f48] text-white rounded font-semibold text-xs">
              {currentPage}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="p-1.5 border border-zinc-300 rounded hover:bg-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronRight size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Quick Add Sale Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-2xl w-full max-w-md overflow-hidden border border-zinc-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200">
              <h3 className="font-bold text-sm text-[#420f48]">New Sale Invoice</h3>
              <button onClick={() => setShowAddModal(false)} className="text-zinc-400 hover:text-zinc-700">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateSale} className="p-5 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-zinc-700 block mb-1">Party Name</label>
                <input
                  type="text"
                  value={newParty}
                  onChange={(e) => setNewParty(e.target.value)}
                  className="w-full px-3 py-1.5 border border-zinc-300 rounded"
                />
              </div>

              <div>
                <label className="font-semibold text-zinc-700 block mb-1">Taxable Value (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={newTaxable}
                  onChange={(e) => setNewTaxable(e.target.value)}
                  placeholder="e.g. 50000"
                  className="w-full px-3 py-1.5 border border-zinc-300 rounded"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-zinc-700 block mb-1">GST Rate (%)</label>
                <div className="flex items-center gap-2">
                  <div className="flex items-center w-32 border border-zinc-300 rounded overflow-hidden">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={newGstRate}
                      onChange={(e) => setNewGstRate(e.target.value)}
                      placeholder="0"
                      className="w-full px-3 py-1.5 text-right font-mono font-bold text-xs focus:outline-none"
                    />
                    <span className="px-2 text-xs font-bold text-zinc-500 bg-zinc-100 h-full flex items-center border-l border-zinc-200">
                      %
                    </span>
                  </div>
                  <div className="flex gap-1">
                    {['0', '5', '12', '18', '28'].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setNewGstRate(r)}
                        className={`px-2 py-1 text-[11px] font-bold rounded border cursor-pointer ${
                          newGstRate === r ? 'bg-[#420f48] text-white' : 'bg-white text-zinc-700 hover:bg-zinc-50'
                        }`}
                      >
                        {r}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="font-semibold text-zinc-700 block mb-1">Round Off (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={newRoundOff}
                  onChange={(e) => setNewRoundOff(e.target.value)}
                  className="w-full px-3 py-1.5 border border-zinc-300 rounded"
                />
              </div>

              <div>
                <label className="font-semibold text-zinc-700 block mb-1">Payment Status</label>
                <select
                  value={newPaymentStatus}
                  onChange={(e) => setNewPaymentStatus(e.target.value)}
                  className="w-full px-3 py-1.5 border border-zinc-300 rounded bg-white"
                >
                  <option value="Unpaid">Unpaid</option>
                  <option value="Paid">Paid</option>
                  <option value="Partially Paid">Partial</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-1.5 border rounded text-zinc-600 hover:bg-zinc-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-1.5 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold"
                >
                  {saving ? 'Saving...' : 'Create Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmIds && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6 border border-zinc-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-red-100 text-red-600 rounded-full flex-shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-bold text-zinc-900">
                  Delete {deleteConfirmIds.length === 1 ? 'Sale Invoice' : `${deleteConfirmIds.length} Sale Invoices`}?
                </h3>
                <p className="text-xs text-zinc-500 mt-1.5 leading-relaxed">
                  Are you sure you want to delete {deleteConfirmIds.length === 1 ? 'this sale invoice' : 'these sale invoices'}?
                  This will also delete the corresponding delivery challan records. This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 mt-6 pt-4 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setDeleteConfirmIds(null)}
                disabled={deleting}
                className="px-4 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 border border-zinc-300 rounded transition-colors disabled:opacity-50"
              >
                Cancel (Esc)
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleting}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded transition-colors disabled:opacity-50 flex items-center gap-1.5"
              >
                {deleting ? (
                  <>
                    <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 size={13} />
                    <span>Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* WhatsApp Send Modal */}
      {whatsAppModalSale && (
        <div className="fixed inset-0 bg-black/60 z-[60] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden border border-zinc-200 animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="bg-emerald-600 px-5 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-white/20 rounded-lg">
                  <MessageCircle size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold tracking-wide">Send Invoice on WhatsApp</h3>
                  <p className="text-[11px] text-emerald-100">
                    Tax Invoice #{whatsAppModalSale.invoiceNumber} • {whatsAppModalSale.partyName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWhatsAppModalSale(null)}
                className="text-white/80 hover:text-white p-1 rounded-md hover:bg-white/10"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                  Recipient WhatsApp Number
                </label>
                <div className="relative flex items-center">
                  <div className="absolute left-3 flex items-center gap-1 text-xs font-bold text-zinc-600 select-none border-r border-zinc-300 pr-2">
                    <span>🇮🇳 +91</span>
                  </div>
                  <input
                    type="tel"
                    placeholder="Enter 10-digit mobile number"
                    value={whatsAppPhone}
                    onChange={(e) => setWhatsAppPhone(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSendWhatsApp();
                      }
                    }}
                    autoFocus
                    className="w-full pl-20 pr-3 py-2 text-sm font-mono border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 bg-zinc-50/50"
                  />
                </div>
                <p className="text-[10px] text-zinc-500 mt-1">
                  Default country code is set to +91 (India).
                </p>
              </div>

              {/* Message Summary Preview Box */}
              <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-3 text-xs space-y-1.5">
                <div className="flex justify-between font-bold text-zinc-800">
                  <span>Customer:</span>
                  <span>{whatsAppModalSale.partyName}</span>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <span>Invoice Amount:</span>
                  <span className="font-mono font-bold text-zinc-900">
                    ₹{Number(whatsAppModalSale.invoiceAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <span>Payment Status:</span>
                  <span className={`font-semibold ${whatsAppModalSale.paymentStatus === 'Paid' ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {whatsAppModalSale.paymentStatus === 'Partially Paid' ? 'Partial' : whatsAppModalSale.paymentStatus}
                  </span>
                </div>
                <label className="flex items-center justify-between text-zinc-700 text-[11px] pt-1.5 border-t border-zinc-200 cursor-pointer select-none">
                  <span className="font-semibold">Include Bank & UPI Details:</span>
                  <input
                    type="checkbox"
                    checked={includeBankDetails}
                    onChange={(e) => setIncludeBankDetails(e.target.checked)}
                    className="w-4 h-4 accent-[#f76600] rounded cursor-pointer"
                  />
                </label>
                {whatsAppModalSale.partyName && whatsAppModalSale.partyName !== 'Counter Sales' && (
                  <label className="flex items-center gap-2 text-zinc-700 text-[11px] pt-1.5 border-t border-zinc-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={savePhoneToContact}
                      onChange={(e) => setSavePhoneToContact(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                    />
                    <span className="font-semibold text-emerald-800">
                      Save phone number permanently to contact in database
                    </span>
                  </label>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="bg-zinc-50 px-5 py-3 border-t border-zinc-200 flex items-center justify-between gap-2">
              <a
                href={`/api/sales/pdf?invoice=${whatsAppModalSale.invoiceNumber}&size=${printPaperSize}&bank=${includeBankDetails}`}
                download={`${whatsAppModalSale.invoiceNumber}-${(whatsAppModalSale.partyName || 'Customer').replace(/[/\\:*?"<>|]/g, '').replace(/\s+/g, ' ').trim()}-${(whatsAppModalSale.invoiceDate || '').replace(/[/\\:*?"<>|]/g, '-').trim()}.pdf`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 border border-rose-300 rounded-lg transition-colors flex items-center gap-1.5"
                title="Download Invoice PDF"
              >
                <Download size={14} />
                <span>Download PDF</span>
              </a>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWhatsAppModalSale(null)}
                  className="px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-200 border border-zinc-300 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSendWhatsApp}
                  className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
                >
                  <MessageCircle size={15} />
                  <span>Send PDF on WhatsApp</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Error / Success Toast */}
      {toastMessage && (
        <div
          className={`fixed bottom-6 right-6 z-[100] px-4 py-3 rounded-lg shadow-xl border flex items-center gap-2.5 text-xs font-semibold animate-in fade-in slide-in-from-bottom-3 duration-200 ${
            toastMessage.type === 'error'
              ? 'bg-rose-50 border-rose-300 text-rose-800'
              : 'bg-emerald-50 border-emerald-300 text-emerald-800'
          }`}
        >
          {toastMessage.type === 'error' ? (
            <AlertCircle size={17} className="text-rose-600 flex-shrink-0" />
          ) : (
            <CheckCircle size={17} className="text-emerald-600 flex-shrink-0" />
          )}
          <span>{toastMessage.text}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="ml-2 text-zinc-400 hover:text-zinc-600"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>

      {/* Printable Tax Invoice / Bill Modal (Standard Black & White Rectangular Border Layout) */}
      {billPreviewSale && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center p-2 sm:p-4 overflow-y-auto print:p-0 print:m-0 print:static print:bg-white print:overflow-visible print:block print:w-full print:h-auto print:border-none print:shadow-none">
          <div className="my-4 w-full min-w-0 max-w-4xl rounded border border-zinc-400 bg-white shadow-2xl print:my-0 print:max-w-none print:border-0 print:shadow-none">
            {/* Modal Control Header (Hidden when printing) */}
            <div className="sticky top-[env(safe-area-inset-top)] z-10 flex items-center justify-between gap-2 rounded-t bg-[#181c32] px-3 text-white print-no-display print:hidden sm:px-5">
              <div className="flex min-w-0 flex-wrap items-center gap-2 py-2">
                <FileText size={15} />
                <span className="font-bold text-xs uppercase tracking-wide">
                  Tax Invoice #{billPreviewSale.invoiceNumber} — Bill Preview
                </span>
                <span className="text-[10px] bg-zinc-700 px-2 py-0.5 rounded font-mono">
                  IST: {billPreviewSale.invoiceTime || getIstTimestamp()}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setBillPreviewSale(null)}
                aria-label="Close bill preview"
                className="flex min-h-11 shrink-0 items-center gap-1 rounded px-2 text-xs font-semibold hover:bg-white/10 focus-visible:outline-2"
              >
                <X size={17} aria-hidden="true" />
                Close
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 border-t border-white/10 bg-[#181c32] px-3 py-2.5 text-white print-no-display print:hidden sm:px-5">
              <InvoicePaperSelector size={printPaperSize} onChange={setPrintPaperSize} />

              {/* Checkbox for Bank / UPI Details */}
              <label className="flex items-center gap-1.5 text-xs text-zinc-200 cursor-pointer select-none hover:text-white bg-zinc-800 p-1 px-2.5 rounded border border-zinc-700">
                <input
                  type="checkbox"
                  checked={includeBankDetails}
                  onChange={(e) => setIncludeBankDetails(e.target.checked)}
                  className="w-3.5 h-3.5 accent-[#f76600] rounded cursor-pointer"
                />
                <span className="font-semibold text-[11px]">Bank / UPI Details</span>
              </label>

              <a
                href={`/api/sales/pdf?invoice=${billPreviewSale.invoiceNumber}&size=${printPaperSize}&bank=${includeBankDetails}`}
                download={`${billPreviewSale.invoiceNumber}-${(billPreviewSale.partyName || 'Customer').replace(/[/\\:*?"<>|]/g, '').replace(/\s+/g, ' ').trim()}-${(billPreviewSale.invoiceDate || '').replace(/[/\\:*?"<>|]/g, '-').trim()}.pdf`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5 transition-colors"
                title="Download Tax Invoice PDF"
              >
                <Download size={14} />
                <span>Download PDF</span>
              </a>

              <button
                type="button"
                onClick={() => handleOpenWhatsAppModal(billPreviewSale)}
                className="px-3.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5 transition-colors"
                title="Send Bill Details to WhatsApp"
              >
                <MessageCircle size={14} />
                <span>Send to WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="px-3.5 py-1 bg-white hover:bg-zinc-100 text-black rounded text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
              >
                <span>Print Bill</span>
              </button>
            </div>

            {/* Standard Black & White Printable Tax Invoice Container */}
            <InvoicePaper size={printPaperSize}>
              {(() => {
                let parsedItems: any[] = [];
                let charges: ReturnType<typeof getInvoiceCharges> = [];
                let parsedBilling = '';
                let parsedShipping = '';
                let parsedUpiId = billPreviewSale.upiId || '';
                let parsedTxnId = billPreviewSale.transactionId || '';
                let parsedPaymentMode = billPreviewSale.paymentMode || (billPreviewSale.paymentStatus === 'Unpaid' ? null : 'Cash');

                try {
                  if (billPreviewSale.itemsJson) {
                    const parsed = JSON.parse(billPreviewSale.itemsJson);
                    if (parsed) {
                      if (Array.isArray(parsed.items)) parsedItems = parsed.items;
                      charges = getInvoiceCharges(parsed.additionalCharges);
                      if (parsed.billingAddress) parsedBilling = parsed.billingAddress;
                      if (parsed.shippingAddress) parsedShipping = parsed.shippingAddress;
                      if (parsed.upiId) parsedUpiId = parsed.upiId;
                      if (parsed.transactionId) parsedTxnId = parsed.transactionId;
                      if (parsed.paymentMode) parsedPaymentMode = parsed.paymentMode;
                    }
                  }
                } catch (e) {
                  console.error(e);
                }

                // Fallback single line calculation if no itemsJson lines exist
                const sqftPerUnit = Math.round(billLength * billWidth * 100) / 100;
                const totalSqft = Math.round(billQty * sqftPerUnit * 100) / 100;
                const ratePerOneQty = Math.round(sqftPerUnit * billRatePerSqft * 100) / 100;
                const fallbackPriceOfQty = Math.round(billQty * ratePerOneQty * 100) / 100;

                const invoiceGrandTotal = billPreviewSale.invoiceAmount || fallbackPriceOfQty;
                const paidAmt =
                  billPreviewSale.paidAmount !== undefined
                    ? billPreviewSale.paidAmount
                    : billPreviewSale.paymentStatus === 'Paid'
                    ? invoiceGrandTotal
                    : 0;
                const dueAmt =
                  billPreviewSale.dueAmount !== undefined
                    ? billPreviewSale.dueAmount
                    : Math.max(0, invoiceGrandTotal - paidAmt);

                return (
                  <div className="border-[1.5px] border-black bg-white text-black font-sans text-[11px] leading-tight print-invoice-container">
                    {/* 1. Centered Invoice Header */}
                    <div className="text-center py-1.5 border-b-[1.5px] border-black font-extrabold text-[13px] tracking-widest uppercase bg-zinc-50/80">
                      TAX INVOICE
                    </div>

                    {/* 2. Fixed Header Section (Company Info & Invoice Meta) */}
                    <div className="grid grid-cols-12 border-b border-black">
                      {/* Left: Company Details */}
                      <div className="col-span-7 border-r border-black p-2.5 space-y-1">
                        <h2 className="text-[14px] font-black uppercase tracking-wide">
                          Shri Sharda Traders
                        </h2>
                        <p className="text-[9.5px] text-zinc-700 font-medium">
                          Wholesale &amp; Retail: Commercial Plywood, Marine Ply, Veneers, Laminates, Flush Doors, Timber &amp; Adhesives
                        </p>
                        <p className="text-[10px]">
                          Near Sharda Vijay Saw Mill, Opposite Agrawal Bhavan, Nandurbar 425412
                        </p>
                        <p className="text-[10px] font-bold">
                          State: Maharashtra (Code: 27) &nbsp;|&nbsp; Dist. Nandurbar - 425412
                        </p>
                        <p className="text-[9.5px]">
                          Phone: 9372722722 / 9270702121
                        </p>
                      </div>

                      {/* Right: Invoice Metadata */}
                      <div className="col-span-5 p-2.5 space-y-1 bg-zinc-50/40 font-mono text-[10.5px]">
                        <div className="flex justify-between">
                          <span className="font-bold font-sans">Invoice No:</span>
                          <span className="font-bold text-xs">{billPreviewSale.invoiceNumber}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-bold font-sans">Invoice Date:</span>
                          <span>{billPreviewSale.invoiceDate}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-bold font-sans">Bill Time (IST):</span>
                          <span>{invoiceClock(billPreviewSale.invoiceTime || getIstTimestamp())}</span>
                        </div>
                      </div>
                    </div>

                    {/* 3. Party Details (Billed To) - Consignee section removed */}
                    <div className="border-b border-black p-2.5 space-y-0.5">
                      <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-600 block">
                        Details of Receiver (Billed To):
                      </span>
                      <p className="font-bold text-[12px] uppercase">
                        {billPreviewSale.partyName}
                      </p>
                      <p className="text-[10px] whitespace-pre-line text-zinc-800">
                        {parsedBilling || 'Local Counter Delivery / Nandurbar, Maharashtra'}
                      </p>
                      <p className="text-[9.5px]">
                        <span className="font-semibold">State:</span> 27-Maharashtra (Code: 27)
                      </p>
                    </div>

                    {/* 4. Rectangular Items Table */}
                    <div className="invoice-items w-full overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[10.5px]">
                        <thead>
                          <tr className="bg-zinc-100 font-bold border-b border-black">
                            <th className="py-1.5 px-1.5 border-r border-black w-8 text-center">Sr.</th>
                            <th className="py-1.5 px-2 border-r border-black">Item Description</th>
                            <th className="py-1.5 px-2 border-r border-black text-right w-16">Quantity</th>
                            <th className="py-1.5 px-2 border-r border-black text-right w-24">
                              Rate/Sec. UOM
                            </th>
                            <th className="py-1.5 px-2 border-r border-black text-right w-20">
                              Unit Rate (₹)
                            </th>
                            <th className="py-1.5 px-2 text-right w-24">Total (₹)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {parsedItems.length > 0 ? (
                            parsedItems.map((line, idx) => {
                              const quantityDisplay = getSalesQuantityDisplay(line);
                              const priceUnitSuffix = getSalesPriceUnitSuffix(line);
                              const hasSec = Boolean(line.secondaryUom) && !getSalesQuantityOptions(line).length;
                              return (
                                <tr key={idx} className="border-b border-black">
                                  <td className="py-1.5 px-1.5 text-center border-r border-black font-medium">
                                    {idx + 1}
                                  </td>
                                  <td className="py-1.5 px-2 border-r border-black">
                                    <span className="font-bold uppercase text-[11px] block">
                                      {getPrintedItemName(line)}
                                    </span>
                                    {line.ledgerName && (
                                      <span className="text-[9px] text-zinc-600 block">
                                        Ledger: {line.ledgerName}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-1.5 px-2 text-right border-r border-black font-mono font-bold">
                                    <div>{quantityDisplay.quantity}{getSalesQuantityOptions(line).length ? ` ${quantityDisplay.uom}` : ''}</div>
                                  </td>
                                  <td className="py-1.5 px-2 text-right border-r border-black font-mono">
                                    {hasSec ? (
                                      <span>₹{Number(line.ratePerSqft || 0).toFixed(2)} / {line.secondaryUom}</span>
                                    ) : (
                                      ''
                                    )}
                                  </td>
                                  <td className="py-1.5 px-2 text-right border-r border-black font-mono font-semibold">
                                    ₹{Number(getSalesUnitPriceDisplay(line) || 0).toFixed(2)}{priceUnitSuffix ? ` / ${priceUnitSuffix}` : ''}
                                  </td>
                                  <td className="py-1.5 px-2 text-right font-mono font-bold">
                                    ₹{Number(line.total || 0).toLocaleString('en-IN', {
                                      minimumFractionDigits: 2,
                                    })}
                                  </td>
                                </tr>
                              );
                            })
                          ) : (
                            // Default / Editable timber line if invoice was created without itemsJson
                            <tr className="border-b border-black">
                              <td className="py-1.5 px-1.5 text-center border-r border-black font-medium">
                                1
                              </td>
                              <td className="py-1.5 px-2 border-r border-black font-bold uppercase">
                                Plywood / Timber Sheet
                              </td>
                              <td className="py-1.5 px-2 text-right border-r border-black font-mono font-bold">
                                {billQty}
                              </td>
                              <td className="py-1.5 px-2 text-right border-r border-black font-mono">
                                ₹{billRatePerSqft.toFixed(2)} / SQF
                              </td>
                              <td className="py-1.5 px-2 text-right border-r border-black font-mono font-semibold">
                                ₹{ratePerOneQty.toFixed(2)}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono font-bold">
                                ₹{invoiceGrandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                            </tr>
                          )}
                        </tbody>

                        {/* Table Totals Footers */}
                        <tfoot>
                          {charges.map(({ name, amount }, index) => (
                            <tr key={index} className="border-t border-black">
                              <td colSpan={4} className="py-1 px-3 text-right border-r border-black">{name}</td>
                              <td colSpan={2} className="py-1 px-3 text-right font-mono">₹{amount.toFixed(2)}</td>
                            </tr>
                          ))}
                          <tr className="bg-zinc-50 border-t border-black font-bold">
                            <td colSpan={4} className="py-1.5 px-3 text-right border-r border-black">
                              Taxable Value / Subtotal:
                            </td>
                            <td colSpan={2} className="py-1.5 px-3 text-right font-mono">
                              ₹{(billPreviewSale.taxableValue || fallbackPriceOfQty).toLocaleString('en-IN', {
                                minimumFractionDigits: 2,
                              })}
                            </td>
                          </tr>

                          <tr className="border-t border-black">
                            <td colSpan={4} className="py-1 px-3 text-right border-r border-black">
                              {(() => {
                                const gstTotal = (billPreviewSale.cgst || 0) + (billPreviewSale.sgst || 0);
                                const baseVal = billPreviewSale.taxableValue || fallbackPriceOfQty || 1;
                                const taxPct = baseVal > 0 ? (gstTotal / baseVal) * 100 : 18;
                                const halfTax = (taxPct / 2).toFixed(1);
                                return `CGST (${halfTax}%) + SGST (${halfTax}%):`;
                              })()}
                            </td>
                            <td colSpan={2} className="py-1 px-3 text-right font-mono font-semibold">
                              ₹{((billPreviewSale.cgst || 0) + (billPreviewSale.sgst || 0)).toLocaleString('en-IN', {
                                minimumFractionDigits: 2,
                              })}
                            </td>
                          </tr>

                          {Number(billPreviewSale.roundOff) !== 0 && (
                            <tr className="border-t border-black">
                              <td colSpan={4} className="py-1 px-3 text-right border-r border-black">
                                Round Off:
                              </td>
                              <td colSpan={2} className="py-1 px-3 text-right font-mono font-semibold">
                                {billPreviewSale.roundOff >= 0 ? '+' : ''}{billPreviewSale.roundOff.toFixed(2)}
                              </td>
                            </tr>
                          )}

                          <tr className="border-t-[1.5px] border-black bg-zinc-100 font-extrabold text-[12px]">
                            <td colSpan={4} className="py-2 px-3 text-right border-r border-black uppercase tracking-wider">
                              Grand Total (₹):
                            </td>
                            <td colSpan={2} className="py-2 px-3 text-right font-mono text-[13px]">
                              ₹{invoiceGrandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    {/* 5. Payment Status & Settlement Box */}
                    <div className="border-t border-black p-2.5 bg-zinc-50/60">
                      <div className="grid grid-cols-12 gap-2 items-center">
                        {/* Status Badge & Mode Details */}
                        <div className="col-span-7 space-y-1">
                          <div className="flex items-center gap-2">
                            {billPreviewSale.paymentStatus === 'Paid' && (
                              <span className="inline-block px-2.5 py-0.5 border border-black font-black uppercase text-[10.5px] bg-black text-white">
                                STATUS: PAID
                              </span>
                            )}
                            {billPreviewSale.paymentStatus === 'Partially Paid' && (
                              <span className="inline-block px-2.5 py-0.5 border border-black font-black uppercase text-[10.5px] bg-zinc-200 text-black">
                                STATUS: PARTIAL
                              </span>
                            )}
                            {billPreviewSale.paymentStatus === 'Unpaid' && (
                              <span className="inline-block px-2.5 py-0.5 border border-black font-black uppercase text-[10.5px] bg-white text-black">
                                STATUS: UNPAID / DUE
                              </span>
                            )}
                            <span className="text-[10.5px] font-semibold">
                              Mode: <strong>{billPreviewSale.paymentStatus === 'Unpaid' ? 'Credit' : (parsedPaymentMode || 'Cash')}</strong>
                            </span>
                          </div>

                          {/* UPI ID & Transaction ID */}
                          {billPreviewSale.paymentStatus !== 'Unpaid' && parsedPaymentMode === 'UPI' && (
                            <div className="text-[10px] font-mono space-y-0.5 pt-0.5">
                              {parsedUpiId && (
                                <div>
                                  <span className="font-sans font-semibold">Customer UPI ID:</span>{' '}
                                  <strong>{parsedUpiId}</strong>
                                </div>
                              )}
                              {parsedTxnId && (
                                <div>
                                  <span className="font-sans font-semibold">UPI Txn ID / UTR:</span>{' '}
                                  <strong>{parsedTxnId}</strong>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Cheque / Bank Transfer Reference */}
                          {billPreviewSale.paymentStatus !== 'Unpaid' && (parsedPaymentMode === 'Bank Transfer' || parsedPaymentMode === 'Cheque') && parsedTxnId && (
                            <div className="text-[10px] font-mono pt-0.5">
                              <span className="font-sans font-semibold">
                                {parsedPaymentMode === 'Cheque' ? 'Cheque No:' : 'UTR / Ref No:'}
                              </span>{' '}
                              <strong>{parsedTxnId}</strong>
                            </div>
                          )}
                        </div>

                        {/* Amount Breakdown (Paid vs Due) */}
                        <div className="col-span-5 text-right font-mono text-[10.5px] space-y-0.5 border-l border-black pl-3">
                          <div className="flex justify-between">
                            <span className="font-sans text-zinc-600">Total Bill Amount:</span>
                            <span className="font-bold">₹{invoiceGrandTotal.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="font-sans text-zinc-600">Amount Paid / Received:</span>
                            <span className="font-bold">₹{paidAmt.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between border-t border-black pt-0.5 font-bold">
                            <span className="font-sans">Balance Due:</span>
                            <span>₹{dueAmt.toFixed(2)}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 6. Amount in Words */}
                    <div className="border-t border-black p-2 bg-zinc-50/30 text-[10.5px]">
                      <span className="font-semibold">Amount Chargeable (in words): </span>
                      <span className="font-bold underline">{numberToWords(invoiceGrandTotal)}</span>
                    </div>

                    {/* 7. Bank Details vs Authorized Signatory (Terms & Conditions and Computer-generated footer removed) */}
                    <div className="invoice-paper-footer grid grid-cols-12 border-t border-black">
                      {/* Left: Bank Details */}
                      <div className="col-span-7 border-r border-black p-2.5 space-y-1 min-h-[70px]">
                        {includeBankDetails && (
                          <>
                            <span className="font-bold uppercase text-[9.5px] tracking-wider block mb-0.5">
                              Bank Details for Payment (RTGS / NEFT / IMPS / UPI):
                            </span>
                            <p className="text-[10px] font-mono leading-snug">
                              <strong>Bank:</strong> HDFC Bank Ltd. &nbsp;|&nbsp; <strong>A/C:</strong> 50200084930219<br />
                              <strong>IFSC:</strong> HDFC0000214 &nbsp;|&nbsp; <strong>Branch:</strong> Nandurbar Main Branch<br />
                              <strong>UPI:</strong> 9372722722@upi
                            </p>
                          </>
                        )}
                      </div>

                      {/* Right: Authorized Signatory */}
                      <div className="col-span-5 p-2.5 flex flex-col justify-between text-right">
                        <div className="font-bold text-[10.5px] uppercase">
                          For Shri Sharda Traders
                        </div>
                        <div className="pt-10 text-center text-[10px] italic text-zinc-600">
                          [ Authorised Signatory ]
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </InvoicePaper>
          </div>
        </div>
      )}
    </>
  );
}
