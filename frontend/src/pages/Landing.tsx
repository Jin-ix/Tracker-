import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { homeFor } from '../components/ProtectedRoute';
import {
  QrCode,
  ArrowRight,
  UserPlus,
  LogIn,
  ShieldCheck,
  Wrench,
  Eye,
  ArrowDownLeft,
  ArrowUpRight,
  Scan,
  FileText,
  Sun,
  Moon,
} from 'lucide-react';

export const Landing: React.FC = () => {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    if (!loading && user) {
      if (user.must_change_password) navigate('/change-password', { replace: true });
      else navigate(homeFor(user.role), { replace: true });
    }
  }, [user, loading, navigate]);

  if (loading) return null;

  return (
    <div className="min-h-screen bg-[#F4F6F8] dark:bg-[#0B1220] text-[#172033] dark:text-slate-100 flex flex-col">
      <header className="bg-[#17243A] dark:bg-[#0D1626] border-b border-slate-800 dark:border-[#24344D]">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-5 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 bg-[#2563EB] rounded-md flex items-center justify-center shrink-0">
              <QrCode className="w-4 h-4 text-white" aria-hidden="true" />
            </div>
            <div className="leading-tight min-w-0">
              <span className="font-bold text-white text-sm tracking-tight block truncate">
                Tracker <span className="text-blue-400">ERP</span>
              </span>
              <span className="hidden min-[400px]:block text-[10px] font-mono uppercase tracking-wider text-slate-400 truncate">
                Mechanical Parts Traceability
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle Light/Dark theme"
              className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2 rounded-md border border-white/15 bg-white/5 text-slate-300 hover:text-white"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => navigate('/register')}
              className="btn btn-sm sm:btn-md border border-white/20 bg-white/5 text-white hover:bg-white/10"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Register</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="btn btn-sm sm:btn-md btn-primary"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Login</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl mx-auto w-full px-3.5 sm:px-5 py-7 sm:py-14 space-y-6 sm:space-y-8">
        {/* Primary Authentication Portal */}
        <section className="card p-4 sm:p-8 grid lg:grid-cols-12 gap-6 sm:gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="inline-flex items-center gap-2 bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-400/30 text-[#2563EB] dark:text-blue-300 text-[11px] font-semibold px-2.5 py-1 rounded uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Enterprise Authentication Portal
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#172033] dark:text-white leading-tight">
              Mechanical Parts Tracking &amp; Traceability Control
            </h1>
            <p className="text-sm text-[#64748B] dark:text-slate-400 leading-relaxed max-w-xl">
              Controlled access portal for inward vendor receipts, serialized UID &amp; QR identification, outward delivery challans, and multi-facility audit reporting. Sign in with your email and password or register immediately for your role.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => navigate('/login')} className="btn btn-lg btn-primary">
                <LogIn className="w-4 h-4" aria-hidden="true" />
                Sign In to Workspace
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/register')}
                className="btn btn-lg btn-secondary"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                Register New Account
              </button>
            </div>
          </div>

          {/* 3-Role Access Summary */}
          <div className="lg:col-span-5 bg-[#F8FAFC] dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] rounded-lg p-4 space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400 border-b border-[#E2E8F0] dark:border-[#24344D] pb-2">
              Supported Access Roles
            </div>
            {[
              {
                icon: ShieldCheck,
                title: 'Admin',
                badge: 'Max 3 Accounts',
                desc: 'Full control across facilities, user roles, RBAC management, system settings, and activity logs.',
              },
              {
                icon: Wrench,
                title: 'Operator',
                badge: 'Unlimited',
                desc: 'Create inward and outward entries, scan QR codes, update parts, and upload documents.',
              },
              {
                icon: Eye,
                title: 'Viewer',
                badge: 'Read-Only Access',
                desc: 'Inspect dashboards, inward/outward challans, part traceability, QR passports, and reports.',
              },
            ].map((role) => {
              const Icon = role.icon;
              return (
                <div key={role.title} className="flex items-start gap-2.5 bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#24344D] rounded-md p-2.5">
                  <div className="w-7 h-7 rounded bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-400/30 text-[#2563EB] dark:text-blue-300 flex items-center justify-center shrink-0">
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#172033] dark:text-white">{role.title}</span>
                      <span className="text-[10px] font-mono text-[#64748B] dark:text-slate-400">{role.badge}</span>
                    </div>
                    <div className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">{role.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section aria-label="Core modules" className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { icon: ArrowDownLeft, title: 'Inward Receiving', desc: 'Structured challan entry, vendor tracking, and UID lot tagging.' },
            { icon: ArrowUpRight, title: 'Outward Dispatch', desc: 'Controlled allocation, E-Way Bill capture, and PDF delivery challans.' },
            { icon: Scan, title: 'Shop-Floor QR Scan', desc: 'Context-aware unit verification and Digital Part Passport access.' },
            { icon: FileText, title: 'Audit & Reporting', desc: 'Immutable stock ledger, multi-facility matrix, and CSV/XLSX/PDF exports.' },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <div key={m.title} className="card p-4 space-y-2">
                <div className="w-8 h-8 rounded-md bg-blue-50 dark:bg-blue-500/15 border border-blue-100 dark:border-blue-400/30 text-[#2563EB] dark:text-blue-300 flex items-center justify-center">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <h2 className="text-sm font-semibold text-[#172033] dark:text-white">{m.title}</h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 leading-relaxed">{m.desc}</p>
              </div>
            );
          })}
        </section>
      </main>

      <footer className="border-t border-[#E2E8F0] dark:border-[#24344D] py-4 px-5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] dark:text-slate-400">
          <span>Tracker ERP — Mechanical Parts Traceability Platform</span>
          <span>Role-Based Access Control • Direct Registration &amp; Strict 3-Admin Limit</span>
        </div>
      </footer>
    </div>
  );
};
