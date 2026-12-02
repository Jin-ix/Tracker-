import React, { useState, useEffect, useRef } from 'react';
import { NavLink, Outlet, useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { apiRequest } from '../api/client';
import {
  LayoutDashboard,
  Box,
  Truck,
  FileSpreadsheet,
  QrCode,
  MapPin,
  Users,
  AlertTriangle,
  BarChart3,
  Settings,
  Boxes,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Package,
  Search,
  Building2,
  ArrowDownLeft,
  ArrowUpRight,
  Activity,
  Compass,
  Eye,
  History,
  Printer,
  ShieldCheck
} from 'lucide-react';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

interface NavSection {
  label: string;
  items: NavItem[];
}

const ADMIN_SECTIONS: NavSection[] = [
  {
    label: 'Command & Operations',
    items: [
      { to: '/admin/dashboard', label: 'Control Dashboard', icon: LayoutDashboard },
      { to: '/operations', label: 'Operations Hub', icon: Compass },
      { to: '/operations/inward', label: 'Inward DCs', icon: ArrowDownLeft },
      { to: '/operations/outward', label: 'Outward DCs', icon: ArrowUpRight },
      { to: '/admin/stock-movements', label: 'Movement Ledger', icon: Activity },
      { to: '/admin/inventory', label: 'Inventory Matrix', icon: Boxes },
    ],
  },
  {
    label: 'QR Traceability',
    items: [
      { to: '/scan', label: 'QR Scanner Portal', icon: QrCode },
      { to: '/admin/parts', label: 'Parts Register', icon: Box },
      { to: '/admin/catalogue', label: 'Part Catalogue', icon: Package },
      { to: '/admin/labels', label: 'Label Generator', icon: Printer },
      { to: '/admin/shipments', label: 'Shipments & Challans', icon: Truck },
      { to: '/admin/scan-logs', label: 'Scan Audit Log', icon: FileSpreadsheet },
    ],
  },
  {
    label: 'Governance & Setup',
    items: [
      { to: '/admin/parties', label: 'Business Parties', icon: Building2 },
      { to: '/admin/locations', label: 'Facilities & Locations', icon: MapPin },
      { to: '/admin/alerts', label: 'Alerts & Exceptions', icon: AlertTriangle },
      { to: '/admin/reports', label: 'Reports & Export', icon: BarChart3 },
      { to: '/admin/users', label: 'Users & Roles', icon: Users, adminOnly: true },
      { to: '/admin/settings', label: 'System Settings', icon: Settings, adminOnly: true },
    ],
  },
];

const STAFF_SECTIONS: NavSection[] = [
  {
    label: 'Shop-Floor Operations',
    items: [
      { to: '/operations', label: 'Operations Hub', icon: Compass },
      { to: '/operations/inward', label: 'Inward Receiving DCs', icon: ArrowDownLeft },
      { to: '/operations/outward', label: 'Outward Dispatch DCs', icon: ArrowUpRight },
    ],
  },
  {
    label: 'QR Identification',
    items: [
      { to: '/scan', label: 'QR Scanner Portal', icon: QrCode },
      { to: '/operations/labels', label: 'Thermal Labels', icon: Printer },
      { to: '/scan/batch', label: 'Batch Receiving', icon: Truck },
      { to: '/scan/my-history', label: 'My Scan History', icon: History },
    ],
  },
];

const VIEWER_SECTIONS: NavSection[] = [
  {
    label: 'Audit & Visibility',
    items: [
      { to: '/viewer/dashboard', label: 'Overview Dashboard', icon: LayoutDashboard },
      { to: '/viewer/parts', label: 'Parts Register', icon: Box },
      { to: '/viewer/inventory', label: 'Inventory Matrix', icon: Boxes },
      { to: '/viewer/shipments', label: 'Shipments & Challans', icon: Truck },
      { to: '/viewer/scan-logs', label: 'Scan Audit Log', icon: FileSpreadsheet },
      { to: '/viewer/reports', label: 'Reports & Export', icon: BarChart3 },
    ],
  },
];

export const ErpLayout: React.FC = () => {
  const { user, selectedLocation, setSelectedLocation, logout } = useAuth();
  const { connected } = useRealtime();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar-collapsed') === 'true');
  const [mobileOpen, setMobileOpen] = useState(false);

  // Global search state (Ctrl+K)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const role = user?.role || 'staff';
  const sections =
    role === 'admin' ? ADMIN_SECTIONS : role === 'viewer' ? VIEWER_SECTIONS : STAFF_SECTIONS;

  useEffect(() => {
    localStorage.setItem('sidebar-collapsed', String(collapsed));
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
    setDropdownOpen(false);
    setSearchQuery('');
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults(null);
      setDropdownOpen(false);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsSearching(true);
        const res = await apiRequest(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
        setSearchResults(res);
        setDropdownOpen(true);
      } catch (e) {
        console.error(e);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const userInitials = user?.name
    ? user.name
        .split(' ')
        .map((n: string) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : 'PT';

  const basePath = role === 'viewer' ? '/viewer' : '/admin';

  return (
    <div className="min-h-screen bg-slate-50 flex text-slate-800">
      {/* ── COLLAPSIBLE INDUSTRIAL NAVY SIDEBAR ──────────────── */}
      <aside
        className={`
          fixed inset-y-0 left-0 z-40 bg-[#0F172A] flex flex-col
          transition-sidebar border-r border-slate-800 shadow-sidebar
          ${collapsed ? 'w-16' : 'w-[248px]'}
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}
          lg:translate-x-0
        `}
      >
        {/* Brand */}
        <div
          className={`flex items-center ${
            collapsed ? 'justify-center px-0 h-14' : 'gap-2.5 px-4 h-14'
          } border-b border-slate-800 shrink-0`}
        >
          <div className="w-8 h-8 bg-[#1E3A5F] border border-sky-400/20 rounded-lg flex items-center justify-center shrink-0">
            <QrCode className="w-4 h-4 text-sky-300" />
          </div>
          {!collapsed && (
            <div className="overflow-hidden leading-tight">
              <span className="font-bold text-white text-sm tracking-tight block">
                PartTrace<span className="text-sky-400">Pro</span>
              </span>
              <span className="text-[10px] text-slate-400 font-mono uppercase tracking-wider">
                Industrial ERP
              </span>
            </div>
          )}
        </div>

        {/* Role Banner inside sidebar for Viewer */}
        {role === 'viewer' && !collapsed && (
          <div className="mx-3 mt-3 flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 rounded-lg px-2.5 py-2">
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider block">Viewer Mode</span>
              <span className="text-[10px] text-emerald-300/75">Read-only compliance audit</span>
            </div>
          </div>
        )}

        {/* Nav Sections */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
          {sections.map((section) => (
            <div key={section.label}>
              {!collapsed ? (
                <div className="sidebar-section-label">{section.label}</div>
              ) : (
                <div className="my-2 border-t border-slate-800/80" />
              )}
              {section.items.map((item) => {
                if (item.adminOnly && role !== 'admin') return null;
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/operations' || item.to === '/scan'}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      `sidebar-link ${isActive ? 'active' : ''} ${
                        collapsed ? 'justify-center px-0 w-full h-9' : ''
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        {/* User Profile + Sidebar Toggle */}
        <div className="shrink-0 border-t border-slate-800 p-2 space-y-1">
          {!collapsed ? (
            <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-slate-800/70 border border-slate-700/50">
              <div className="w-7 h-7 rounded-md bg-[#1E3A5F] flex items-center justify-center text-white text-[11px] font-bold shrink-0 border border-sky-400/20">
                {userInitials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-white text-xs font-semibold truncate">{user?.name || user?.username}</div>
                <div className="text-sky-400 text-[10px] font-mono uppercase">{role}</div>
              </div>
              <button
                onClick={handleLogout}
                title="Sign out"
                className="text-slate-400 hover:text-red-400 transition-colors p-1 shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={handleLogout}
              title="Sign out"
              className="sidebar-link justify-center px-0 w-full h-9 hover:text-red-400"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={() => setCollapsed((v) => !v)}
            className="hidden lg:flex sidebar-link justify-center px-0 w-full h-8 text-slate-400 hover:text-white"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>
      </aside>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-30 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* ── MAIN WORKSPACE ───────────────────────────────────── */}
      <div
        className={`flex-1 flex flex-col min-h-screen min-w-0 transition-sidebar ${
          collapsed ? 'lg:pl-16' : 'lg:pl-[248px]'
        }`}
      >
        {/* Sticky Enterprise Top Bar */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 h-14 flex items-center px-4 sm:px-6 gap-3">
          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="lg:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          {/* Global UID / Search Bar */}
          <div ref={searchRef} className="relative flex-1 max-w-lg">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchQuery.trim().toUpperCase().startsWith('PRT-')) {
                    setDropdownOpen(false);
                    navigate(`/parts/${encodeURIComponent(searchQuery.trim().toUpperCase())}`);
                  }
                }}
                placeholder="Search Part UID (e.g. PRT-2026-...), Part No, Challan, Facility (Ctrl+K)"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-8 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
              />
              {isSearching && (
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                  <div className="w-3.5 h-3.5 border-2 border-[#0F172A] border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </div>

            {dropdownOpen && searchResults && (
              <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-xl shadow-xl border border-slate-200 p-2 z-50 max-h-96 overflow-y-auto space-y-2 fade-in">
                {searchResults.parts && searchResults.parts.length > 0 && (
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 py-0.5 block">
                      Serialized Units & Parts
                    </span>
                    {searchResults.parts.map((p: any) => (
                      <Link
                        key={p.id}
                        to={`/parts/${encodeURIComponent(p.uid || p.id)}`}
                        onClick={() => setDropdownOpen(false)}
                        className="flex items-center justify-between p-2 rounded-lg hover:bg-slate-50 text-xs text-slate-700 transition"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Box className="w-3.5 h-3.5 text-[#0F172A] shrink-0" />
                          <span className="font-mono font-bold text-[#0F172A]">{p.uid || p.id}</span>
                          <span className="text-slate-600 truncate">{p.name}</span>
                        </div>
                        <span className="text-[10px] text-slate-500 font-mono shrink-0 ml-2">
                          {p.current_location} • {p.status}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}

                {searchResults.shipments && searchResults.shipments.length > 0 && role !== 'staff' && role !== 'operator' && (
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 py-0.5 block">
                      Shipments & Challans
                    </span>
                    {searchResults.shipments.map((s: any) => (
                      <Link
                        key={s.id}
                        to={`${basePath}/shipments/${encodeURIComponent(s.id)}`}
                        onClick={() => setDropdownOpen(false)}
                        className="flex items-center justify-between p-2 rounded-lg hover:bg-slate-50 text-xs text-slate-700 transition"
                      >
                        <div className="flex items-center gap-2">
                          <Truck className="w-3.5 h-3.5 text-indigo-600" />
                          <span className="font-mono font-bold">{s.challan_number}</span>
                        </div>
                        <span className="text-[10px] text-slate-500">{s.status}</span>
                      </Link>
                    ))}
                  </div>
                )}

                {(!searchResults.parts || searchResults.parts.length === 0) &&
                  (!searchResults.shipments || searchResults.shipments.length === 0) && (
                    <p className="text-center py-4 text-xs text-slate-400">No matching records found.</p>
                  )}
              </div>
            )}
          </div>

          <div className="flex-1 hidden md:block" />

          {/* Assigned Facility Switcher */}
          {user?.assigned_locations && user.assigned_locations.length > 0 && (
            <div className="hidden sm:flex items-center gap-1.5 bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1 text-xs">
              <MapPin className="w-3.5 h-3.5 text-[#0F172A] shrink-0" />
              {user.assigned_locations.length > 1 || role === 'admin' ? (
                <select
                  value={selectedLocation}
                  onChange={(e) => setSelectedLocation(e.target.value)}
                  className="bg-transparent text-slate-800 text-xs font-mono font-semibold focus:outline-none cursor-pointer"
                  aria-label="Active facility selector"
                >
                  {user.assigned_locations.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-slate-800 font-mono font-semibold">{selectedLocation || user.assigned_locations[0]}</span>
              )}
            </div>
          )}

          {/* Telemetry connection pill */}
          <span
            className={`hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
              connected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-100 text-slate-500 border-slate-200'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-emerald-500' : 'bg-slate-400'}`} />
            {connected ? 'Live' : 'Sync'}
          </span>

          {/* Role indicator */}
          <div className="hidden md:flex items-center gap-1.5 text-xs border-l border-slate-200 pl-3">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1E3A5F]" />
            <span className="font-semibold text-slate-800">{user?.name || user?.username}</span>
            <span className="badge badge-navy uppercase text-[10px]">{role}</span>
          </div>

          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-red-700 hover:bg-red-50 px-2.5 py-1.5 rounded-lg transition-colors font-medium"
            title="Sign out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </header>

        {/* Workspace Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
