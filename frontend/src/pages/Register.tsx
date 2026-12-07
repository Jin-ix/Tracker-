import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import {
  QrCode,
  ArrowLeft,
  AlertCircle,
  Eye,
  EyeOff,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Building2,
  User,
  Lock,
  Sun,
  Moon,
} from 'lucide-react';

interface PasswordCheck {
  label: string;
  met: boolean;
}

function evaluatePassword(pw: string): { score: number; label: string; checks: PasswordCheck[] } {
  const classes = [
    /[A-Z]/.test(pw),
    /[a-z]/.test(pw),
    /[0-9]/.test(pw),
    /[^A-Za-z0-9\s]/.test(pw),
  ].filter(Boolean).length;
  const checks: PasswordCheck[] = [
    { label: '10–64 characters', met: pw.length >= 10 && pw.length <= 64 },
    { label: 'No spaces', met: pw.length > 0 && !/\s/.test(pw) },
    { label: 'Uppercase letter', met: /[A-Z]/.test(pw) },
    { label: 'Lowercase letter', met: /[a-z]/.test(pw) },
    { label: 'Number', met: /[0-9]/.test(pw) },
    { label: 'Special symbol', met: /[^A-Za-z0-9\s]/.test(pw) },
  ];
  const policyValid = pw.length >= 10 && pw.length <= 64 && !/\s/.test(pw) && classes >= 3;
  let score = 0;
  if (pw.length >= 10) score += 1;
  if (classes >= 2) score += 1;
  if (classes >= 3 && policyValid) score += 1;
  if (classes === 4 && pw.length >= 12 && policyValid) score += 1;
  const label = pw.length === 0 ? 'Enter password' : score <= 1 ? 'Weak' : score === 2 ? 'Fair' : score === 3 ? 'Strong' : 'Very Strong';
  return { score, label, checks };
}

