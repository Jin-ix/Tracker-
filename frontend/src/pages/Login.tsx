import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../api/client';
import { QrCode, Lock, User, AlertCircle, ArrowRight, Eye, EyeOff, Package, Scan, BarChart3 } from 'lucide-react';

export const Login: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password: password.trim() })
      });
      login(res.access_token, res.user);
      if (res.user.role === 'operator' || res.user.role === 'staff') navigate('/operations');
      else if (res.user.role === 'viewer') navigate('/viewer/dashboard');
      else navigate('/admin/dashboard');
    } catch (err: any) {
      setError(err.message || 'Invalid credentials. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const viteEnv = (import.meta as any).env;
  const showDemoLogin = Boolean(viteEnv?.DEV && viteEnv?.VITE_ENABLE_DEMO_LOGIN === 'true');

  const fillDemo = (role: 'admin' | 'operator1' | 'operator2' | 'viewer') => {
    if (!showDemoLogin) return;
    const creds: Record<string, [string, string]> = {
      admin: ['admin', 'Admin@123'],
      viewer: ['viewer', 'Viewer@123'],
      operator1: ['operator1', '1234'],
      operator2: ['operator2', '5678'],
    };
    setUsername(creds[role][0]);
    setPassword(creds[role][1]);
  };

  return (
    <div className="min-h-screen bg-slate-900 flex">
      {/* ── LEFT BRANDING PANEL ── */}
      <div className="hidden lg:flex flex-col justify-between w-[480px] shrink-0 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 border-r border-slate-700/50 p-10 relative overflow-hidden">
        {/* Background pattern */}
        <div className="absolute inset-0 bg-grid-pattern opacity-100" />
        <div className="absolute top-0 right-0 w-72 h-72 bg-blue-600/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 left-0 w-72 h-72 bg-indigo-600/10 rounded-full blur-3xl" />

        <div className="relative">
          <div className="flex items-center gap-2.5 mb-12">
            <div className="w-9 h-9 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-600/40">
              <QrCode className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-bold text-white text-sm">PartTrace<span className="text-blue-400">Pro</span></span>
            </div>
          </div>

          <h1 className="text-3xl font-extrabold text-white leading-tight tracking-tight mb-4">
            Industrial Parts<br />Tracking &<br />Traceability
          </h1>
          <p className="text-slate-400 text-sm leading-relaxed mb-10">
            Complete visibility across every part, every movement and every stakeholder — from supplier to customer.
          </p>

          <div className="space-y-4">
            {[
              { icon: <Package className="w-4 h-4" />, text: 'QR-identified component registry' },
              { icon: <Scan className="w-4 h-4" />, text: 'Mobile-first operator scanning portal' },
              { icon: <BarChart3 className="w-4 h-4" />, text: 'Real-time inventory & shipment management' },
            ].map((f, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="w-8 h-8 bg-blue-600/15 border border-blue-500/20 text-blue-400 rounded-lg flex items-center justify-center shrink-0">
                  {f.icon}
                </div>
                <span className="text-slate-300 text-sm">{f.text}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative">
          <div className="bg-slate-800/60 border border-slate-700/40 rounded-xl p-4 backdrop-blur-sm">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-500 mb-2">System Status</div>
            <div className="flex items-center gap-2 text-xs">
              <span className="status-dot status-dot-green animate-pulse-slow" />
              <span className="text-green-400 font-medium">All systems operational</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── RIGHT LOGIN FORM ── */}
      <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10">
        {/* Mobile logo */}
        <div className="lg:hidden mb-8 flex items-center gap-2.5">
          <div className="w-9 h-9 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-600/40">
            <QrCode className="w-5 h-5 text-white" />
          </div>
          <span className="font-bold text-white text-base">PartTrace<span className="text-blue-400">Pro</span></span>
        </div>

        <div className="w-full max-w-sm">
          <div className="mb-8">
            <h2 className="text-2xl font-bold text-white mb-1.5">Welcome back</h2>
            <p className="text-slate-400 text-sm">Sign in to access your portal</p>
          </div>

          {error && (
            <div className="mb-5 bg-red-950/60 border border-red-800/60 text-red-300 text-sm rounded-xl p-3.5 flex items-start gap-2.5 fade-in">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5 tracking-wide uppercase">Username</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your username"
                  className="input-dark w-full pl-10 pr-4 py-3 h-11"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5 tracking-wide uppercase">Password / PIN</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password or 4-digit PIN"
                  className="input-dark w-full pl-10 pr-11 py-3 h-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 transition-colors"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary w-full h-11 text-sm font-semibold shadow-lg shadow-blue-600/25 mt-2"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Authenticating...
                </span>
              ) : (
                <span className="flex items-center gap-2">Sign In <ArrowRight className="w-4 h-4" /></span>
              )}
            </button>
          </form>

          {/* Demo shortcuts (strictly dev-only when VITE_ENABLE_DEMO_LOGIN=true) */}
          {showDemoLogin && (
            <div className="mt-7 pt-6 border-t border-slate-800">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500 text-center mb-3">Quick Demo Access (Dev)</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: 'Admin', sub: 'Full system access', role: 'admin' as const, color: 'text-blue-400' },
                  { label: 'Viewer', sub: 'Read-only access', role: 'viewer' as const, color: 'text-emerald-400' },
                  { label: 'Operator 1', sub: 'Plant-01', role: 'operator1' as const, color: 'text-amber-400' },
                  { label: 'Operator 2', sub: 'WH-Central', role: 'operator2' as const, color: 'text-purple-400' },
                ].map((d) => (
                  <button
                    key={d.role}
                    type="button"
                    onClick={() => fillDemo(d.role)}
                    className="text-left bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/60 hover:border-slate-600 text-slate-300 px-3 py-2.5 rounded-xl transition-all duration-150"
                  >
                    <span className={`font-bold text-xs block ${d.color}`}>{d.label}</span>
                    <span className="text-[10px] text-slate-500">{d.sub}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
