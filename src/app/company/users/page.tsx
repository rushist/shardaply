'use client';

import React, { useState, useEffect } from 'react';
import {
  Users,
  UserPlus,
  ShieldCheck,
  Mail,
  Phone,
  X,
  Lock,
  User as UserIcon,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

interface UserRecord {
  id: string;
  name: string;
  username: string;
  email?: string | null;
  phone?: string | null;
  role: string;
  status: string;
  createdAt: string;
}

export default function UsersPage() {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);

  // Form states
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState('Billing Operator');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/users');
      const data = await res.json();
      if (Array.isArray(data)) {
        setUsers(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || !newPassword.trim()) {
      setModalError('Username and password are required.');
      return;
    }

    try {
      setSaving(true);
      setModalError('');
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim() || newUsername.trim(),
          username: newUsername.trim(),
          password: newPassword,
          role: newRole,
          email: newEmail.trim() || null,
          phone: newPhone.trim() || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create operator');
      }

      setShowAddModal(false);
      setNewName('');
      setNewUsername('');
      setNewPassword('');
      setNewRole('Billing Operator');
      setNewEmail('');
      setNewPhone('');
      setActionSuccess(`Operator @${data.username} created successfully!`);
      setTimeout(() => setActionSuccess(''), 4000);
      fetchUsers();
    } catch (err: any) {
      setModalError(err.message || 'Error creating user');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 max-w-5xl mx-auto space-y-4">
      {/* Header */}
      <div className="bg-white p-4 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-[#420f48] text-white">
            <Users size={20} />
          </div>
          <div>
            <h1 className="text-sm font-bold text-zinc-800">User Management &amp; Access Control</h1>
            <p className="text-xs text-zinc-500">
              Manage operators, credentials, and roles for billing and management
            </p>
          </div>
        </div>

        <button
          onClick={() => {
            setModalError('');
            setShowAddModal(true);
          }}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-[#420f48] hover:bg-[#52135a] text-white rounded text-xs font-semibold shadow-xs cursor-pointer"
        >
          <UserPlus size={13} />
          <span>Add Operator</span>
        </button>
      </div>

      {actionSuccess && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-md text-xs font-medium flex items-center gap-2">
          <CheckCircle2 size={16} />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* Users Table */}
      <div className="bg-white rounded-md border border-zinc-200 shadow-xs overflow-hidden">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-purple-50/60 border-b border-purple-100 text-zinc-700 font-semibold">
              <th className="p-3">User / Full Name</th>
              <th className="p-3">Username &amp; Role</th>
              <th className="p-3">Contact Details</th>
              <th className="p-3 text-center">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 text-zinc-600">
            {loading ? (
              <tr>
                <td colSpan={4} className="p-6 text-center text-zinc-400">
                  Loading users...
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-6 text-center text-zinc-400">
                  No users found.
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} className="hover:bg-zinc-50">
                  <td className="p-3">
                    <div className="font-bold text-zinc-800 text-[13px]">{u.name}</div>
                    <div className="text-[10px] text-zinc-400">ID: {u.id}</div>
                  </td>
                  <td className="p-3">
                    <div className="font-mono font-bold text-[#420f48]">@{u.username}</div>
                    <span className="inline-block mt-0.5 px-2 py-0.5 bg-purple-100 text-[#420f48] rounded text-[10px] font-semibold">
                      {u.role}
                    </span>
                  </td>
                  <td className="p-3 font-mono text-zinc-700">
                    <div>{u.phone || '—'}</div>
                    <div className="text-[11px] text-zinc-400 font-sans">{u.email || '—'}</div>
                  </td>
                  <td className="p-3 text-center">
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                      {u.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal: Add New Operator */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-zinc-200 w-full max-w-md overflow-hidden animate-in fade-in">
            <div className="flex items-center justify-between p-4 bg-[#420f48] text-white">
              <div className="flex items-center gap-2">
                <UserPlus size={16} />
                <span className="font-bold text-xs uppercase tracking-wider">
                  Add New ERP Operator
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-white/80 hover:text-white"
              >
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="p-5 space-y-3.5 text-xs">
              {modalError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded text-xs flex items-center gap-2">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="font-semibold text-zinc-700 block mb-1">
                  Full Name / Display Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Ramesh Patel"
                  required
                  className="w-full px-3 py-2 border border-zinc-300 rounded text-xs focus:outline-none focus:border-[#420f48]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-zinc-700 block mb-1">
                    Username (Login ID) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="e.g. ramesh"
                    required
                    className="w-full px-3 py-2 border border-zinc-300 rounded text-xs font-mono focus:outline-none focus:border-[#420f48]"
                  />
                </div>

                <div>
                  <label className="font-semibold text-zinc-700 block mb-1">
                    Password <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Password"
                    required
                    className="w-full px-3 py-2 border border-zinc-300 rounded text-xs font-mono focus:outline-none focus:border-[#420f48]"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-zinc-700 block mb-1">Role &amp; Permissions</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 rounded text-xs focus:outline-none focus:border-[#420f48]"
                >
                  <option value="Billing Operator">Billing Operator (Sales, Estimates, Items)</option>
                  <option value="Accountant">Accountant (Ledgers, Reports, GST)</option>
                  <option value="Inventory Manager">Inventory Manager (Purchases, Stocks)</option>
                  <option value="Super Admin">Super Admin (Full System Access)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-zinc-700 block mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="+91 9876543210"
                    className="w-full px-3 py-2 border border-zinc-300 rounded text-xs focus:outline-none focus:border-[#420f48]"
                  />
                </div>

                <div>
                  <label className="font-semibold text-zinc-700 block mb-1">Email</label>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="operator@sharda.com"
                    className="w-full px-3 py-2 border border-zinc-300 rounded text-xs focus:outline-none focus:border-[#420f48]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-200">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-1.5 border border-zinc-300 rounded text-xs font-semibold text-zinc-600 hover:bg-zinc-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 bg-[#420f48] hover:bg-[#52135a] text-white rounded text-xs font-semibold shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Create Operator'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
