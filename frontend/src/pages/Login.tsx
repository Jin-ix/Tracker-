import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { authApi } from '../api/client';
import { homeFor } from '../components/ProtectedRoute';
import {
  QrCode,
  Lock,
  User,
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  ShieldCheck,
  ArrowLeftRight,
  Scan,
  Sun,
  Moon,
  KeyRound,
  UserPlus,
  ArrowLeft,
} from 'lucide-react';

export const Login: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryUsername, setRecoveryUsername] = useState('');
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);
  const [recoveryLoading, setRecoveryLoading] = useState(false);

  const { login } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Username and password are required.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await authApi.login(username.trim(), password);
      setPassword('');
      login(res.user);
      // The server continues to enforce this on every endpoint; the UI simply routes there.
      if (res.must_change_password) navigate('/change-password', { replace: true });
      else navigate(homeFor(res.user.role), { replace: true });
    } catch (err: any) {
      if (err?.code === 'ACCOUNT_SUSPENDED') {
        navigate('/account-suspended', { replace: true });
        return;
      }
      setError(err.message || 'Sign-in failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryUsername.trim()) return;
    setRecoveryLoading(true);
    setRecoveryMessage(null);
    try {
      const res = await authApi.forgotPassword(recoveryUsername.trim());
      setRecoveryMessage(res.message);
    } catch (err: any) {
      setRecoveryMessage(err.message || 'Your request could not be submitted. Please try again later.');
    } finally {
      setRecoveryLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] dark:bg-[#0B1220] flex flex-col lg:flex-row">
      {/* ── LEFT INDUSTRIAL IDENTITY PANEL ── */}
      <div className="hidden lg:flex flex-col justify-between w-[440px] shrink-0 bg-[#17243A] dark:bg-[#0D1626] border-r border-slate-800 dark:border-[#24344D] p-10 text-slate-200">
        <div>
          <div className="flex items-center gap-2.5 mb-12">
            <div className="w-9 h-9 bg-[#2563EB] rounded-md flex items-center justify-center shadow-sm">
              <QrCode className="w-5 h-5 text-white" aria-hidden="true" />
            </div>
            <div>
              <span className="font-bold text-white text-base tracking-tight block">
                Tracker <span className="text-blue-400">ERP</span>
              </span>
              <span className="text-[10px] font-mono uppercase tracking-widest text-slate-400">
                Mechanical Parts Traceability
              </span>
            </div>
          </div>

          <h1 className="text-2xl font-bold text-white leading-snug tracking-tight mb-3">
            Manufacturing Inventory &amp; Delivery Challan Control
          </h1>
          <p className="text-slate-400 text-xs leading-relaxed mb-8">
            Serialized UID lifecycle tracking across inward vendor receipts, quality inspections, facility transfers, and outward dispatches.
          </p>

          <div className="space-y-3 border-t border-slate-800 pt-6">
            {[
              { icon: QrCode, label: 'Signed QR Unit Identification', desc: 'HMAC-verified Digital Part Passport per physical UID' },
              { icon: ArrowLeftRight, label: 'Inward & Outward Challan Reconciliation', desc: 'Strict quantity allocation and return balance tracking' },
              { icon: Scan, label: 'Facility-Scoped Operations & Audit Ledger', desc: 'Append-only movement history across Admin, Staff & Viewer roles' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-md bg-white/5 border border-white/10 text-blue-400 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-white">{item.label}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{item.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="border-t border-slate-800 pt-5 flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0" aria-hidden="true" />
          <span>Role-based access control &amp; server-validated workflows</span>
        </div>
      </div>

      {/* ── RIGHT FORM PANEL ── */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-10 relative">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle Light/Dark theme"
          className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 min-w-[40px] min-h-[40px] flex items-center justify-center p-2 rounded-md border border-[#E2E8F0] dark:border-[#24344D] bg-white dark:bg-[#111C2E] text-[#64748B] dark:text-slate-300 hover:text-[#172033] dark:hover:text-white"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="lg:hidden mb-6 mt-6 sm:mt-0 flex items-center gap-2.5">
          <div className="w-9 h-9 bg-[#2563EB] rounded-md flex items-center justify-center">
            <QrCode className="w-5 h-5 text-white" aria-hidden="true" />
          </div>
          <div>
            <span className="font-bold text-[#172033] dark:text-white text-base">
              Tracker <span className="text-[#2563EB]">ERP</span>
            </span>
            <span className="block text-[10px] font-mono uppercase text-[#64748B] dark:text-slate-400">Parts Traceability</span>
          </div>
        </div>

        <div className="w-full max-w-sm bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#24344D] rounded-lg shadow-card p-5 sm:p-7">
          <div className="mb-5">
            <Link to="/" className="inline-flex items-center gap-1 text-[11px] text-[#64748B] dark:text-slate-400 hover:text-[#2563EB] mb-3">
              <ArrowLeft className="w-3 h-3" aria-hidden="true" />
              Authentication Portal
            </Link>
            <h2 className="text-lg font-bold text-[#172033] dark:text-white">Sign in to Tracker</h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
              Sign in with your email address or username.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-400/30 text-red-800 dark:text-red-300 text-xs rounded-md p-3 flex items-start gap-2 fade-in"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626] dark:text-red-400" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="login-username" className="label">
                Email Address or Username <span className="text-[#DC2626]">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <User className="w-4 h-4" aria-hidden="true" />
                </div>
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="name@company.com or username"
                  className="input pl-9 h-10 text-xs"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="label">
                Password <span className="text-[#DC2626]">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" aria-hidden="true" />
                </div>
                <input
                  id="login-password"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="input pl-9 pr-10 h-10 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 px-3 min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors rounded"
                >
                  {showPw ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary w-full h-10 text-xs font-semibold mt-2"
            >
              {loading ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" aria-hidden="true" />
                  Signing in...
                </>
              ) : (
                <>
                  Sign In
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-[#E2E8F0] dark:border-[#24344D]">
            <button
              type="button"
              onClick={() => setRecoveryOpen((v) => !v)}
              className="text-xs text-[#2563EB] hover:underline inline-flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              Forgot your password?
            </button>
            {recoveryOpen && (
              <form onSubmit={handleRecovery} className="mt-3 space-y-3">
                <p className="text-[11px] text-[#64748B] dark:text-slate-400 leading-relaxed">
                  Enter your username. Your request is recorded for an administrator, who will give you a
                  single-use reset token. Then open{' '}
                  <a href="/reset-password" className="text-[#2563EB] hover:underline">the reset page</a>.
                </p>
                <input
                  aria-label="Username for password recovery"
                  className="input h-9 text-xs"
                  autoComplete="username"
                  value={recoveryUsername}
                  onChange={(e) => setRecoveryUsername(e.target.value)}
                  placeholder="Username"
                />
                <button type="submit" disabled={recoveryLoading} className="btn btn-secondary h-9 text-xs w-full">
                  {recoveryLoading ? 'Submitting...' : 'Submit request'}
                </button>
                {recoveryMessage && (
                  <p role="status" className="text-xs text-[#172033] dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-[#24344D] rounded-md p-3">
                    {recoveryMessage}
                  </p>
                )}
              </form>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-[#E2E8F0] dark:border-[#24344D] flex items-center justify-between text-xs">
            <span className="text-[#64748B] dark:text-slate-400">Need access?</span>
            <Link to="/register" className="font-semibold text-[#2563EB] hover:underline inline-flex items-center gap-1">
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              Register Account
            </Link>
          </div>
        </div>

        <p className="mt-5 text-[11px] text-[#64748B] dark:text-slate-400 text-center">
          Authorized facility personnel only. All actions are logged.
        </p>
      </main>
    </div>
  );
};
