'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { loginReturnUrl } from '@/lib/loginRedirect';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  Building2,
  ShieldCheck,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';

function LoginFormContent({ cloudMode }: { cloudMode: boolean }) {
  const searchParams = useSearchParams();
  const returnUrl = loginReturnUrl(searchParams.get('returnUrl'));

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(() => {
    const error = searchParams.get('error');
    if (error === 'invalid_credentials') return 'Invalid username or password.';
    if (error === 'inactive_account') return 'User account is deactivated. Contact Administrator.';
    if (error === 'login_failed') return 'Sign-in could not be completed. Please try again.';
    return '';
  });
  const [successMsg, setSuccessMsg] = useState('');

  // Auto-restore remembered username if saved previously
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
    if (cancelled) return;
    try {
      const savedUser = localStorage.getItem('erp_remembered_username');
      if (savedUser) {
        setUsername(savedUser);
      }
      const savedRemember = localStorage.getItem('erp_remember_pref');
      if (savedRemember !== null) {
        setRememberMe(savedRemember === 'true');
      }
    } catch {
      // Ignore localStorage issues
    }
    });
    return () => { cancelled = true; };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setErrorMsg('Please enter both username and password.');
      return;
    }

    try {
      setLoading(true);
      setErrorMsg('');
      setSuccessMsg('');

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password,
          rememberMe,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed');
      }

      // Persist or clean remembered username preference in client
      try {
        if (rememberMe) {
          localStorage.setItem('erp_remembered_username', username.trim());
          localStorage.setItem('erp_remember_pref', 'true');
        } else {
          localStorage.removeItem('erp_remembered_username');
          localStorage.setItem('erp_remember_pref', 'false');
        }
      } catch {}

      setSuccessMsg(`Welcome, ${data.user?.name || 'Administrator'}! Redirecting...`);

      window.location.replace(returnUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid credentials. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-zinc-200 overflow-hidden">
      {/* Top Banner Header */}
      <div className="bg-[#420f48] p-6 text-white text-center relative overflow-hidden">
        {/* Subtle decorative circles */}
        <div className="absolute -top-12 -right-12 w-32 h-32 bg-white/5 rounded-full pointer-events-none" />
        <div className="absolute -bottom-8 -left-8 w-24 h-24 bg-white/5 rounded-full pointer-events-none" />

        <div className="inline-flex items-center justify-center w-13 h-13 rounded-2xl bg-white/10 backdrop-blur-xs text-white mb-3 shadow-inner">
          <Building2 size={26} />
        </div>

        <h1 className="text-xl font-black uppercase tracking-wider">
          SHRI SHARDA TRADERS
        </h1>
        <p className="text-xs text-purple-200/90 mt-1 font-medium">
          Plywood &amp; Hardware Enterprise ERP
        </p>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-white/10 rounded-full text-[11px] font-medium text-purple-100 mt-2.5">
          <ShieldCheck size={13} className="text-emerald-300" />
          <span>Secure Operator Sign-In</span>
        </div>
      </div>

      {/* Login Form Body */}
      <div className="p-6 sm:p-8 space-y-5">
        {/* Error Alert */}
        {errorMsg && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs animate-in fade-in">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <div className="font-medium">{errorMsg}</div>
          </div>
        )}

        {/* Success Alert */}
        {successMsg && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs animate-in fade-in">
            <CheckCircle2 size={16} className="shrink-0" />
            <div className="font-semibold">{successMsg}</div>
          </div>
        )}

        <form action="/api/auth/login" method="post" onSubmit={handleLogin} className="space-y-4">
          <input type="hidden" name="returnUrl" value={returnUrl} />
          {/* Username / Email Field */}
          <div>
            <label className="text-xs font-bold text-zinc-700 block mb-1.5">
              Username or Email
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3.5 text-zinc-400">
                <User size={16} />
              </span>
              <input
                name="username"
                autoComplete="username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={cloudMode ? "Enter cloud username" : "Enter username"}
                required
                className="w-full h-11 pl-10 pr-3 text-base sm:text-xs bg-zinc-50 border border-zinc-300 rounded-lg text-zinc-900 focus:bg-white focus:outline-none focus:border-[#420f48] focus:ring-1 focus:ring-[#420f48] transition-all"
              />
            </div>
          </div>

          {/* Password Field */}
          <div>
            <label className="text-xs font-bold text-zinc-700 block mb-1.5">
              Password
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3.5 text-zinc-400">
                <Lock size={16} />
              </span>
              <input
                name="password"
                autoComplete="current-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                required
                className="w-full h-11 pl-10 pr-10 text-base sm:text-xs bg-zinc-50 border border-zinc-300 rounded-lg text-zinc-900 focus:bg-white focus:outline-none focus:border-[#420f48] focus:ring-1 focus:ring-[#420f48] transition-all font-mono"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 text-zinc-400 hover:text-zinc-600 cursor-pointer"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {/* Remember Me Toggle */}
          <div className="pt-1">
            <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-zinc-50 hover:bg-zinc-100/70 border border-zinc-200/80 cursor-pointer transition-colors select-none">
              <input
                name="rememberMe"
                value="true"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-[#420f48] rounded cursor-pointer"
              />
              <div className="text-xs">
                <span className="font-bold text-zinc-800 block">
                  Remember me
                </span>
                <span className="text-[11px] text-zinc-500">
                  {rememberMe ? (
                    <strong className="text-emerald-700 font-normal">
                      Stay signed in for up to 30 days on this device
                    </strong>
                  ) : (
                    <span>
                      Sign in for up to 12 hours
                    </span>
                  )}
                </span>
              </div>
            </label>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 bg-[#420f48] hover:bg-[#52135a] active:scale-[0.99] text-white font-bold text-xs rounded-lg transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <span>Sign In to ERP</span>
                <ArrowRight size={15} />
              </>
            )}
          </button>
        </form>

      </div>

      {/* Footer Note */}
      <div className="p-3 bg-zinc-50 border-t border-zinc-200 text-center text-[10.5px] text-zinc-400">
        © 2026-27 Shri Sharda Traders • All Rights Reserved
      </div>
    </div>
  );
}

export default function LoginForm({ cloudMode = false }: { cloudMode?: boolean }) {
  return (
    <div className="min-h-screen w-screen flex items-center justify-center p-4 bg-gradient-to-br from-zinc-100 via-purple-50/30 to-zinc-200">
      <Suspense
        fallback={
          <div className="w-full max-w-md p-8 bg-white rounded-2xl shadow-xl text-center text-xs text-zinc-500">
            <div className="inline-block animate-spin rounded-full h-7 w-7 border-2 border-[#420f48] border-t-transparent mb-2" />
            <p>Loading sign-in interface...</p>
          </div>
        }
      >
        <LoginFormContent cloudMode={cloudMode} />
      </Suspense>
    </div>
  );
}