export const Register: React.FC = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const { theme, toggleTheme } = useTheme();

  const [adminCount, setAdminCount] = useState<number>(0);
  const [adminLimit, setAdminLimit] = useState<number>(3);
  const [availabilityLoaded, setAvailabilityLoaded] = useState(false);

  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    confirm_password: '',
    designation: '',
    work_location: '',
    role: 'operator' as 'admin' | 'operator' | 'viewer',
  });

  const [showPw, setShowPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchAdminCount = async () => {
    try {
      const res = await authApi.adminCount();
      setAdminCount(res.admin_count);
      setAdminLimit(res.admin_limit);
      if (res.admin_count >= res.admin_limit) {
        setForm((prev) => (prev.role === 'admin' ? { ...prev, role: 'operator' } : prev));
      }
    } catch {
      // keep existing UI usable; backend remains authoritative
    } finally {
      setAvailabilityLoaded(true);
    }
  };

  useEffect(() => {
    fetchAdminCount();
  }, []);

  const adminLimitReached = availabilityLoaded && adminCount >= adminLimit;
  const strength = useMemo(() => evaluatePassword(form.password), [form.password]);
  const passwordsMatch = form.confirm_password.length > 0 && form.password === form.confirm_password;

  const update = (field: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!form.full_name.trim() || !form.email.trim() || !form.phone.trim()) {
      setError('Please complete all Personal Information fields.');
      return;
    }
    if (!form.designation.trim() || !form.work_location.trim()) {
      setError('Please enter your Designation and Work Location.');
      return;
    }
    if (form.password !== form.confirm_password) {
      setError('Password and Confirm Password must match.');
      return;
    }
    if (strength.score < 3) {
      setError('Password does not meet security policy (10+ characters with at least 3 character classes and no spaces).');
      return;
    }
    if (form.role === 'admin' && adminLimitReached) {
      setError('Maximum Admin account limit reached. Only 3 Admin accounts are permitted in this system.');
      return;
    }

    setSubmitting(true);
    try {
      await authApi.register({
        full_name: form.full_name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
        password: form.password,
        confirm_password: form.confirm_password,
        designation: form.designation.trim(),
        work_location: form.work_location.trim(),
        role: form.role,
      });
      setForm((prev) => ({ ...prev, password: '', confirm_password: '' }));
      toast.success('Account created!', 'Your account is active. You can now sign in.');
      navigate('/login', { replace: true });
    } catch (err: any) {
      await fetchAdminCount();
      setError(err.message || 'Registration failed. Please review your details.');
    } finally {
      setSubmitting(false);
    }
  };

  const strengthColors = ['bg-slate-300', 'bg-red-500', 'bg-amber-500', 'bg-blue-500', 'bg-emerald-500'];

  return (
    <div className="min-h-screen bg-[#F4F6F8] dark:bg-[#0B1220] text-[#172033] dark:text-slate-100 flex flex-col">
      <header className="bg-[#17243A] dark:bg-[#0D1626] border-b border-slate-800 dark:border-[#24344D]">
        <div className="max-w-5xl mx-auto px-3.5 sm:px-5 h-14 flex items-center justify-between gap-2">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 bg-[#2563EB] rounded-md flex items-center justify-center shrink-0">
              <QrCode className="w-4 h-4 text-white" aria-hidden="true" />
            </div>
            <div className="leading-tight min-w-0">
              <span className="font-bold text-white text-sm tracking-tight block truncate">
                Tracker <span className="text-blue-400">ERP</span>
              </span>
              <span className="hidden min-[380px]:block text-[10px] font-mono uppercase tracking-wider text-slate-400 truncate">Direct Registration</span>
            </div>
          </Link>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle Light/Dark theme"
              className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2 rounded-md border border-white/15 bg-white/5 text-slate-300 hover:text-white"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link to="/login" className="btn btn-sm sm:btn-md btn-primary">
              Sign In
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-3.5 sm:px-5 py-6 sm:py-8 space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link to="/" className="inline-flex items-center gap-1 text-xs text-[#64748B] dark:text-slate-400 hover:text-[#2563EB] mb-1.5">
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to Authentication Portal
            </Link>
            <h1 className="text-xl sm:text-2xl font-bold text-[#172033] dark:text-white flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-[#2563EB]" aria-hidden="true" />
              Create Tracker Account
            </h1>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
              Register with your personal, company, and role information for immediate access.
            </p>
          </div>
          {availabilityLoaded && (
            <span className={`badge font-mono ${adminLimitReached ? 'badge-amber' : 'badge-navy'}`}>
              Admin Accounts: {adminCount} / {adminLimit}
            </span>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-400/30 text-red-800 dark:text-red-300 text-xs rounded-md p-3.5 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          {/* Section 1: Personal Information */}
          <section className="card p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2.5 border-b border-[#E2E8F0] dark:border-[#24344D]">
              <User className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">1. Personal Information</h2>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="label">Full Name <span className="text-[#DC2626]">*</span></label>
                <input
                  type="text"
                  required
                  value={form.full_name}
                  onChange={(e) => update('full_name', e.target.value)}
                  placeholder="e.g. Ananya Deshmukh"
                  className="input h-9 text-xs"
                />
              </div>
              <div>
                <label className="label">Email Address <span className="text-[#DC2626]">*</span></label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => update('email', e.target.value)}
                  placeholder="name@company.com"
                  className="input h-9 text-xs"
                />
              </div>
              <div>
                <label className="label">Phone Number <span className="text-[#DC2626]">*</span></label>
                <input
                  type="tel"
                  required
                  value={form.phone}
                  onChange={(e) => update('phone', e.target.value)}
                  placeholder="+91 98765 43210"
                  className="input h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="label">Password <span className="text-[#DC2626]">*</span></label>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={form.password}
                    onChange={(e) => update('password', e.target.value)}
                    placeholder="At least 10 characters"
                    className="input pr-10 h-9 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <div className="mt-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#64748B] dark:text-slate-400">Strength</span>
                    <span className="font-semibold">{strength.label}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 h-1.5">
                    {[1, 2, 3, 4].map((lvl) => (
                      <div
                        key={lvl}
                        className={`rounded-full transition-colors ${
                          strength.score >= lvl ? strengthColors[strength.score] : 'bg-slate-200 dark:bg-[#1E2E47]'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-x-3 gap-y-0.5 pt-1">
                    {strength.checks.map((c) => (
                      <span
                        key={c.label}
                        className={`text-[10px] flex items-center gap-1 ${
                          c.met ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#64748B] dark:text-slate-400'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                        {c.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="label">Confirm Password <span className="text-[#DC2626]">*</span></label>
                <div className="relative">
                  <input
                    type={showConfirmPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={form.confirm_password}
                    onChange={(e) => update('confirm_password', e.target.value)}
                    placeholder="Re-enter password"
                    className="input pr-10 h-9 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPw((v) => !v)}
                    aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {form.confirm_password && (
                  <p className={`mt-1.5 text-[11px] flex items-center gap-1 ${passwordsMatch ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#DC2626]'}`}>
                    {passwordsMatch ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                    {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Section 2: Company Information */}
          <section className="card p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2.5 border-b border-[#E2E8F0] dark:border-[#24344D]">
              <Building2 className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">2. Company Information</h2>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="label">Designation <span className="text-[#DC2626]">*</span></label>
                <input
                  type="text"
                  required
                  value={form.designation}
                  onChange={(e) => update('designation', e.target.value)}
                  placeholder="e.g. Senior QA Engineer"
                  className="input h-9 text-xs"
                />
              </div>
              <div>
                <label className="label">Work Location <span className="text-[#DC2626]">*</span></label>
                <input
                  type="text"
                  required
                  value={form.work_location}
                  onChange={(e) => update('work_location', e.target.value)}
                  placeholder="e.g. Plant 1 - Pune"
                  className="input h-9 text-xs"
                />
              </div>
            </div>
          </section>

          {/* Section 3: Account Role */}
          <section className="card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E2E8F0] dark:border-[#24344D]">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#172033] dark:text-white">3. Account Information — Role Selection</h2>
              </div>
              {availabilityLoaded && (
                <span className="text-[11px] font-mono text-[#64748B] dark:text-slate-400">
                  Admin Accounts: {adminCount} / {adminLimit}
                </span>
              )}
            </div>

            {adminLimitReached && (
              <div className="bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-400/30 text-amber-900 dark:text-amber-200 text-xs rounded-md p-3 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Maximum Admin account limit reached. Only 3 Admin accounts are permitted in this system.</span>
              </div>
            )}

            <div className="grid sm:grid-cols-3 gap-3">
              {[
                {
                  id: 'operator' as const,
                  title: 'Operator',
                  subtitle: 'Floor & DC Operations',
                  desc: 'Create inward/outward entries, scan QR codes, update permitted records, and upload attachments.',
                  disabled: false,
                },
                {
                  id: 'viewer' as const,
                  title: 'Viewer',
                  subtitle: 'Read-Only Compliance',
                  desc: 'Inspect dashboards, inward/outward logs, UID traceability, and reports without modifying data.',
                  disabled: false,
                },
                {
                  id: 'admin' as const,
                  title: 'Admin',
                  subtitle: `Full System Control (${adminCount} / ${adminLimit})`,
                  desc: 'Full application access, user/role management, system settings, and activity logs.',
                  disabled: adminLimitReached,
                },
              ].map((opt) => {
                const selected = form.role === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={opt.disabled}
                    onClick={() => update('role', opt.id)}
                    className={`p-3 rounded-md border text-left transition ${
                      opt.disabled
                        ? 'opacity-50 cursor-not-allowed bg-slate-100 dark:bg-[#0D1626] border-[#E2E8F0] dark:border-[#24344D]'
                        : selected
                        ? 'border-[#2563EB] bg-blue-50/70 dark:bg-blue-500/15 ring-1 ring-[#2563EB]'
                        : 'border-[#E2E8F0] dark:border-[#24344D] bg-white dark:bg-[#111C2E] hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#172033] dark:text-white">{opt.title}</span>
                      {selected && <ShieldCheck className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />}
                    </div>
                    <div className="text-[10px] font-mono text-[#2563EB] dark:text-blue-300 mt-0.5">{opt.subtitle}</div>
                    <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-1.5 leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] dark:border-[#24344D]">
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                Already registered?{' '}
                <Link to="/login" className="text-[#2563EB] font-semibold hover:underline">
                  Sign in here
                </Link>
              </p>
              <button type="submit" disabled={submitting} className="btn btn-lg btn-primary w-full sm:w-auto">
                {submitting ? 'Creating Account...' : 'Create Account'}
              </button>
            </div>
          </section>
        </form>
      </main>
    </div>
  );
};
