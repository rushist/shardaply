'use client';

import { formatPartyName, partyNameKey } from '@/lib/partyName';

import React, { useState, useEffect } from 'react';
import {
  Search,
  Plus,
  FileSpreadsheet,
  Download,
  Edit3,
  Trash2,
  X,
  Settings,
  Check,
  Eye,
  FileText,
  Printer,
  MessageCircle,
  CreditCard,
  DollarSign,
  AlertCircle,
  CheckCircle,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import type { LedgerStatement } from '@/lib/ledgerStatement';
import { paymentModes, todayPaymentDate } from '@/lib/salePayments';
import { useSyncRefresh } from '@/lib/useSyncRefresh';

interface LedgerItem {
  id: string;
  name: string;
  phone?: string | null;
  address?: string | null;
  groupId: string;
  group?: { id: string; name: string };
  gstin?: string | null;
  pan?: string | null;
  openingBalance: number;
  openingBalanceType: string;
  closingBalance: number;
  closingBalanceType: string;
  totalBilled?: number;
  totalPaid?: number;
  totalDue?: number;
  invoiceCount?: number;
  status: boolean;
  useInOtherCompanies: boolean;
}

interface GroupOption {
  id: string;
  name: string;
}

export default function LedgersPage() {
  const syncVersion = useSyncRefresh();
  const [ledgers, setLedgers] = useState<LedgerItem[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchGlobal, setSearchGlobal] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [groupFilter, setGroupFilter] = useState('All');

  // Column search filters
  const [nameFilter, setNameFilter] = useState('');
  const [phoneFilter, setPhoneFilter] = useState('');
  const [groupColFilter, setGroupColFilter] = useState('');
  const [gstinFilter, setGstinFilter] = useState('');
  const [panFilter, setPanFilter] = useState('');

  // Bulk Selection
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Add Ledger Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [ledgerName, setLedgerName] = useState('');
  const [ledgerPhone, setLedgerPhone] = useState('');
  const [ledgerAddress, setLedgerAddress] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [useOtherCompanies, setUseOtherCompanies] = useState(false);
  const [openingBalance, setOpeningBalance] = useState('0.00');
  const [openingType, setOpeningType] = useState('Dr');
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Edit Ledger Modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editLedgerId, setEditLedgerId] = useState('');
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editGroupId, setEditGroupId] = useState('');
  const formatLedgerName = (name: string, groupId: string) => {
    const groupName = partyNameKey(groups.find((group) => group.id === groupId)?.name);
    return ['customers', 'suppliers', 'sundry debtors', 'sundry creditors'].includes(groupName) ? formatPartyName(name) : name;
  };
  const [editGstin, setEditGstin] = useState('');
  const [editPan, setEditPan] = useState('');
  const [editOpeningBal, setEditOpeningBal] = useState('0.00');
  const [editOpeningType, setEditOpeningType] = useState('Dr');
  const [editStatus, setEditStatus] = useState(true);
  const [editUseOtherCompanies, setEditUseOtherCompanies] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editErrorMsg, setEditErrorMsg] = useState('');

  // Quick Add Group Submodal
  const [showQuickGroupModal, setShowQuickGroupModal] = useState(false);
  const [quickGroupName, setQuickGroupName] = useState('');

  // Client Statement Modal & WhatsApp Share
  const [statementData, setStatementData] = useState<LedgerStatement | null>(null);
  const [loadingStatement, setLoadingStatement] = useState(false);
  const [includeStatementBankDetails, setIncludeStatementBankDetails] = useState(true);
  const [paymentInvoice, setPaymentInvoice] = useState<LedgerStatement['transactions'][number] | null>(null);
  const [paymentDate, setPaymentDate] = useState(todayPaymentDate);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentId, setPaymentId] = useState('');
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [statementWhatsAppPhone, setStatementWhatsAppPhone] = useState('');
  const [showStatementWhatsAppModal, setShowStatementWhatsAppModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const showToast = (text: string, type: 'error' | 'success' = 'error') => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleViewStatement = async (ledger: { id: string; phone?: string | null }, resetPrintOptions = true) => {
    try {
      setLoadingStatement(true);
      const res = await fetch(`/api/ledgers/${ledger.id}/statement`);
      if (res.ok) {
        const data = await res.json();
        setStatementData(data);
        setPaymentInvoice(null);
        if (resetPrintOptions) setIncludeStatementBankDetails(true);
        setStatementWhatsAppPhone(data.client?.phone || ledger.phone || '');
      } else {
        showToast('Failed to load client ledger statement', 'error');
      }
    } catch (e) {
      console.error(e);
      showToast('Error loading ledger statement', 'error');
    } finally {
      setLoadingStatement(false);
    }
  };

  const openPaymentForm = (invoice: LedgerStatement['transactions'][number]) => {
    setPaymentInvoice(invoice);
    setPaymentDate(todayPaymentDate());
    setPaymentAmount('');
    setPaymentMode('Cash');
    setPaymentReference('');
    setPaymentError('');
    setPaymentId(crypto.randomUUID());
  };

  const handleRecordPayment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!statementData || !paymentInvoice || paymentSaving) return;

    setPaymentSaving(true);
    setPaymentError('');
    try {
      const res = await fetch(`/api/ledgers/${statementData.client.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId: paymentInvoice.invoiceId,
          paymentId,
          date: paymentDate,
          amount: Number(paymentAmount),
          mode: paymentMode,
          reference: paymentReference,
        }),
      });
      if (!res.ok) {
        const { error } = await res.json();
        throw new Error(error || 'Could not record the payment.');
      }
      setPaymentInvoice(null);
      showToast('Payment recorded.', 'success');
      await Promise.all([handleViewStatement(statementData.client, false), fetchLedgers()]);
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : 'Could not record the payment.');
    } finally {
      setPaymentSaving(false);
    }
  };

  const handleSendStatementWhatsApp = async () => {
    if (!statementData) return;
    const digits = statementWhatsAppPhone.replace(/\D/g, '');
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

    const { client, summary } = statementData;

    // Auto-persist phone permanently to contact in database
    const pDigits = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    try {
      await fetch(`/api/ledgers/${client.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: pDigits }),
      });
      setLedgers((prev) =>
        prev.map((l) => (l.id === client.id ? { ...l, phone: pDigits } : l))
      );
      if (statementData?.client) {
        setStatementData((prev) => prev && ({
          ...prev,
          client: { ...prev.client, phone: pDigits },
        }));
      }
    } catch (err) {
      console.warn('Failed to update phone in ledger:', err);
    }
    const billedStr = Number(summary.totalBilled || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });
    const paidStr = Number(summary.totalPaid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });
    const dueStr = Number(summary.netClosingBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });
    const statusText = summary.netClosingBalance === 0 ? 'CLEARED ✅ (₹0.00)' : `OUTSTANDING: ₹${dueStr} ${summary.netClosingBalanceType} ⏳`;

    let msg = `*ACCOUNT STATEMENT — SHRI SHARDA TRADERS*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `*Client / Party:* ${client.name}\n`;
    msg += `*Group:* ${client.groupName}\n`;
    msg += `*Statement Date:* ${new Date().toLocaleDateString('en-IN')}\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `*Total Invoiced:* ₹${billedStr} (${summary.totalInvoices} Invoices)\n`;
    msg += `*Total Amount Paid:* ₹${paidStr}\n`;
    msg += `*Current Balance:* ${statusText}\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `*Bank Details for Payment (RTGS/NEFT/UPI):*\n`;
    msg += `Bank: HDFC Bank Ltd. | Branch: Nandurbar\n`;
    msg += `A/C: 50200084930219 | IFSC: HDFC0000214\n`;
    msg += `UPI: 9372722722@upi\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `Thank you for your business! 🙏\n`;
    msg += `*Shri Sharda Traders, Nandurbar*\n`;
    msg += `Phone: 9372722722 / 9270702121`;

    // Download Statement PDF & share if possible
    try {
      const pdfRes = await fetch(`/api/ledgers/${client.id}/pdf`);
      if (pdfRes.ok) {
        const pdfBlob = await pdfRes.blob();
        const fileName = `${client.name.replace(/\s+/g, '_')}_Statement.pdf`;
        const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });

        if (
          typeof navigator !== 'undefined' &&
          navigator.canShare &&
          navigator.canShare({ files: [pdfFile] })
        ) {
          await navigator.share({
            files: [pdfFile],
            title: `Account Statement - ${client.name}`,
            text: msg,
          });
          showToast('Statement PDF shared to WhatsApp!', 'success');
          setShowStatementWhatsAppModal(false);
          return;
        }

        // On desktop: automatically trigger PDF download so user can drop it directly into the chat
        const dlUrl = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(dlUrl), 5000);
      }
    } catch (e) {
      console.warn('Statement PDF download fallback:', e);
    }

    window.open(`https://wa.me/${fullNumber}?text=${encodeURIComponent(msg)}`, '_blank');
    showToast(`Statement PDF downloaded & opening WhatsApp for ${client.name}...`, 'success');
    setShowStatementWhatsAppModal(false);
  };

  const handleExportStatementExcel = () => {
    if (!statementData) return;
    const { client, summary, transactions } = statementData;
    const rows = transactions.map((t) => ({
      Date: t.date,
      Particulars: t.type,
      'Voucher / Ref No': t.voucherNo,
      'Debit (Billed)': t.debit ? `₹${Number(t.debit).toFixed(2)}` : '',
      'Credit (Paid)': t.credit ? `₹${Number(t.credit).toFixed(2)}` : '',
      'Running Balance': `₹${Number(t.runningBalance).toFixed(2)} ${t.runningBalanceType}`,
      'Payment Mode / Status': `${t.paymentMode || ''} ${t.paymentStatus || ''}`.trim(),
      Note: t.note || '',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Statement');
    XLSX.writeFile(wb, `${client.name.replace(/\s+/g, '_')}_Statement_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const fetchLedgers = async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true);
      const res = await fetch('/api/ledgers');
      const data = await res.json();
      if (Array.isArray(data)) {
        setLedgers(data);
      }
    } catch (err) {
      console.error('Failed to load ledgers:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchGroups = async () => {
    try {
      const res = await fetch('/api/groups');
      const data = await res.json();
      if (Array.isArray(data)) {
        setGroups(data);
        if (data.length > 0 && !selectedGroupId) {
          const defaultGrp = data.find((g: any) => g.name === 'Customers') || data[0];
          setSelectedGroupId(defaultGrp.id);
        }
      }
    } catch (err) {
      console.error('Failed to load groups:', err);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => Promise.all([fetchLedgers(false), fetchGroups()]));
  }, [syncVersion]);

  const statementClientId = statementData?.client.id;
  useEffect(() => {
    if (!syncVersion || !statementClientId) return;
    const controller = new AbortController();
    void fetch(`/api/ledgers/${statementClientId}/statement`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) return;
        const updated: LedgerStatement = await response.json();
        if (controller.signal.aborted) return;
        setStatementData(current => current?.client.id === statementClientId ? updated : current);
        // Refresh the balance while retaining the payment date, amount, reference and receipt ID being typed.
        setPaymentInvoice(current => current ? updated.transactions.find(entry => entry.invoiceId === current.invoiceId && entry.type === 'Sale Invoice') || current : null);
      })
      .catch(() => { /* Retain the visible statement and entered receipt if refresh is interrupted. */ });
    return () => controller.abort();
  }, [syncVersion, statementClientId]);

  // Toggle Ledger Status
  const toggleStatus = async (id: string, currentStatus: boolean) => {
    try {
      const res = await fetch(`/api/ledgers/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: !currentStatus }),
      });
      if (res.ok) {
        setLedgers((prev) =>
          prev.map((l) => (l.id === id ? { ...l, status: !currentStatus } : l))
        );
      }
    } catch (err) {
      console.error('Failed to toggle status:', err);
    }
  };

  // Delete Ledger
  const handleDeleteLedger = async (id: string) => {
    if (!confirm('Are you sure you want to delete this ledger?')) return;
    try {
      const res = await fetch(`/api/ledgers/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setLedgers((prev) => prev.filter((l) => l.id !== id));
      }
    } catch (err) {
      console.error('Failed to delete ledger:', err);
    }
  };

  // Create Ledger
  const handleCreateLedger = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ledgerName.trim()) {
      setErrorMsg('Ledger Name is required');
      return;
    }
    if (!selectedGroupId) {
      setErrorMsg('Group is required');
      return;
    }

    try {
      setSaving(true);
      setErrorMsg('');
      const res = await fetch('/api/ledgers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formatLedgerName(ledgerName.trim(), selectedGroupId),
          phone: ledgerPhone.trim() || null,
          address: ledgerAddress.trim() || null,
          groupId: selectedGroupId,
          gstin: gstin.trim() || null,
          pan: pan.trim() || null,
          openingBalance: parseFloat(openingBalance) || 0,
          openingBalanceType: openingType,
          useInOtherCompanies: useOtherCompanies,
          status: true,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to save ledger');
      }

      setLedgerName('');
      setLedgerPhone('');
      setLedgerAddress('');
      setGstin('');
      setPan('');
      setOpeningBalance('0.00');
      setShowAddModal(false);
      showToast('Ledger created successfully!', 'success');
      fetchLedgers();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  // Open Edit Ledger Modal
  const handleOpenEditModal = (item: LedgerItem) => {
    setEditLedgerId(item.id);
    setEditName(item.name || '');
    setEditPhone(item.phone || '');
    setEditAddress(item.address || '');
    setEditGroupId(item.groupId || item.group?.id || groups[0]?.id || '');
    setEditGstin(item.gstin || '');
    setEditPan(item.pan || '');
    setEditOpeningBal(String(item.openingBalance || '0.00'));
    setEditOpeningType(item.openingBalanceType || 'Dr');
    setEditStatus(item.status);
    setEditUseOtherCompanies(item.useInOtherCompanies);
    setEditErrorMsg('');
    setShowEditModal(true);
  };

  // Update Ledger
  const handleUpdateLedger = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editSaving) return;
    if (!editName.trim() || !editGroupId) {
      setEditErrorMsg('Ledger name and group are required.');
      return;
    }
    try {
      setEditSaving(true);
      setEditErrorMsg('');
      const res = await fetch(`/api/ledgers/${editLedgerId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formatLedgerName(editName.trim(), editGroupId),
          phone: editPhone.trim() || null,
          address: editAddress.trim() || null,
          groupId: editGroupId,
          gstin: editGstin.trim() || null,
          pan: editPan.trim() || null,
          openingBalance: parseFloat(editOpeningBal) || 0,
          openingBalanceType: editOpeningType,
          status: editStatus,
          useInOtherCompanies: editUseOtherCompanies,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to update ledger');
      }

      setShowEditModal(false);
      showToast('Ledger updated successfully!', 'success');
      fetchLedgers();
    } catch (err: any) {
      setEditErrorMsg(err.message);
    } finally {
      setEditSaving(false);
    }
  };

  // Quick Create Group
  const handleCreateQuickGroup = async () => {
    if (!quickGroupName.trim()) return;
    try {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: quickGroupName }),
      });
      if (res.ok) {
        const newGrp = await res.json();
        setGroups((prev) => [...prev, newGrp]);
        setSelectedGroupId(newGrp.id);
        setQuickGroupName('');
        setShowQuickGroupModal(false);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Export to Excel
  const handleExportExcel = () => {
    const dataToExport = ledgers.map((l) => ({
      'Ledger Name': l.name,
      'Group Name': l.group?.name || '',
      GSTIN: l.gstin || '',
      PAN: l.pan || '',
      'Opening Balance': `₹${l.openingBalance.toFixed(2)} ${l.openingBalanceType}`,
      'Closing Balance': `₹${l.closingBalance.toFixed(2)} ${l.closingBalanceType}`,
      Status: l.status ? 'Active' : 'Inactive',
    }));
    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Ledgers');
    XLSX.writeFile(workbook, `Ledgers_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // Filter logic
  const filteredLedgers = ledgers.filter((l) => {
    const matchGlobal =
      !searchGlobal ||
      l.name.toLowerCase().includes(searchGlobal.toLowerCase()) ||
      (l.group?.name || '').toLowerCase().includes(searchGlobal.toLowerCase()) ||
      (l.gstin || '').toLowerCase().includes(searchGlobal.toLowerCase());

    const matchStatus =
      statusFilter === 'All'
        ? true
        : statusFilter === 'Active'
        ? l.status === true
        : l.status === false;

    const matchGroup =
      groupFilter === 'All' ? true : l.group?.name === groupFilter;

    const matchColName = l.name.toLowerCase().includes(nameFilter.toLowerCase());
    const matchColGroup = (l.group?.name || '')
      .toLowerCase()
      .includes(groupColFilter.toLowerCase());
    const matchColGstin = (l.gstin || '')
      .toLowerCase()
      .includes(gstinFilter.toLowerCase());
    const matchColPan = (l.pan || '').toLowerCase().includes(panFilter.toLowerCase());

    return (
      matchGlobal &&
      matchStatus &&
      matchGroup &&
      matchColName &&
      matchColGroup &&
      matchColGstin &&
      matchColPan
    );
  });

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(filteredLedgers.map((l) => l.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="ledgers-register p-3 lg:p-4 space-y-3">
      <h1 className="text-lg font-bold text-zinc-900 lg:hidden print:hidden">Ledgers</h1>
      {/* Top Filter & Buttons Bar (Matching Screenshot 3) */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-t-md shadow-xs border border-zinc-200">
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 lg:w-auto [&_select]:max-w-full [&_select]:max-lg:min-h-11">
          {/* Global Search Input */}
          <div className="relative w-full lg:w-auto">
            <Search className="absolute left-2.5 top-2 text-zinc-400" size={14} />
            <input
              type="text"
              aria-label="Search ledgers"
              placeholder="Search ledgers"
              value={searchGlobal}
              onChange={(e) => setSearchGlobal(e.target.value)}
              className="w-full min-h-11 lg:min-h-0 lg:w-48 pl-8 pr-3 py-1 text-base lg:text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] bg-zinc-50"
            />
          </div>

          {/* Status Dropdown */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
          >
            <option value="All">Status: All</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>

          {/* Group Dropdown */}
          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
          >
            <option value="All">Group: All</option>
            {groups.map((g) => (
              <option key={g.id} value={g.name}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 [&_button]:max-lg:min-h-11">
          {/* Excel Import */}
          <button className="flex items-center gap-1 px-3 py-1 bg-[#10b981] hover:bg-[#059669] text-white rounded text-xs font-semibold shadow-xs">
            <FileSpreadsheet size={13} />
            <span>Excel Import</span>
          </button>

          {/* Excel Export */}
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-1 px-3 py-1 bg-[#ea580c] hover:bg-[#c2410c] text-white rounded text-xs font-semibold shadow-xs"
          >
            <Download size={13} />
            <span>Excel Export</span>
          </button>

          {/* Ledger + Button */}
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-1 px-3 py-1 bg-[#420f48] hover:bg-[#53145a] text-white rounded text-xs font-semibold shadow-xs"
          >
            <span>Ledger</span> <Plus size={13} />
          </button>
        </div>
      </div>

      {/* Main Ledgers Table */}
      <div className="bg-white border border-zinc-200 rounded-b-md shadow-xs overflow-hidden">
        <ul className="divide-y divide-zinc-200 lg:hidden print:hidden" aria-label="Ledger accounts">
          {loading || filteredLedgers.length === 0 ? (
            <li className="p-6 text-center text-sm text-zinc-500">{loading ? 'Loading ledgers…' : 'No ledgers found.'}</li>
          ) : filteredLedgers.map((item) => (
            <li key={item.id} className="p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="break-words text-sm font-bold text-zinc-900">{item.name}</h2>
                  <p className="mt-1 text-xs text-zinc-600">{item.group?.name}{item.status ? '' : ' · Inactive'}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs text-zinc-600">Closing balance</p>
                  <p className="text-sm font-semibold">₹{item.closingBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })} {item.closingBalanceType}</p>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
                <button type="button" onClick={() => handleViewStatement(item)} className="min-h-11 rounded-lg bg-purple-50 px-3 text-[#420f48]">
                  Statement
                </button>
                <button type="button" onClick={() => handleOpenEditModal(item)} className="min-h-11 px-3 text-[#420f48]">Edit</button>
                <button type="button" onClick={() => handleDeleteLedger(item.id)} className="ml-auto grid size-11 place-items-center rounded-lg text-rose-700" aria-label={`Delete ${item.name}`}>
                  <Trash2 size={17} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full text-left text-xs border-collapse min-w-[900px]">
            <thead>
              {/* Table Headers */}
              <tr className="bg-[#420f48] text-white font-semibold">
                <th className="py-2 px-2 text-center w-10 border-r border-[#521559]">
                  <input
                    type="checkbox"
                    checked={
                      filteredLedgers.length > 0 &&
                      selectedIds.length === filteredLedgers.length
                    }
                    onChange={(e) => handleSelectAll(e.target.checked)}
                    className="rounded text-[#420f48] focus:ring-0 cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-3 border-r border-[#521559]">
                  <div className="flex items-center justify-between">
                    <span>Ledger Name</span>
                    <span className="text-[10px] opacity-70">▲▼</span>
                  </div>
                </th>
                <th className="py-2.5 px-3 border-r border-[#521559]">
                  <div className="flex items-center justify-between">
                    <span>Group Name</span>
                    <span className="text-[10px] opacity-70">▲▼</span>
                  </div>
                </th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">
                  <span>Total Billed</span>
                </th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">
                  <span>Total Paid</span>
                </th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">
                  <span>Opening Bal</span>
                </th>
                <th className="py-2.5 px-3 text-right border-r border-[#521559]">
                  <span>Closing Balance (Due)</span>
                </th>
                <th className="py-2.5 px-2 text-center border-r border-[#521559] w-14">
                  Status
                </th>
                <th className="py-2.5 px-2 text-center w-28">Action</th>
              </tr>

              {/* Filter Inputs Row */}
              <tr className="bg-zinc-100 border-b border-zinc-200">
                <th className="p-1 border-r border-zinc-200"></th>
                <th className="p-1 border-r border-zinc-200 font-normal">
                  <input
                    type="text"
                    placeholder="Search name"
                    value={nameFilter}
                    onChange={(e) => setNameFilter(e.target.value)}
                    className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
                  />
                </th>
                <th className="p-1 border-r border-zinc-200 font-normal">
                  <input
                    type="text"
                    placeholder="Search group"
                    value={groupColFilter}
                    onChange={(e) => setGroupColFilter(e.target.value)}
                    className="w-full px-2 py-1 text-[11px] border border-zinc-300 rounded bg-white focus:outline-none focus:border-[#420f48]"
                  />
                </th>
                <th className="p-1 border-r border-zinc-200"></th>
                <th className="p-1 border-r border-zinc-200"></th>
                <th className="p-1 border-r border-zinc-200"></th>
                <th className="p-1 border-r border-zinc-200"></th>
                <th className="p-1 border-r border-zinc-200"></th>
                <th className="p-1"></th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-zinc-500">
                    Loading ledgers...
                  </td>
                </tr>
              ) : filteredLedgers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-zinc-500">
                    No ledgers found.
                  </td>
                </tr>
              ) : (
                filteredLedgers.map((item, idx) => (
                  <tr
                    key={item.id}
                    onClick={() => handleViewStatement(item)}
                    className={`border-b border-zinc-200 hover:bg-purple-50/60 cursor-pointer transition-colors ${
                      idx % 2 === 0 ? 'bg-white' : 'bg-[#fafafa]'
                    }`}
                  >
                    {/* Checkbox */}
                    <td
                      className="py-2 px-2 text-center border-r border-zinc-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(item.id)}
                        onChange={() => handleSelectOne(item.id)}
                        className="rounded text-[#420f48] focus:ring-0 cursor-pointer"
                      />
                    </td>

                    {/* Ledger Name */}
                    <td className="py-2 px-3 font-semibold text-zinc-800 border-r border-zinc-100">
                      <div className="flex items-center justify-between">
                        <span>{item.name}</span>
                        {item.invoiceCount !== undefined && item.invoiceCount > 0 && (
                          <span className="text-[10px] text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded font-normal border border-purple-100">
                            {item.invoiceCount} {item.invoiceCount === 1 ? 'bill' : 'bills'}
                          </span>
                        )}
                      </div>
                      {item.phone && (
                        <div className="text-[11px] text-emerald-700 font-mono flex items-center gap-1 font-normal mt-0.5">
                          <span>📞 +91 {item.phone}</span>
                        </div>
                      )}
                    </td>

                    {/* Group Name */}
                    <td className="py-2 px-3 text-zinc-600 border-r border-zinc-100">
                      {item.group?.name || '-'}
                    </td>

                    {/* Total Billed */}
                    <td className="py-2 px-3 text-right font-mono font-medium text-zinc-800 border-r border-zinc-100">
                      ₹{Number(item.totalBilled || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>

                    {/* Total Paid */}
                    <td className="py-2 px-3 text-right font-mono font-medium text-emerald-700 border-r border-zinc-100">
                      ₹{Number(item.totalPaid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>

                    {/* Opening Balance */}
                    <td className="py-2 px-3 text-right text-zinc-600 border-r border-zinc-100 font-mono text-[11px]">
                      ₹{item.openingBalance.toFixed(2)} {item.openingBalanceType}
                    </td>

                    {/* Closing Balance / Due */}
                    <td className="py-2 px-3 text-right border-r border-zinc-100 font-mono font-bold">
                      <span className={item.closingBalance === 0 ? 'text-zinc-500' : item.closingBalanceType === 'Dr' ? 'text-amber-700' : 'text-emerald-700'}>
                        ₹{item.closingBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })} {item.closingBalanceType}
                      </span>
                    </td>

                    {/* Status Switch (Purple toggle matching screenshot) */}
                    <td
                      className="py-2 px-2 text-center border-r border-zinc-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => toggleStatus(item.id, item.status)}
                        className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors mx-auto ${
                          item.status ? 'bg-[#420f48]' : 'bg-zinc-300'
                        }`}
                      >
                        <div
                          className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                            item.status ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </td>

                    {/* Action Icons */}
                    <td
                      className="py-2 px-2 text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-center gap-1.5 text-zinc-500">
                        <button
                          type="button"
                          onClick={() => handleViewStatement(item)}
                          title="View Client Statement & Balances"
                          className="hover:text-purple-700 p-1 rounded hover:bg-zinc-100 text-purple-800"
                        >
                          <Eye size={13} />
                        </button>
                        <a
                          href={`/api/ledgers/${item.id}/pdf`}
                          download={`${item.name.replace(/\s+/g, '_')}_Statement.pdf`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Download Statement PDF"
                          className="hover:text-rose-600 p-1 rounded hover:bg-zinc-100 text-zinc-500 transition-colors"
                        >
                          <Download size={13} />
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            handleViewStatement(item);
                            setShowStatementWhatsAppModal(true);
                          }}
                          title="Send Balance Statement on WhatsApp"
                          className="hover:text-emerald-600 p-1 rounded hover:bg-zinc-100 text-zinc-500"
                        >
                          <MessageCircle size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(item)}
                          title="Edit Ledger Details"
                          className="hover:text-[#420f48] p-1 rounded hover:bg-zinc-100"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          onClick={() => handleDeleteLedger(item.id)}
                          title="Delete"
                          className="hover:text-red-600 p-1 rounded hover:bg-zinc-100"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Ledger Modal (Replicating Screenshot 4) */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-2xl w-full max-w-2xl overflow-hidden border border-zinc-200 animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200">
              <h3 className="font-bold text-base text-[#420f48]">Add Ledger</h3>
              <div className="flex items-center gap-3 text-zinc-400">
                <button
                  type="button"
                  title="Ledger Settings"
                  className="hover:text-zinc-700"
                >
                  <Settings size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="hover:text-zinc-700"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleCreateLedger} className="p-6 space-y-5">
              {errorMsg && (
                <div className="p-2.5 text-xs text-red-600 bg-red-50 rounded border border-red-200">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Ledger Name with 100 character counter */}
                <div>
                  <div className="relative">
                    <label className="text-[11px] font-semibold text-[#420f48] block mb-1">
                      Ledger Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={ledgerName}
                      onChange={(e) => setLedgerName(formatLedgerName(e.target.value, selectedGroupId))}
                      placeholder="e.g. Century Ply Supplier"
                      className="w-full px-3 py-2 text-xs border border-purple-300 rounded focus:outline-none focus:border-[#420f48] focus:ring-1 focus:ring-[#420f48]"
                      autoFocus
                    />
                    <span className="absolute right-2 bottom-2 text-[10px] text-zinc-400 pointer-events-none">
                      {100 - ledgerName.length}
                    </span>
                  </div>
                </div>

                {/* Group Dropdown with '+' Quick Add Button */}
                <div>
                  <label className="text-[11px] font-semibold text-[#420f48] block mb-1">
                    Group <span className="text-red-500">*</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <select
                      value={selectedGroupId}
                      onChange={(e) => setSelectedGroupId(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] bg-white"
                    >
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowQuickGroupModal(true)}
                      title="Add New Group"
                      className="p-2 border border-zinc-300 rounded hover:bg-zinc-100 text-[#420f48] shrink-0"
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Additional optional fields: GSTIN & PAN */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    GSTIN
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    placeholder="24AAAAA0000A1Z5"
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    PAN
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    value={pan}
                    onChange={(e) => setPan(e.target.value.toUpperCase())}
                    placeholder="ABCDE1234F"
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                  />
                </div>
              </div>

              {/* Phone & Address */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Phone / WhatsApp Number
                  </label>
                  <div className="relative flex items-center">
                    <div className="absolute left-2.5 text-xs text-zinc-500 font-bold border-r border-zinc-300 pr-2 select-none">
                      🇮🇳 +91
                    </div>
                    <input
                      type="tel"
                      value={ledgerPhone}
                      onChange={(e) => setLedgerPhone(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="w-full pl-18 pr-3 py-1.5 text-xs font-mono border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Address
                  </label>
                  <input
                    type="text"
                    value={ledgerAddress}
                    onChange={(e) => setLedgerAddress(e.target.value)}
                    placeholder="Enter full address"
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                  />
                </div>
              </div>

              {/* Opening Balance */}
              <div className="grid grid-cols-2 gap-3 max-w-xs">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Opening Balance (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={openingBalance}
                    onChange={(e) => setOpeningBalance(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Type
                  </label>
                  <select
                    value={openingType}
                    onChange={(e) => setOpeningType(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] bg-white"
                  >
                    <option value="Dr">Dr (Debit)</option>
                    <option value="Cr">Cr (Credit)</option>
                  </select>
                </div>
              </div>

              {/* Use in Other Companies Checkbox */}
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="useOther"
                  checked={useOtherCompanies}
                  onChange={(e) => setUseOtherCompanies(e.target.checked)}
                  className="rounded text-[#420f48] focus:ring-0 cursor-pointer"
                />
                <label
                  htmlFor="useOther"
                  className="text-xs text-zinc-700 cursor-pointer select-none"
                >
                  Use In Other Companies
                </label>
              </div>

              {/* Save Button */}
              <div className="pt-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold text-xs shadow-xs disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Ledger Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-3 sm:p-4 print:hidden">
          <form role="dialog" aria-modal="true" aria-labelledby="edit-ledger-title" onSubmit={handleUpdateLedger}
            onKeyDown={(e) => { if (e.key === 'Escape' && !editSaving) setShowEditModal(false); }}
            className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-2xl">
            {/* Modal Header */}
            <div className="flex shrink-0 items-center justify-between px-5 py-3.5 border-b border-zinc-200 bg-purple-50/50">
              <div className="flex items-center gap-2">
                <Edit3 size={17} className="text-[#420f48]" />
                <h3 id="edit-ledger-title" className="font-bold text-base text-[#420f48]">Edit Ledger</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                aria-label="Close edit ledger"
                disabled={editSaving}
                className="hover:text-zinc-700 text-zinc-400 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body */}
            <fieldset disabled={editSaving} className="min-h-0 overflow-y-auto p-5 space-y-4">
              {editErrorMsg && (
                <div role="alert" className="p-2.5 text-xs text-red-600 bg-red-50 rounded border border-red-200">
                  {editErrorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="edit-ledger-name" className="text-[11px] font-semibold text-[#420f48] block mb-1">
                    Ledger Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="edit-ledger-name"
                    type="text"
                    required
                    maxLength={100}
                    value={editName}
                    onChange={(e) => setEditName(formatLedgerName(e.target.value, editGroupId))}
                    placeholder="Ledger Name"
                    className="w-full px-3 py-2 text-xs border border-purple-300 rounded focus:outline-none focus:border-[#420f48] focus:ring-1 focus:ring-[#420f48]"
                    autoFocus
                  />
                </div>

                <div>
                  <label htmlFor="edit-ledger-group" className="text-[11px] font-semibold text-[#420f48] block mb-1">
                    Group <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="edit-ledger-group"
                    required
                    value={editGroupId}
                    onChange={(e) => setEditGroupId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] bg-white"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Phone & Address */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="edit-ledger-phone" className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Phone / WhatsApp Number
                  </label>
                  <div className="relative flex items-center">
                    <div className="absolute left-2.5 text-xs text-zinc-500 font-bold border-r border-zinc-300 pr-2 select-none">
                      🇮🇳 +91
                    </div>
                    <input
                      id="edit-ledger-phone"
                      type="tel"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="w-full pl-18 pr-3 py-1.5 text-xs font-mono border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="edit-ledger-address" className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Billing / Full Address
                  </label>
                  <input
                    id="edit-ledger-address"
                    type="text"
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    placeholder="Enter full address"
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                  />
                </div>
              </div>

              {/* GSTIN & PAN */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="edit-ledger-gstin" className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    GSTIN
                  </label>
                  <input
                    id="edit-ledger-gstin"
                    type="text"
                    maxLength={15}
                    value={editGstin}
                    onChange={(e) => setEditGstin(e.target.value.toUpperCase())}
                    placeholder="24AAAAA0000A1Z5"
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                  />
                </div>
                <div>
                  <label htmlFor="edit-ledger-pan" className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    PAN
                  </label>
                  <input
                    id="edit-ledger-pan"
                    type="text"
                    maxLength={10}
                    value={editPan}
                    onChange={(e) => setEditPan(e.target.value.toUpperCase())}
                    placeholder="ABCDE1234F"
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                  />
                </div>
              </div>

              {/* Opening Balance */}
              <div className="grid grid-cols-2 gap-3 max-w-xs">
                <div>
                  <label htmlFor="edit-ledger-opening" className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Opening Balance (₹)
                  </label>
                  <input
                    id="edit-ledger-opening"
                    type="number"
                    step="0.01"
                    value={editOpeningBal}
                    onChange={(e) => setEditOpeningBal(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                  />
                </div>
                <div>
                  <label htmlFor="edit-ledger-balance-type" className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Balance Type
                  </label>
                  <select
                    id="edit-ledger-balance-type"
                    value={editOpeningType}
                    onChange={(e) => setEditOpeningType(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] bg-white"
                  >
                    <option value="Dr">Dr (Debit)</option>
                    <option value="Cr">Cr (Credit)</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-zinc-700">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={editStatus} onChange={(e) => setEditStatus(e.target.checked)} />
                  Active ledger
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={editUseOtherCompanies} onChange={(e) => setEditUseOtherCompanies(e.target.checked)} />
                  Use in other companies
                </label>
              </div>
            </fieldset>

            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-zinc-200 px-5 py-3">
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                disabled={editSaving}
                className="px-4 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editSaving}
                className="px-6 py-2 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold text-xs shadow-xs disabled:opacity-50 cursor-pointer"
              >
                {editSaving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Add Group Submodal */}
      {showQuickGroupModal && (
        <div className="fixed inset-0 z-60 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-sm p-4 space-y-3 border border-zinc-200">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-xs text-[#420f48]">Add New Group</h4>
              <button
                onClick={() => setShowQuickGroupModal(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X size={16} />
              </button>
            </div>
            <input
              type="text"
              placeholder="Group name"
              value={quickGroupName}
              onChange={(e) => setQuickGroupName(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
              autoFocus
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowQuickGroupModal(false)}
                className="px-3 py-1 text-xs border rounded text-zinc-600 hover:bg-zinc-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateQuickGroup}
                className="px-4 py-1 text-xs bg-[#420f48] hover:bg-[#52135a] text-white rounded font-medium"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CLIENT STATEMENT MODAL */}
      {statementData && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-5 overflow-y-auto print:p-0 print:m-0 print:static print:bg-white print:overflow-visible print:block print:w-full print:h-auto print:border-none print:shadow-none">
          {/* Print Stylesheet for clean A4 high-contrast ledger statement */}
          <style>{`
            @media print {
              @page {
                size: A4 portrait;
                margin: 8mm 6mm;
              }
              html, body {
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                color: #000000 !important;
                height: auto !important;
                overflow: visible !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              .print-no-display,
              .no-print,
              header,
              aside,
              nav {
                display: none !important;
              }
              .print-ledger-wrapper {
                position: static !important;
                width: 100% !important;
                max-width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
                border: none !important;
                box-shadow: none !important;
                background: #ffffff !important;
                display: block !important;
                overflow: visible !important;
              }
              .print-statement-table {
                width: 100% !important;
                border-collapse: collapse !important;
                page-break-inside: auto !important;
              }
              .print-statement-table tr {
                page-break-inside: avoid !important;
                page-break-after: auto !important;
              }
              .print-statement-table th,
              .print-statement-table td {
                border: 1px solid #000000 !important;
                padding: 5px 6px !important;
                font-size: 10px !important;
                color: #000000 !important;
              }
              .print-statement-table th {
                background-color: #f0f0f0 !important;
                font-weight: bold !important;
              }
              .print-statement-table tfoot td {
                background-color: #f8f8f8 !important;
                font-weight: bold !important;
                border-top: 2px solid #000000 !important;
              }
            }
          `}</style>

          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl border border-zinc-200 overflow-hidden my-auto print:my-0 print:border-none print:shadow-none print-ledger-wrapper flex flex-col max-h-[92vh] print:max-h-none print:h-auto animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header (Hidden on Print) */}
            <div className="bg-[#420f48] text-white px-5 py-3.5 flex flex-wrap gap-3 items-center justify-between shrink-0 print-no-display print:hidden">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 bg-white/10 rounded-lg">
                  <FileText size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold tracking-wide">
                    Client Statement: {statementData.client.name}
                  </h3>
                  <p className="text-[11px] text-purple-200">
                    Group: {statementData.client.groupName} &nbsp;|&nbsp; GSTIN: {statementData.client.gstin || 'Unregistered'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`/api/ledgers/${statementData.client.id}/pdf?includeBank=${includeStatementBankDetails}`}
                  download={`${statementData.client.name.replace(/\s+/g, '_')}_Statement.pdf`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                  title="Download Statement PDF"
                >
                  <Download size={13} />
                  <span>Download PDF</span>
                </a>
                <button
                  type="button"
                  onClick={() => setShowStatementWhatsAppModal(true)}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Send Statement via WhatsApp"
                >
                  <MessageCircle size={13} />
                  <span>WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportStatementExcel}
                  className="px-3 py-1 bg-white/10 hover:bg-white/20 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Export Statement to Excel"
                >
                  <Download size={13} />
                  <span>Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1 bg-white text-zinc-900 hover:bg-zinc-100 rounded text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Print Statement"
                >
                  <Printer size={13} />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStatementData(null)}
                  disabled={paymentSaving}
                  aria-label="Close statement"
                  className="text-white/80 hover:text-white p-1 rounded hover:bg-white/10 ml-1 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* SCREEN VIEW (Hidden on Print) */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1 print-no-display print:hidden">
              {paymentInvoice && (
                <form onSubmit={handleRecordPayment} aria-label="Record payment" className="space-y-3 rounded-lg border border-purple-200 bg-purple-50/50 p-4">
                  <div className="flex flex-wrap justify-between gap-2 text-sm">
                    <h4 className="font-bold text-[#420f48]">Record payment for invoice #{paymentInvoice.voucherNo}</h4>
                    <p className="text-xs text-zinc-700">Outstanding ₹{paymentInvoice.dueAmount?.toFixed(2)}</p>
                  </div>
                  {paymentError && <p role="alert" className="text-xs text-red-700">{paymentError}</p>}
                  <fieldset disabled={paymentSaving} className="grid min-w-0 grid-cols-1 gap-3 text-xs sm:grid-cols-2 md:grid-cols-4">
                    <label className="space-y-1 font-semibold">
                      Payment date
                      <input type="date" required value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className="block min-w-0 w-full rounded border border-zinc-300 bg-white px-2 py-1.5 font-normal" />
                    </label>
                    <label className="space-y-1 font-semibold">
                      Amount (₹)
                      <input type="number" autoFocus required min="0.01" max={paymentInvoice.dueAmount} step="0.01" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} className="block w-full rounded border border-zinc-300 bg-white px-2 py-1.5 font-normal" />
                    </label>
                    <label className="space-y-1 font-semibold">
                      Payment mode
                      <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)} className="block w-full rounded border border-zinc-300 bg-white px-2 py-1.5 font-normal">
                        {paymentModes.map((mode) => <option key={mode}>{mode}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1 font-semibold">
                      Reference (optional)
                      <input value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} maxLength={100} className="block w-full rounded border border-zinc-300 bg-white px-2 py-1.5 font-normal" />
                    </label>
                  </fieldset>
                  <div className="flex justify-end gap-2 text-xs font-semibold">
                    <button type="button" disabled={paymentSaving} onClick={() => setPaymentInvoice(null)} className="rounded px-3 py-1.5 text-zinc-700 hover:bg-zinc-200">Cancel</button>
                    <button type="submit" disabled={paymentSaving} className="rounded bg-[#420f48] px-3 py-1.5 text-white disabled:opacity-50">{paymentSaving ? 'Saving...' : 'Save payment'}</button>
                  </div>
                </form>
              )}
              {/* Summary KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {/* Total Billed */}
                <div className="bg-purple-50/70 border border-purple-200/80 rounded-xl p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-zinc-600">
                    <span className="text-[11px] font-semibold uppercase tracking-wider">Total Billed</span>
                    <DollarSign size={14} className="text-[#420f48]" />
                  </div>
                  <div className="text-lg font-mono font-bold text-zinc-900">
                    ₹{Number(statementData.summary.totalBilled || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-[10px] text-zinc-500 font-medium">
                    {statementData.summary.totalInvoices} {statementData.summary.totalInvoices === 1 ? 'sale invoice' : 'sale invoices'}
                  </div>
                </div>

                {/* Total Paid */}
                <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-zinc-600">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">Total Paid</span>
                    <CreditCard size={14} className="text-emerald-700" />
                  </div>
                  <div className="text-lg font-mono font-bold text-emerald-800">
                    ₹{Number(statementData.summary.totalPaid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-[10px] text-emerald-700 font-medium">
                    {statementData.summary.paidInvoicesCount} full, {statementData.summary.partialInvoicesCount} partial
                  </div>
                </div>

                {/* Net Balance Due */}
                <div className={`border rounded-xl p-3.5 space-y-1 ${
                  statementData.summary.netClosingBalance === 0
                    ? 'bg-zinc-50 border-zinc-200'
                    : 'bg-amber-50/70 border-amber-300'
                }`}>
                  <div className="flex items-center justify-between text-zinc-600">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-900">Net Due Balance</span>
                    <AlertCircle size={14} className="text-amber-700" />
                  </div>
                  <div className="text-lg font-mono font-bold text-amber-900">
                    ₹{Number(statementData.summary.netClosingBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}{' '}
                    <span className="text-xs font-sans font-bold">({statementData.summary.netClosingBalanceType})</span>
                  </div>
                  <div className="text-[10px] text-amber-800 font-medium">
                    {statementData.summary.netClosingBalance === 0 ? 'All cleared ✅' : 'Outstanding receivable'}
                  </div>
                </div>

                {/* Opening Balance */}
                <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-zinc-600">
                    <span className="text-[11px] font-semibold uppercase tracking-wider">Opening Bal</span>
                    <span className="text-[10px] bg-zinc-200 px-1.5 py-0.5 rounded font-mono font-bold">
                      {statementData.client.openingBalanceType}
                    </span>
                  </div>
                  <div className="text-lg font-mono font-bold text-zinc-800">
                    ₹{Number(statementData.client.openingBalance || 0).toFixed(2)}
                  </div>
                  <div className="text-[10px] text-zinc-500 font-medium">
                    Initial balance forward
                  </div>
                </div>
              </div>

              {/* Progress Collection Bar */}
              <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-3">
                <div className="flex items-center justify-between text-xs mb-1.5 font-semibold">
                  <span className="text-zinc-700">Payment Collection Status</span>
                  <span className="text-zinc-800 font-mono">
                    {statementData.summary.totalBilled > 0
                      ? `${Math.min(100, Math.round((statementData.summary.totalPaid / statementData.summary.totalBilled) * 100))}% Collected`
                      : '100% Cleared'}
                  </span>
                </div>
                <div className="w-full bg-zinc-200 rounded-full h-2.5 overflow-hidden flex">
                  <div
                    className="bg-emerald-600 h-2.5 transition-all duration-300"
                    style={{
                      width: `${
                        statementData.summary.totalBilled > 0
                          ? Math.min(100, (statementData.summary.totalPaid / statementData.summary.totalBilled) * 100)
                          : 100
                      }%`,
                    }}
                  />
                  <div
                    className="bg-amber-400 h-2.5 transition-all duration-300"
                    style={{
                      width: `${
                        statementData.summary.totalBilled > 0
                          ? Math.max(0, 100 - (statementData.summary.totalPaid / statementData.summary.totalBilled) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              {/* Transactions Ledger Table (Screen view) */}
              <div className="border border-zinc-200 rounded-lg overflow-hidden shadow-xs">
                <div className="px-4 py-2 bg-zinc-100 border-b border-zinc-200 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-700">
                    Transaction Statement & Receipts
                  </span>
                  <span className="text-[11px] text-zinc-500 font-mono">
                    {statementData.transactions.length} entries
                  </span>
                </div>
                <div className="overflow-x-auto max-h-[380px]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-zinc-200 text-zinc-700 font-bold border-b border-zinc-300">
                      <tr>
                        <th className="py-2 px-3 border-r border-zinc-300 w-24">Date</th>
                        <th className="py-2 px-3 border-r border-zinc-300 w-28">Invoice / Ref No</th>
                        <th className="py-2 px-3 border-r border-zinc-300">Particulars / Details</th>
                        <th className="py-2 px-3 border-r border-zinc-300 text-right w-28">Debit (Billed)</th>
                        <th className="py-2 px-3 border-r border-zinc-300 text-right w-28">Credit (Paid)</th>
                        <th className="py-2 px-3 text-right w-32">Running Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {statementData.transactions.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-zinc-400">
                            No transactions found for this client.
                          </td>
                        </tr>
                      ) : (
                        statementData.transactions.map((t, i) => (
                          <tr
                            key={t.id || i}
                            className={`hover:bg-purple-50/30 transition-colors ${
                              t.type === 'Payment Received' ? 'bg-emerald-50/20' : i % 2 === 0 ? 'bg-white' : 'bg-zinc-50/50'
                            }`}
                          >
                            <td className="py-2 px-3 text-zinc-600 font-mono text-[11px] border-r border-zinc-200">
                              {t.date}
                            </td>
                            <td className="py-2 px-3 font-mono text-zinc-800 font-medium border-r border-zinc-200">
                              {t.voucherNo}
                            </td>
                            <td className="py-2 px-3 border-r border-zinc-200">
                              <div className="font-semibold text-zinc-800 flex items-center gap-1.5">
                                <span>{t.type}</span>
                                {t.paymentMode && t.paymentMode !== '—' && (
                                  <span className="text-[10px] font-normal px-1.5 py-0.2 rounded bg-zinc-100 text-zinc-600 border border-zinc-200">
                                    {t.paymentMode}
                                  </span>
                                )}
                              </div>
                              {t.note && (
                                <div className="text-[10.5px] text-zinc-500 font-mono">
                                  {t.note}
                                </div>
                              )}
                              {t.type === 'Sale Invoice' && (t.dueAmount ?? 0) > 0 && (
                                <button type="button" disabled={!!paymentInvoice || loadingStatement || paymentSaving} onClick={() => openPaymentForm(t)} className="mt-1 text-[11px] font-semibold text-[#420f48] underline disabled:opacity-50">
                                  Record payment
                                </button>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-zinc-900 border-r border-zinc-200">
                              {t.debit > 0
                                ? `₹${Number(t.debit).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                                : '—'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-emerald-700 font-semibold border-r border-zinc-200">
                              {t.credit > 0
                                ? `₹${Number(t.credit).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                                : '—'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-zinc-900">
                              ₹{Number(t.runningBalance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}{' '}
                              <span className="text-[10px] font-normal text-zinc-500">{t.runningBalanceType}</span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot className="sticky bottom-0 bg-purple-50 font-bold text-zinc-900 border-t-2 border-[#420f48]">
                      <tr>
                        <td colSpan={3} className="py-2 px-3 text-right uppercase text-[11px] tracking-wider text-[#420f48]">
                          Grand Total:
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-[#420f48] border-r border-purple-200">
                          ₹{Number(statementData.summary.totalBilled).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-emerald-700 border-r border-purple-200">
                          ₹{Number(statementData.summary.totalPaid).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-[#420f48] text-xs">
                          ₹{Number(statementData.summary.netClosingBalance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}{' '}
                          <span className="text-[10px]">{statementData.summary.netClosingBalanceType}</span>
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>

            {/* PRINT-ONLY FORMAL A4 DOCUMENT (Visible ONLY when printing or PDF save) */}
            <div className="hidden print:block p-4 space-y-3 bg-white text-black text-xs leading-tight font-sans">
              {/* 1. Formal Company Header */}
              <div className="text-center border-b-2 border-black pb-2 space-y-0.5">
                <h1 className="text-xl font-black uppercase tracking-wider">SHRI SHARDA TRADERS</h1>
                <p className="text-[11px] text-zinc-800">
                  Wholesale & Retail Timber, Commercial Plywood, Hardware, Laminates & Screws
                </p>
                <p className="text-[11px] text-zinc-800">
                  Opp. Agrawal Bhavan, Station Road, Nandurbar - 425412 (M.S.) | Phone: 9372722722 / 9270702121
                </p>
                <div className="pt-1">
                  <span className="inline-block border border-black px-4 py-0.5 font-bold uppercase tracking-widest text-[12px] bg-zinc-100">
                    CLIENT ACCOUNT STATEMENT
                  </span>
                </div>
              </div>

              {/* 2. Client & Statement Meta Grid */}
              <div className="border border-black p-2.5 grid grid-cols-2 gap-2 text-xs bg-zinc-50/50">
                <div className="space-y-1">
                  <p><span className="font-bold">Client / Party Name:</span> <span className="text-sm font-black">{statementData.client.name}</span></p>
                  <p><span className="font-bold">Account Group:</span> {statementData.client.groupName}</p>
                  <p><span className="font-bold">GSTIN:</span> {statementData.client.gstin || 'Unregistered'}</p>
                </div>
                <div className="text-right space-y-1">
                  <p><span className="font-bold">Statement Date:</span> {new Date().toLocaleDateString('en-IN')}</p>
                  <p><span className="font-bold">Opening Balance:</span> ₹{Number(statementData.client.openingBalance || 0).toFixed(2)} {statementData.client.openingBalanceType}</p>
                  <p><span className="font-bold">Closing Outstanding:</span> <span className="font-bold font-mono text-sm">₹{Number(statementData.summary.netClosingBalance || 0).toFixed(2)} {statementData.summary.netClosingBalanceType}</span></p>
                </div>
              </div>

              {/* 3. Official Printable Statement Table (Invoice Number, Date, Amount) */}
              <table className="print-statement-table w-full text-left border border-black border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-100 font-bold border-b border-black">
                    <th className="py-1.5 px-2 border-r border-black w-24">Date</th>
                    <th className="py-1.5 px-2 border-r border-black w-28">Invoice / Ref No</th>
                    <th className="py-1.5 px-2 border-r border-black">Particulars / Details</th>
                    <th className="py-1.5 px-2 border-r border-black text-right w-24">Debit (Billed)</th>
                    <th className="py-1.5 px-2 border-r border-black text-right w-24">Credit (Paid)</th>
                    <th className="py-1.5 px-2 text-right w-28">Balance (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {statementData.transactions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-zinc-500">
                        No transactions recorded for this account.
                      </td>
                    </tr>
                  ) : (
                    statementData.transactions.map((t: any, idx: number) => (
                      <tr key={idx} className="border-b border-black">
                        <td className="py-1 px-2 border-r border-black font-mono">{t.date}</td>
                        <td className="py-1 px-2 border-r border-black font-mono font-bold">{t.voucherNo}</td>
                        <td className="py-1 px-2 border-r border-black">
                          {t.type} {t.paymentMode && t.paymentMode !== '—' ? `[${t.paymentMode}]` : ''} {t.note ? `- ${t.note}` : ''}
                        </td>
                        <td className="py-1 px-2 border-r border-black text-right font-mono">
                          {t.debit > 0 ? `₹${Number(t.debit).toFixed(2)}` : '—'}
                        </td>
                        <td className="py-1 px-2 border-r border-black text-right font-mono font-semibold">
                          {t.credit > 0 ? `₹${Number(t.credit).toFixed(2)}` : '—'}
                        </td>
                        <td className="py-1 px-2 text-right font-mono font-bold">
                          ₹{Number(t.runningBalance).toFixed(2)} {t.runningBalanceType}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-zinc-100 font-bold border-t-2 border-black">
                    <td colSpan={3} className="py-1.5 px-2 text-right uppercase">
                      Grand Totals:
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono border-r border-black">
                      ₹{Number(statementData.summary.totalBilled).toFixed(2)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono border-r border-black">
                      ₹{Number(statementData.summary.totalPaid).toFixed(2)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono font-bold">
                      ₹{Number(statementData.summary.netClosingBalance).toFixed(2)} {statementData.summary.netClosingBalanceType}
                    </td>
                  </tr>
                </tfoot>
              </table>

              {/* 4. Payment Bank & UPI Details Box + Authorized Signatory */}
              <div className={`border border-black p-2.5 grid ${includeStatementBankDetails ? 'grid-cols-2' : 'grid-cols-1'} gap-4 text-xs mt-3`}>
                {includeStatementBankDetails && <div className="space-y-0.5">
                  <p className="font-bold underline mb-1">Bank Details for Payment (RTGS / NEFT / UPI):</p>
                  <p><span className="font-semibold">Bank:</span> HDFC Bank Ltd. | <span className="font-semibold">Branch:</span> Nandurbar</p>
                  <p><span className="font-semibold">Account Number:</span> 50200084930219</p>
                  <p><span className="font-semibold">IFSC Code:</span> HDFC0000214</p>
                  <p><span className="font-semibold">UPI ID:</span> 9372722722@upi</p>
                </div>}
                <div className="text-right flex flex-col justify-between pt-1">
                  <p className="font-bold">For SHRI SHARDA TRADERS</p>
                  <div className="pt-8">
                    <p className="text-[11px] text-zinc-700 font-medium">[ Authorised Signatory ]</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer (Hidden on Print) */}
            <div className="bg-zinc-100 px-5 py-3 border-t border-zinc-200 flex flex-wrap gap-2 items-center justify-between shrink-0 print-no-display print:hidden">
              <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700">
                <input type="checkbox" checked={includeStatementBankDetails} onChange={(e) => setIncludeStatementBankDetails(e.target.checked)} className="accent-[#420f48]" />
                Include bank details in print and PDF
              </label>
              <button
                type="button"
                onClick={() => setStatementData(null)}
                disabled={paymentSaving}
                className="px-5 py-1.5 bg-zinc-800 hover:bg-zinc-900 text-white rounded text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WHATSAPP STATEMENT SENDER MODAL */}
      {showStatementWhatsAppModal && statementData && (
        <div className="fixed inset-0 z-60 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden border border-zinc-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-emerald-600 px-5 py-3.5 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageCircle size={18} />
                <h3 className="text-sm font-bold">Send Statement via WhatsApp</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowStatementWhatsAppModal(false)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                  Client WhatsApp Number
                </label>
                <div className="relative flex items-center">
                  <div className="absolute left-3 flex items-center gap-1 text-xs font-bold text-zinc-600 select-none border-r border-zinc-300 pr-2">
                    <span>🇮🇳 +91</span>
                  </div>
                  <input
                    type="tel"
                    placeholder="Enter 10-digit mobile number"
                    value={statementWhatsAppPhone}
                    onChange={(e) => setStatementWhatsAppPhone(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSendStatementWhatsApp();
                      }
                    }}
                    autoFocus
                    className="w-full pl-20 pr-3 py-2 text-sm font-mono border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 bg-zinc-50/50"
                  />
                </div>
                <p className="text-[10px] text-zinc-500 mt-1">
                  Country code defaults to +91 (India).
                </p>
              </div>

              <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-3 text-xs space-y-1.5">
                <div className="flex justify-between font-bold text-zinc-800">
                  <span>Client:</span>
                  <span>{statementData.client.name}</span>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <span>Total Invoiced:</span>
                  <span className="font-mono">
                    ₹{Number(statementData.summary.totalBilled).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>Total Amount Paid:</span>
                  <span className="font-mono font-bold">
                    ₹{Number(statementData.summary.totalPaid).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-zinc-900 border-t border-zinc-200 pt-1">
                  <span>Outstanding Balance:</span>
                  <span className="font-mono text-amber-700">
                    ₹{Number(statementData.summary.netClosingBalance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}{' '}
                    {statementData.summary.netClosingBalanceType}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-zinc-50 px-5 py-3 border-t border-zinc-200 flex items-center justify-between gap-2">
              <a
                href={`/api/ledgers/${statementData.client.id}/pdf`}
                download={`${statementData.client.name.replace(/\s+/g, '_')}_Statement.pdf`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50 border border-rose-300 rounded-lg flex items-center gap-1.5 transition-colors"
                title="Download Statement PDF"
              >
                <Download size={14} />
                <span>Download PDF</span>
              </a>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowStatementWhatsAppModal(false)}
                  className="px-4 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-200 border border-zinc-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSendStatementWhatsApp}
                  className="px-5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <MessageCircle size={14} />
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
          className={`fixed bottom-6 right-6 z-60 px-4 py-3 rounded-lg shadow-xl border flex items-center gap-2.5 text-xs font-semibold animate-in fade-in slide-in-from-bottom-3 duration-200 ${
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
            className="ml-2 text-zinc-400 hover:text-zinc-600 cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
