import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  QrCode, Package, Truck, Shield, BarChart3, MapPin, Users, ClipboardList,
  ArrowRight, CheckCircle, Zap, Eye, Lock, Server, Activity, ChevronRight,
  Scan, Archive, FileCheck, AlertTriangle, Database, Globe
} from 'lucide-react';

// ============================================================
// LANDING PAGE — Mechanical Parts Tracking & Traceability System
// ============================================================

export const Landing: React.FC = () => {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      if (user.role === 'operator') navigate('/scan', { replace: true });
      else if (user.role === 'viewer') navigate('/viewer/dashboard', { replace: true });
      else navigate('/admin/dashboard', { replace: true });
    }
  }, [user, loading, navigate]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (loading) return null;

  return (
    <div className="min-h-screen bg-white font-sans text-slate-800 overflow-x-hidden">

      {/* ── NAV ─────────────────────────────────────────────── */}
      <header className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ${scrolled ? 'bg-slate-900/95 backdrop-blur-md shadow-xl shadow-black/20' : 'bg-transparent'}`}>
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center shadow-md shadow-blue-600/40">
              <QrCode className="w-4 h-4 text-white" />
            </div>
            <span className="font-bold text-white text-sm tracking-tight">PartTrace<span className="text-blue-400">Pro</span></span>
          </div>
          <nav className="hidden md:flex items-center gap-6">
            {['Features', 'How It Works', 'Capabilities', 'Security'].map(item => (
              <a key={item} href={`#${item.toLowerCase().replace(/\s/g, '-')}`} className="text-sm text-slate-400 hover:text-white transition-colors">{item}</a>
            ))}
          </nav>
          <button
            onClick={() => navigate('/login')}
            className="btn btn-md btn-primary text-sm"
          >
            Enter Platform <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* ── HERO ────────────────────────────────────────────── */}
      <section className="relative min-h-screen bg-slate-900 flex items-center overflow-hidden">
        {/* Background elements */}
        <div className="absolute inset-0 bg-grid-pattern opacity-100" />
        <div className="absolute top-0 right-0 w-[700px] h-[700px] bg-blue-600/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/3" />
        <div className="absolute bottom-0 left-0 w-[500px] h-[500px] bg-indigo-600/10 rounded-full blur-3xl translate-y-1/2 -translate-x-1/3" />

        <div className="relative max-w-7xl mx-auto px-6 py-32 grid lg:grid-cols-2 gap-16 items-center w-full">
          {/* Left — text */}
          <div>
            <div className="inline-flex items-center gap-2 bg-blue-600/15 border border-blue-500/20 text-blue-400 text-xs font-semibold px-3 py-1.5 rounded-full mb-6 tracking-wide">
              <span className="status-dot status-dot-blue animate-pulse-slow" />
              Industrial Parts Traceability Platform
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold text-white leading-[1.08] tracking-tight text-balance mb-6">
              Complete Visibility.<br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-cyan-400">Every Part.</span><br />
              Every Movement.
            </h1>
            <p className="text-slate-400 text-lg leading-relaxed max-w-lg mb-8">
              Track mechanical parts from supplier to customer with QR codes, real-time scan events, delivery challans, inspection records and immutable audit trails.
            </p>
            <div className="flex flex-wrap gap-3">
              <button onClick={() => navigate('/login')} className="btn btn-xl btn-primary shadow-xl shadow-blue-600/30">
                Access the Platform <ArrowRight className="w-4 h-4" />
              </button>
              <a href="#how-it-works" className="btn btn-xl btn-secondary bg-white/10 border-white/20 text-white hover:bg-white/20">
                See How It Works
              </a>
            </div>

            <div className="mt-10 flex flex-wrap gap-6">
              {[
                { label: 'Unique Part IDs', value: 'QR Encoded' },
                { label: 'Movement Events', value: 'Immutable Audit' },
                { label: 'Traceability', value: 'End-to-End' },
              ].map(stat => (
                <div key={stat.label}>
                  <div className="text-white font-bold text-sm">{stat.value}</div>
                  <div className="text-slate-500 text-xs">{stat.label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Right — technical visual */}
          <div className="hidden lg:block">
            <div className="relative">
              {/* Main card */}
              <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-6 backdrop-blur-sm shadow-2xl">
                <div className="flex items-center gap-2 mb-4">
                  <div className="w-2 h-2 rounded-full bg-red-500" />
                  <div className="w-2 h-2 rounded-full bg-amber-500" />
                  <div className="w-2 h-2 rounded-full bg-green-500" />
                  <span className="ml-2 text-slate-500 text-xs font-mono">part-trace • live</span>
                </div>

                {/* Part ID block */}
                <div className="bg-slate-900/80 rounded-xl p-4 mb-4 border border-slate-700/50">
                  <div className="flex items-start gap-3">
                    <div className="w-16 h-16 bg-white rounded-lg flex items-center justify-center shrink-0">
                      <svg viewBox="0 0 60 60" className="w-14 h-14">
                        {/* QR code pattern */}
                        {[...Array(6)].map((_, r) =>
                          [...Array(6)].map((_, c) => (
                            ((r + c) % 3 === 0 || (r === 0 && c < 3) || (r < 3 && c === 0) || (r === 5 && c < 3) || (r < 3 && c === 5)) ?
                              <rect key={`${r}-${c}`} x={5 + c * 8} y={5 + r * 8} width={7} height={7} fill="#0f172a" rx="0.5" /> : null
                          ))
                        )}
                        <rect x="5" y="5" width="23" height="23" fill="none" stroke="#0f172a" strokeWidth="2" rx="2" />
                        <rect x="32" y="5" width="23" height="23" fill="none" stroke="#0f172a" strokeWidth="2" rx="2" />
                        <rect x="5" y="32" width="23" height="23" fill="none" stroke="#0f172a" strokeWidth="2" rx="2" />
                      </svg>
                    </div>
                    <div>
                      <div className="text-blue-400 text-xs font-mono mb-1">PART-2024-001847</div>
                      <div className="text-white font-semibold text-sm">Hydraulic Control Valve</div>
                      <div className="text-slate-400 text-xs mt-1">Bearing Assembly · Grade A</div>
                      <div className="inline-flex items-center gap-1 mt-2 px-2 py-0.5 bg-green-500/15 border border-green-500/20 rounded-full">
                        <span className="w-1.5 h-1.5 bg-green-400 rounded-full" />
                        <span className="text-green-400 text-[10px] font-semibold">IN STOCK — WH-Central</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Movement timeline */}
                <div className="space-y-2">
                  <div className="text-slate-500 text-[10px] font-semibold uppercase tracking-widest mb-2">Movement History</div>
                  {[
                    { action: 'RECEIVED', loc: 'WH-Central', time: '2 hrs ago', color: 'text-green-400' },
                    { action: 'DISPATCHED', loc: 'Plant-01', time: 'Yesterday', color: 'text-blue-400' },
                    { action: 'INSPECTED', loc: 'QC-Lab', time: '3 days ago', color: 'text-amber-400' },
                    { action: 'REGISTERED', loc: 'Supplier-A', time: '5 days ago', color: 'text-slate-400' },
                  ].map((ev, i) => (
                    <div key={i} className="flex items-center gap-3 text-xs py-1.5 border-b border-slate-700/40 last:border-0">
                      <div className={`font-bold font-mono w-20 shrink-0 ${ev.color}`}>{ev.action}</div>
                      <div className="text-slate-300 flex-1">{ev.loc}</div>
                      <div className="text-slate-500">{ev.time}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Floating badge */}
              <div className="absolute -bottom-4 -left-6 bg-green-500 text-white text-xs font-bold px-3 py-2 rounded-xl shadow-lg shadow-green-500/30">
                ✓ Fully Reconciled
              </div>
              <div className="absolute -top-4 -right-6 bg-blue-600 text-white text-xs font-bold px-3 py-2 rounded-xl shadow-lg shadow-blue-500/30 flex items-center gap-1.5">
                <Activity className="w-3 h-3" /> Live Tracking
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── FEATURES ────────────────────────────────────────── */}
      <section id="features" className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-14">
            <div className="text-blue-600 text-xs font-bold uppercase tracking-widest mb-3">Platform Foundation</div>
            <h2 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">One Platform. Complete Traceability.</h2>
            <p className="text-slate-500 text-lg mt-4 max-w-2xl mx-auto">Every part carries a unique identity. Every movement is recorded. Every transaction is auditable.</p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                icon: <QrCode className="w-6 h-6" />,
                title: 'Unique Part Identity',
                desc: 'Every component is registered with a unique part number and QR code label for instant identification at any stage.',
                color: 'blue',
              },
              {
                icon: <Scan className="w-6 h-6" />,
                title: 'Mobile QR Scanning',
                desc: 'Operators scan parts directly in the browser using their device camera — no dedicated hardware required.',
                color: 'indigo',
              },
              {
                icon: <Activity className="w-6 h-6" />,
                title: 'Real-Time Tracking',
                desc: 'Live WebSocket updates broadcast scan events across all connected dashboards the moment they happen.',
                color: 'cyan',
              },
              {
                icon: <ClipboardList className="w-6 h-6" />,
                title: 'Immutable Audit Log',
                desc: 'Every action — dispatch, receipt, inspection — is timestamped, operator-attributed and permanently recorded.',
                color: 'green',
              },
            ].map((f) => (
              <div key={f.title} className="card p-6 hover:shadow-card-md hover:-translate-y-0.5 transition-all duration-200">
                <div className={`w-11 h-11 rounded-xl bg-${f.color}-50 text-${f.color}-600 flex items-center justify-center mb-4`}>
                  {f.icon}
                </div>
                <h3 className="font-bold text-slate-900 text-sm mb-2">{f.title}</h3>
                <p className="text-slate-500 text-sm leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS ────────────────────────────────────── */}
      <section id="how-it-works" className="py-24 bg-slate-50">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-14">
            <div className="text-blue-600 text-xs font-bold uppercase tracking-widest mb-3">Operational Workflow</div>
            <h2 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">How It Works</h2>
            <p className="text-slate-500 text-base mt-3 max-w-xl mx-auto">From part registration to customer delivery, every step is tracked and traceable.</p>
          </div>

          <div className="relative">
            {/* connector line */}
            <div className="hidden lg:block absolute top-10 left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-blue-200 to-transparent mx-20" />

            <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-6">
              {[
                { step: '01', icon: <Package className="w-5 h-5" />, title: 'Register Part', desc: 'Assign a unique ID and generate a QR label' },
                { step: '02', icon: <QrCode className="w-5 h-5" />, title: 'Generate QR', desc: 'Print and attach the label to the physical part' },
                { step: '03', icon: <Scan className="w-5 h-5" />, title: 'Scan on Move', desc: 'Operators scan at every location transfer' },
                { step: '04', icon: <Truck className="w-5 h-5" />, title: 'Dispatch', desc: 'Create shipments with delivery challans' },
                { step: '05', icon: <FileCheck className="w-5 h-5" />, title: 'Inspect', desc: 'QC teams record inspection results at receipt' },
                { step: '06', icon: <BarChart3 className="w-5 h-5" />, title: 'Full Trace', desc: 'Complete traceability from origin to delivery' },
              ].map((s) => (
                <div key={s.step} className="text-center relative">
                  <div className="relative mx-auto w-20 h-20 bg-white border-2 border-blue-200 rounded-2xl flex items-center justify-center text-blue-600 shadow-sm mb-4 z-10">
                    {s.icon}
                    <div className="absolute -top-2 -right-2 w-6 h-6 bg-blue-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                      {s.step}
                    </div>
                  </div>
                  <h3 className="font-bold text-slate-800 text-sm mb-1">{s.title}</h3>
                  <p className="text-slate-500 text-xs leading-relaxed">{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── CAPABILITIES ───────────────────────────────────── */}
      <section id="capabilities" className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-14">
            <div className="text-blue-600 text-xs font-bold uppercase tracking-widest mb-3">Module Overview</div>
            <h2 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">Platform Capabilities</h2>
            <p className="text-slate-500 text-base mt-3 max-w-xl mx-auto">Every operational module built and connected in a single platform.</p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            {[
              { icon: <Package />, title: 'Parts Master', desc: 'Register and manage mechanical components' },
              { icon: <QrCode />, title: 'QR Label Generator', desc: 'Generate and print QR identification labels' },
              { icon: <Archive />, title: 'Inventory Matrix', desc: 'Location-wise stock visibility and tracking' },
              { icon: <Truck />, title: 'Shipments & Challans', desc: 'Create, dispatch and reconcile delivery challans' },
              { icon: <Scan />, title: 'Mobile Scanner', desc: 'Browser-based QR code scanner for operators' },
              { icon: <FileCheck />, title: 'QC Inspection', desc: 'Record acceptance, rejection and damage findings' },
              { icon: <MapPin />, title: 'Location Management', desc: 'Plants, warehouses, suppliers and departments' },
              { icon: <ClipboardList />, title: 'Scan Audit Log', desc: 'Complete immutable log of all scan events' },
              { icon: <AlertTriangle />, title: 'Alerts & Exceptions', desc: 'Critical stock issues, rejection alerts' },
              { icon: <BarChart3 />, title: 'Reports & Export', desc: 'Movement, stock, operator and challan reports' },
            ].map((cap) => (
              <div key={cap.title} className="card p-5 flex gap-3 items-start hover:shadow-card-md transition-shadow">
                <div className="p-2 bg-blue-50 text-blue-600 rounded-lg shrink-0">
                  {React.cloneElement(cap.icon as React.ReactElement, { className: 'w-4 h-4' })}
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-xs mb-0.5">{cap.title}</h3>
                  <p className="text-slate-500 text-[11px] leading-relaxed">{cap.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── SECURITY ───────────────────────────────────────── */}
      <section id="security" className="py-24 bg-slate-900">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div>
              <div className="text-blue-400 text-xs font-bold uppercase tracking-widest mb-3">Security & Reliability</div>
              <h2 className="text-3xl sm:text-4xl font-bold text-white tracking-tight mb-4">
                Built for Operational Confidence.
              </h2>
              <p className="text-slate-400 text-base leading-relaxed mb-8">
                Every architectural decision prioritises data integrity, access control and operational accountability.
              </p>
              <button onClick={() => navigate('/login')} className="btn btn-lg btn-primary">
                Access the Platform <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              {[
                { icon: <Lock />, title: 'JWT Authentication', desc: 'Token-based auth with role-gated access — Admin, Operator, Viewer.' },
                { icon: <Shield />, title: 'Role-Based Access Control', desc: 'Operators can only scan; viewers read-only; admins manage everything.' },
                { icon: <Database />, title: 'Immutable Audit Records', desc: 'All scan events are write-once timestamped records. Nothing is deleted.' },
                { icon: <Server />, title: 'Server-Side Validation', desc: 'All business logic validated on the FastAPI backend, never client-only.' },
                { icon: <Eye />, title: 'Real-Time Monitoring', desc: 'Live WebSocket feed of all system activity for administrative oversight.' },
                { icon: <Globe />, title: 'Password Hashing', desc: 'All credentials stored with bcrypt hashing — no plaintext storage.' },
              ].map((f) => (
                <div key={f.title} className="bg-slate-800/60 border border-slate-700/40 rounded-xl p-4">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-blue-600/15 text-blue-400 rounded-lg shrink-0">
                      {React.cloneElement(f.icon as React.ReactElement, { className: 'w-4 h-4' })}
                    </div>
                    <div>
                      <h3 className="font-bold text-white text-xs mb-1">{f.title}</h3>
                      <p className="text-slate-400 text-[11px] leading-relaxed">{f.desc}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── CTA ─────────────────────────────────────────────── */}
      <section className="py-24 bg-gradient-to-br from-blue-600 to-blue-800">
        <div className="max-w-3xl mx-auto px-6 text-center">
          <h2 className="text-3xl sm:text-4xl font-bold text-white tracking-tight mb-4">
            Take Control of Every Part<br />in Your Supply Chain.
          </h2>
          <p className="text-blue-200 text-base mb-8 max-w-lg mx-auto">
            From raw material to final delivery — complete visibility, traceability and accountability.
          </p>
          <button onClick={() => navigate('/login')} className="btn btn-xl bg-white text-blue-700 hover:bg-blue-50 shadow-xl shadow-blue-900/30">
            Enter the Platform <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* ── FOOTER ──────────────────────────────────────────── */}
      <footer className="bg-slate-950 text-slate-500 py-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-blue-600 rounded flex items-center justify-center">
              <QrCode className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="text-xs font-semibold text-slate-400">PartTracePro — Mechanical Parts Traceability</span>
          </div>
          <div className="text-xs">
            {new Date().getFullYear()} · Industrial Parts Tracking & Traceability Management System
          </div>
        </div>
      </footer>
    </div>
  );
};
