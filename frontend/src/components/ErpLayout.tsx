import React, { useState, useEffect, useRef, useMemo } from 'react';
import { NavLink, Outlet, useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useTheme } from '../context/ThemeContext';
import { apiRequest } from '../api/client';
import { Breadcrumbs, BreadcrumbItem, ErrorBoundary } from './ui';
import {
  LayoutDashboard,
  Box,
  Truck,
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
  ChevronDown,
  Menu,
  X,
  Package,
  Search,
  Building2,
  ArrowDownLeft,
  ArrowUpRight,
  Activity,
  Eye,
  Printer,
  ShieldCheck,
  KeyRound,
  Sun,
  Moon,
  Plus
} from 'lucide-react';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

interface NavSection {
  id: string;
  label: string;
  items: NavItem[];
}

const ADMIN_SECTIONS: NavSection[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [{ to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    id: 'operations',
    label: 'Operations',
    items: [
      { to: '/operations/inward', label: 'Inward Management', icon: ArrowDownLeft },
      { to: '/operations/outward', label: 'Outward Management', icon: ArrowUpRight },
      { to: '/scan', label: 'QR Scanner', icon: QrCode },
      { to: '/operations/labels', label: 'Label Generator', icon: Printer },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory',
    items: [
      { to: '/admin/parts', label: 'Parts & UID Registry', icon: Box },
      { to: '/admin/catalogue', label: 'Part Catalogue', icon: Package },
      { to: '/admin/parties', label: 'Clients & Vendors', icon: Building2 },
      { to: '/admin/inventory', label: 'Inventory Matrix', icon: Boxes },
    ],
  },
  {
    id: 'insights',
    label: 'Insights',
    items: [
      { to: '/admin/stock-movements', label: 'Stock Movements', icon: Activity },
      { to: '/admin/reports', label: 'Reports & Traceability', icon: BarChart3 },
      { to: '/admin/alerts', label: 'Operational Alerts', icon: AlertTriangle },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      { to: '/admin/users', label: 'User Management', icon: Users, adminOnly: true },
      { to: '/admin/security', label: 'Security Log', icon: ShieldCheck, adminOnly: true },
      { to: '/admin/settings', label: 'Settings', icon: Settings, adminOnly: true },
    ],
  },
];

const STAFF_SECTIONS: NavSection[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [{ to: '/operations', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    id: 'operations',
    label: 'Operations',
    items: [
      { to: '/operations/inward', label: 'Inward Management', icon: ArrowDownLeft },
      { to: '/operations/outward', label: 'Outward Management', icon: ArrowUpRight },
      { to: '/scan', label: 'QR Scanner', icon: QrCode },
      { to: '/operations/labels', label: 'Thermal Labels', icon: Printer },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory',
    items: [{ to: '/operations/parts', label: 'Parts & UID Registry', icon: Box }],
  },
];

const VIEWER_SECTIONS: NavSection[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [{ to: '/viewer/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    id: 'operations',
    label: 'Operations',
    items: [
      { to: '/viewer/inward-dcs', label: 'Inward Management', icon: ArrowDownLeft },
      { to: '/viewer/outward-dcs', label: 'Outward Management', icon: ArrowUpRight },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory',
    items: [
      { to: '/viewer/parts', label: 'Parts & UID Registry', icon: Box },
      { to: '/viewer/parties', label: 'Clients & Vendors', icon: Building2 },
      { to: '/viewer/catalogue', label: 'Part Catalogue', icon: Package },
      { to: '/viewer/inventory', label: 'Inventory Matrix', icon: Boxes },
    ],
  },
  {
    id: 'insights',
    label: 'Insights',
    items: [
      { to: '/viewer/stock-movements', label: 'Stock Movements', icon: Activity },
      { to: '/viewer/reports', label: 'Reports & Traceability', icon: BarChart3 },
    ],
  },
];

const ROUTE_TITLES: Record<string, { group: string; title: string }> = {
  '/admin/dashboard': { group: 'Workspace', title: 'Dashboard' },
  '/operations': { group: 'Workspace', title: 'Operations Hub' },
  '/viewer/dashboard': { group: 'Workspace', title: 'Dashboard' },
  '/operations/inward': { group: 'Operations', title: 'Inward Management' },
  '/operations/outward': { group: 'Operations', title: 'Outward Management' },
  '/viewer/inward-dcs': { group: 'Operations', title: 'Inward History' },
  '/viewer/outward-dcs': { group: 'Operations', title: 'Outward History' },
  '/scan': { group: 'Operations', title: 'QR Scanner' },
  '/operations/labels': { group: 'Operations', title: 'Label Generator' },
  '/admin/parts': { group: 'Inventory', title: 'Parts & UID Registry' },
  '/operations/parts': { group: 'Inventory', title: 'Parts & UID Registry' },
  '/viewer/parts': { group: 'Inventory', title: 'Parts & UID Registry' },
  '/admin/catalogue': { group: 'Inventory', title: 'Part Catalogue' },
  '/viewer/catalogue': { group: 'Inventory', title: 'Part Catalogue' },
  '/admin/parties': { group: 'Inventory', title: 'Clients & Vendors' },
  '/viewer/parties': { group: 'Inventory', title: 'Clients & Vendors' },
  '/admin/inventory': { group: 'Inventory', title: 'Inventory Matrix' },
  '/viewer/inventory': { group: 'Inventory', title: 'Inventory Matrix' },
  '/admin/stock-movements': { group: 'Insights', title: 'Stock Movements' },
  '/viewer/stock-movements': { group: 'Insights', title: 'Stock Movements' },
  '/admin/reports': { group: 'Insights', title: 'Reports & Traceability' },
  '/viewer/reports': { group: 'Insights', title: 'Reports & Traceability' },
  '/admin/alerts': { group: 'Insights', title: 'Operational Alerts' },
  '/admin/users': { group: 'Administration', title: 'User Management' },
  '/admin/security': { group: 'Administration', title: 'Security Log' },
  '/admin/settings': { group: 'Administration', title: 'Settings' },
  '/profile': { group: 'Account', title: 'My Profile' },
  '/change-password': { group: 'Account', title: 'Change Password' },
  '/reset-password': { group: 'Account', title: 'Set a New Password' },
};

export const ErpLayout: React.FC = () => {
  const { user, selectedLocation, setSelectedLocation, logout } = useAuth();
  const { connected } = useRealtime();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar-collapsed') === 'true');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('sidebar-groups');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Global search state (Ctrl+K)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const quickRef = useRef<HTMLDivElement>(null);

  const role = user?.role || 'staff';
  const isViewer = role === 'viewer';
  const canWrite = role === 'admin' || role === 'staff' || role === 'operator';
  const sections =
    role === 'admin' ? ADMIN_SECTIONS : role === 'viewer' ? VIEWER_SECTIONS : STAFF_SECTIONS;

  const homeRoute = role === 'admin' ? '/admin/dashboard' : role === 'viewer' ? '/viewer/dashboard' : '/operations';

  const breadcrumbs = useMemo<BreadcrumbItem[]>(() => {
    const items: BreadcrumbItem[] = [{ label: 'Tracker ERP', to: homeRoute }];
    if (location.pathname.startsWith('/parts/')) {
      const uidPart = decodeURIComponent(location.pathname.replace('/parts/', '').split('/')[0] || '');
      items.push({
        label: 'Parts & UID Registry',
        to: role === 'admin' ? '/admin/parts' : role === 'viewer' ? '/viewer/parts' : '/operations/parts',
      });
      items.push({ label: uidPart || 'Part Profile' });
      return items;
    }
    const meta = ROUTE_TITLES[location.pathname];
    if (meta) {
      if (meta.group !== 'Workspace') items.push({ label: meta.group });
      items.push({ label: meta.title });
    }
    return items;
  }, [location.pathname, homeRoute, role]);

  useEffect(() => {
    localStorage.setItem('sidebar-collapsed', String(collapsed));
  }, [collapsed]);

  useEffect(() => {
    try {
      localStorage.setItem('sidebar-groups', JSON.stringify(collapsedGroups));
    } catch {}
  }, [collapsedGroups]);

  useEffect(() => {
    const activeSection = sections.find((sec) =>
      sec.items.some(
        (item) =>
          location.pathname === item.to ||
          (item.to !== '/operations' && item.to !== '/scan' && location.pathname.startsWith(item.to + '/'))
      )
    );
    if (activeSection && collapsedGroups[activeSection.id]) {
      setCollapsedGroups((prev) => ({ ...prev, [activeSection.id]: false }));
    }
    setMobileOpen(false);
    setMobileSearchOpen(false);
    setDropdownOpen(false);
    setQuickOpen(false);
    setSearchQuery('');
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMobileSearchOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 20);
      } else if (e.key === 'Escape') {
        setDropdownOpen(false);
        setQuickOpen(false);
        setMobileOpen(false);
        setMobileSearchOpen(false);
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
    }, 220);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
      if (quickRef.current && !quickRef.current.contains(e.target as Node)) {
        setQuickOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    // Revokes the session on the server and clears the cookies before leaving the page.
    await logout();
    navigate('/login', { replace: true });
  };

  const toggleGroup = (id: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const userInitials = user?.name
    ? user.name
        .split(' ')
        .map((n: string) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : 'TR';

  const basePath = role === 'viewer' ? '/viewer' : '/admin';

  const hasAnyResults =
    searchResults &&
    ((searchResults.parts?.length || 0) > 0 ||
      (searchResults.inward_dcs?.length || 0) > 0 ||
      (searchResults.outward_dcs?.length || 0) > 0 ||
      (searchResults.parties?.length || 0) > 0 ||
      (searchResults.shipments?.length || 0) > 0);

  return (
    <div className="min-h-screen bg-[#F4F6F8] dark:bg-[#0B1220] flex text-[#172033] dark:text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:bg-[#17243A] focus:text-white focus:px-3 focus:py-2 focus:rounded-md focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* ── COLLAPSIBLE INDUSTRIAL NAVY SIDEBAR ──────────────── */}
      <aside
        aria-label="Primary navigation"
        className={`
          fixed inset-y-0 left-0 z-40 bg-[#17243A] dark:bg-[#0D1626] flex flex-col
          transition-sidebar border-r border-slate-800 dark:border-[#24344D] shadow-sidebar
          ${collapsed ? 'w-[272px] max-w-[85vw] lg:w-16' : 'w-[272px] max-w-[85vw] lg:w-[248px]'}
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}
          lg:translate-x-0
        `}
      >
        {/* Brand */}
        <div
          className={`flex items-center ${
            collapsed ? 'justify-between px-4 lg:justify-center lg:px-0 h-[54px]' : 'justify-between gap-2.5 px-4 h-[54px]'
          } border-b border-slate-800/90 dark:border-[#24344D] shrink-0`}
        >
          <Link
            to={homeRoute}
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 min-w-0"
          >
            <div className="w-8 h-8 bg-[#2563EB] rounded-md flex items-center justify-center shrink-0 shadow-sm">
              <QrCode className="w-4 h-4 text-white" aria-hidden="true" />
            </div>
            <div className={`overflow-hidden leading-tight ${collapsed ? 'lg:hidden' : ''}`}>
              <span className="font-bold text-white text-sm tracking-tight block">
                Tracker <span className="text-blue-400">ERP</span>
              </span>
              <span className="text-[10px] text-slate-400 font-mono uppercase tracking-wider">
                Parts Traceability
              </span>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-md text-slate-300 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Mobile Facility Selector inside Drawer */}
        {user?.assigned_locations && user.assigned_locations.length > 0 && (
          <div className="sm:hidden mx-2.5 mt-2.5 flex items-center gap-2 bg-white/5 border border-white/10 rounded-md px-2.5 py-2 text-xs text-slate-200">
            <MapPin className="w-4 h-4 text-blue-400 shrink-0" aria-hidden="true" />
            {user.assigned_locations.length > 1 || role === 'admin' ? (
              <select
                value={selectedLocation}
                onChange={(e) => setSelectedLocation(e.target.value)}
                aria-label="Active facility selector mobile"
                className="bg-transparent text-white text-xs font-mono font-semibold flex-1 min-w-0 focus:outline-none !min-h-[36px]"
              >
                {user.assigned_locations.map((loc) => (
                  <option key={loc} value={loc} className="bg-[#17243A] text-white">
                    {loc}
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-mono font-semibold truncate">{selectedLocation || user.assigned_locations[0]}</span>
            )}
          </div>
        )}

        {/* Read-Only Viewer Banner */}
        {isViewer && !collapsed && (
          <div className="mx-2.5 mt-2.5 flex items-center gap-2 bg-white/5 border border-white/10 text-slate-200 rounded-md px-2.5 py-2">
            <Eye className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-300 block">Read-Only Mode</span>
              <span className="text-[10px] text-slate-400 block truncate">Audit &amp; Inspection View</span>
            </div>
          </div>
        )}

        {/* Collapsible Nav Sections */}
        <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5" aria-label="Module links">
          {sections.map((section) => {
            const isGroupCollapsed = Boolean(collapsedGroups[section.id]);
            const visibleItems = section.items.filter((i) => !i.adminOnly || role === 'admin');
            if (visibleItems.length === 0) return null;

            return (
              <div key={section.id}>
                {!collapsed ? (
                  <button
                    type="button"
                    onClick={() => toggleGroup(section.id)}
                    aria-expanded={!isGroupCollapsed}
                    className="sidebar-section-label focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#3B82F6]"
                  >
                    <span>{section.label}</span>
                    <ChevronDown
                      className={`w-3 h-3 text-slate-500 transition-transform duration-150 ${
                        isGroupCollapsed ? '-rotate-90' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                ) : (
                  <div className="my-2 border-t border-slate-800/80" />
                )}

                {(!isGroupCollapsed || collapsed) && (
                  <div className="space-y-0.5">
                    {visibleItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.to === '/operations' || item.to === '/scan'}
                          onClick={() => setMobileOpen(false)}
                          title={collapsed ? item.label : undefined}
                          className={({ isActive }) =>
                            `sidebar-link ${isActive ? 'active' : ''} ${
                              collapsed ? 'lg:justify-center lg:px-0 lg:w-full lg:h-9 lg:!border-l-0' : ''
                            }`
                          }
                        >
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>{item.label}</span>
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* User Profile + Sidebar Toggle */}
        <div className="shrink-0 border-t border-slate-800/90 dark:border-[#24344D] p-2 space-y-1">
          {!collapsed ? (
            <div className="flex items-center gap-1.5 px-2 py-2 rounded-md bg-white/5 border border-white/10">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  navigate('/profile');
                }}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded min-h-[40px] hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
                title="View account profile"
              >
                <div className="w-8 h-8 rounded bg-[#2563EB] flex items-center justify-center text-white text-[11px] font-bold shrink-0">
                  {userInitials}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-white text-xs font-semibold truncate">{user?.full_name || user?.name || user?.username}</div>
                  <div className="text-blue-300 text-[10px] font-mono uppercase">{role}</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  navigate('/change-password');
                }}
                title="Change password"
                aria-label="Change password"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-white transition-colors p-1.5 shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-red-400 transition-colors p-1.5 shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="sidebar-link justify-center px-0 w-full h-9 hover:text-red-400"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="hidden lg:flex sidebar-link justify-center px-0 w-full h-8 text-slate-400 hover:text-white"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" aria-hidden="true" /> : <ChevronLeft className="w-4 h-4" aria-hidden="true" />}
          </button>
        </div>
      </aside>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-[#0B1220]/65 z-30 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ── MAIN WORKSPACE ───────────────────────────────────── */}
      <div
        className={`flex-1 flex flex-col min-h-screen min-w-0 transition-sidebar ${
          collapsed ? 'lg:pl-16' : 'lg:pl-[248px]'
        }`}
      >
        {/* Sticky Enterprise Top Bar */}
        <header className="sticky top-0 z-20 bg-white dark:bg-[#111C2E] border-b border-[#E2E8F0] dark:border-[#24344D] h-[54px] flex items-center px-2.5 sm:px-5 gap-1.5 sm:gap-3">
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center p-2 text-[#64748B] dark:text-slate-300 hover:text-[#172033] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#17243A] rounded-md transition-colors shrink-0"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
          </button>

          {/* Compact Brand Link on Mobile (< sm) */}
          <Link to={homeRoute} className="sm:hidden flex items-center gap-2 min-w-0 shrink-0 mr-auto">
            <div className="w-7 h-7 bg-[#2563EB] rounded flex items-center justify-center shrink-0">
              <QrCode className="w-3.5 h-3.5 text-white" aria-hidden="true" />
            </div>
            <span className="font-bold text-xs text-[#172033] dark:text-white tracking-tight truncate">
              Tracker <span className="text-[#2563EB]">ERP</span>
            </span>
          </Link>

          {/* Breadcrumbs (Desktop) */}
          <div className="hidden xl:flex items-center min-w-0 pr-2 border-r border-[#E2E8F0] dark:border-[#24344D]">
            <Breadcrumbs items={breadcrumbs} />
          </div>

          {/* Mobile Search Toggle (< sm) */}
          <button
            type="button"
            onClick={() => {
              setMobileSearchOpen((v) => !v);
              setTimeout(() => searchInputRef.current?.focus(), 40);
            }}
            aria-label="Toggle search"
            aria-expanded={mobileSearchOpen}
            className="sm:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-md border border-[#E2E8F0] dark:border-[#24344D] bg-[#F8FAFC] dark:bg-[#17243A] text-[#64748B] dark:text-slate-300 hover:text-[#172033] dark:hover:text-white shrink-0"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
          </button>

          {/* Global UID / DC / Party Search Bar (inline >= sm, slide-down full-width on < sm) */}
          <div
            ref={searchRef}
            className={`${
              mobileSearchOpen
                ? 'fixed left-0 right-0 top-[54px] z-30 bg-white dark:bg-[#111C2E] border-b border-[#E2E8F0] dark:border-[#24344D] p-2.5 shadow-lg sm:static sm:p-0 sm:bg-transparent sm:border-0 sm:shadow-none'
                : 'hidden sm:block'
            } sm:relative flex-1 sm:max-w-md lg:max-w-lg`}
          >
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#64748B] pointer-events-none" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                role="combobox"
                aria-expanded={dropdownOpen}
                aria-label="Global search for Part UID, Name, Challan, Client or Vendor"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchQuery.trim().toUpperCase().startsWith('PRT-')) {
                    setDropdownOpen(false);
                    setMobileSearchOpen(false);
                    navigate(`/parts/${encodeURIComponent(searchQuery.trim().toUpperCase())}`);
                  }
                }}
                placeholder="Search UID, Part, DC, Client or Vendor..."
                className="w-full bg-[#F8FAFC] dark:bg-[#0B1220] border border-[#E2E8F0] dark:border-[#24344D] rounded-md pl-8 pr-9 py-1.5 sm:h-8 text-xs text-[#172033] dark:text-slate-100 placeholder-[#64748B] focus-visible:outline-none focus-visible:bg-white dark:focus-visible:bg-[#0F172A] focus-visible:ring-2 focus-visible:ring-[#2563EB]/25 focus-visible:border-[#2563EB]"
              />
              {searchQuery && !isSearching && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults(null);
                    setDropdownOpen(false);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-0.5 rounded"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              {isSearching && (
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2" aria-hidden="true">
                  <div className="w-3.5 h-3.5 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </div>

            {dropdownOpen && searchResults && (
              <div
                role="listbox"
                className="absolute left-0 right-0 top-full mt-1.5 bg-white dark:bg-[#111C2E] rounded-lg shadow-2xl border border-[#E2E8F0] dark:border-[#24344D] p-2 z-50 max-h-96 overflow-y-auto space-y-2 fade-in"
              >
                {searchResults.parts?.length > 0 && (
                  <div>
                    <span className="text-[10px] font-bold text-[#64748B] dark:text-slate-400 uppercase tracking-wider px-2 py-0.5 block">
                      Serialized Parts &amp; UIDs
                    </span>
                    {searchResults.parts.map((p: any) => (
                      <Link
                        key={p.id}
                        to={`/parts/${encodeURIComponent(p.uid || p.id)}`}
                        onClick={() => setDropdownOpen(false)}
                        className="flex items-center justify-between p-2 rounded hover:bg-slate-50 dark:hover:bg-[#17243A] text-xs text-[#172033] dark:text-slate-200 transition"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Box className="w-3.5 h-3.5 text-[#2563EB] shrink-0" aria-hidden="true" />
                          <span className="font-mono font-bold">{p.uid || p.id}</span>
                          <span className="text-[#64748B] dark:text-slate-400 truncate">{p.name}</span>
                        </div>
                        <span className="text-[10px] text-[#64748B] dark:text-slate-400 font-mono shrink-0 ml-2">
                          {p.current_location} · {p.status}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}

                {searchResults.parties?.length > 0 && (
                  <div>
                    <span className="text-[10px] font-bold text-[#64748B] dark:text-slate-400 uppercase tracking-wider px-2 py-0.5 block">
                      Clients &amp; Vendors
                    </span>
                    {searchResults.parties.map((bp: any) => (
                      <Link
                        key={bp.id}
                        to={role === 'viewer' ? '/viewer/parties' : role === 'admin' ? '/admin/parties' : '/operations/parts'}
                        onClick={() => setDropdownOpen(false)}
                        className="flex items-center justify-between p-2 rounded hover:bg-slate-50 dark:hover:bg-[#17243A] text-xs text-[#172033] dark:text-slate-200 transition"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Building2 className="w-3.5 h-3.5 text-[#2563EB] shrink-0" aria-hidden="true" />
                          <span className="font-mono font-bold">{bp.code}</span>
                          <span className="truncate">{bp.name}</span>
                        </div>
                        <span className="text-[10px] font-mono uppercase text-[#64748B] dark:text-slate-400 shrink-0 ml-2">
                          {bp.type}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}

                {searchResults.inward_dcs?.length > 0 && (
                  <div>
                    <span className="text-[10px] font-bold text-[#64748B] dark:text-slate-400 uppercase tracking-wider px-2 py-0.5 block">
                      Inward Delivery Challans
                    </span>
                    {searchResults.inward_dcs.map((dc: any) => (
                      <Link
                        key={dc.id}
                        to={role === 'viewer' ? '/viewer/inward-dcs' : '/operations/inward'}
                        onClick={() => setDropdownOpen(false)}
                        className="flex items-center justify-between p-2 rounded hover:bg-slate-50 dark:hover:bg-[#17243A] text-xs text-[#172033] dark:text-slate-200 transition"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <ArrowDownLeft className="w-3.5 h-3.5 text-[#16A34A] shrink-0" aria-hidden="true" />
                          <span className="font-mono font-bold">{dc.dc_number}</span>
                          {dc.purpose && <span className="text-[#64748B] dark:text-slate-400 truncate">{dc.purpose}</span>}
                        </div>
                        <span className="text-[10px] text-[#64748B] dark:text-slate-400 font-mono shrink-0 ml-2">
                          {dc.facility} · {dc.status}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}

                {searchResults.outward_dcs?.length > 0 && (
                  <div>
                    <span className="text-[10px] font-bold text-[#64748B] dark:text-slate-400 uppercase tracking-wider px-2 py-0.5 block">
                      Outward Delivery Challans
                    </span>
                    {searchResults.outward_dcs.map((dc: any) => (
                      <Link
                        key={dc.id}
                        to={role === 'viewer' ? '/viewer/outward-dcs' : '/operations/outward'}
                        onClick={() => setDropdownOpen(false)}
                        className="flex items-center justify-between p-2 rounded hover:bg-slate-50 dark:hover:bg-[#17243A] text-xs text-[#172033] dark:text-slate-200 transition"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#2563EB] shrink-0" aria-hidden="true" />
                          <span className="font-mono font-bold">{dc.dc_number}</span>
                          {dc.purpose && <span className="text-[#64748B] dark:text-slate-400 truncate">{dc.purpose}</span>}
                        </div>
                        <span className="text-[10px] text-[#64748B] dark:text-slate-400 font-mono shrink-0 ml-2">
                          {dc.facility} · {dc.status}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}

                {searchResults.shipments?.length > 0 && role !== 'staff' && role !== 'operator' && (
                  <div>
                    <span className="text-[10px] font-bold text-[#64748B] dark:text-slate-400 uppercase tracking-wider px-2 py-0.5 block">
                      Legacy Shipments
                    </span>
                    {searchResults.shipments.map((s: any) => (
                      <Link
                        key={s.id}
                        to={`${basePath}/shipments/${encodeURIComponent(s.id)}`}
                        onClick={() => setDropdownOpen(false)}
                        className="flex items-center justify-between p-2 rounded hover:bg-slate-50 dark:hover:bg-[#17243A] text-xs text-[#172033] dark:text-slate-200 transition"
                      >
                        <div className="flex items-center gap-2">
                          <Truck className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
                          <span className="font-mono font-bold">{s.challan_number}</span>
                        </div>
                        <span className="text-[10px] text-[#64748B] dark:text-slate-400">{s.status}</span>
                      </Link>
                    ))}
                  </div>
                )}

                {!hasAnyResults && (
                  <p className="text-center py-4 text-xs text-[#64748B] dark:text-slate-400">
                    No matching UIDs, parts, challans, clients, or vendors found.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex-1 hidden md:block" />

          {/* Quick Actions Menu */}
          <div ref={quickRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setQuickOpen((v) => !v)}
              className="btn btn-sm btn-primary min-h-[40px] sm:min-h-0 sm:h-8 px-2.5"
              aria-expanded={quickOpen}
              aria-haspopup="menu"
              aria-label="Quick Action"
            >
              <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Quick Action</span>
              <ChevronDown className="w-3 h-3 opacity-80 hidden sm:inline" aria-hidden="true" />
            </button>

            {quickOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-1.5 w-56 bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#24344D] rounded-lg shadow-xl p-1.5 z-50 fade-in space-y-0.5"
              >
                {canWrite && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setQuickOpen(false);
                        navigate('/operations/inward?new=1');
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium text-[#172033] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#17243A] text-left"
                    >
                      <ArrowDownLeft className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                      <span>New Inward Transaction</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setQuickOpen(false);
                        navigate('/operations/outward?new=1');
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium text-[#172033] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#17243A] text-left"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                      <span>New Outward Dispatch</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setQuickOpen(false);
                        navigate('/scan');
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium text-[#172033] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#17243A] text-left"
                    >
                      <QrCode className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                      <span>Scan UID / QR Code</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setQuickOpen(false);
                    navigate(role === 'viewer' ? '/viewer/parts' : role === 'admin' ? '/admin/parts' : '/operations/parts');
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium text-[#172033] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#17243A] text-left"
                >
                  <Search className="w-3.5 h-3.5 text-[#64748B] dark:text-slate-400" aria-hidden="true" />
                  <span>Find a Part / UID</span>
                </button>
              </div>
            )}
          </div>

          {/* Assigned Facility Selector */}
          {user?.assigned_locations && user.assigned_locations.length > 0 && (
            <div className="hidden sm:flex items-center gap-1.5 bg-[#F8FAFC] dark:bg-[#0B1220] border border-[#E2E8F0] dark:border-[#24344D] rounded-md px-2 py-1 text-xs shrink-0 h-8">
              <MapPin className="w-3.5 h-3.5 text-[#2563EB] shrink-0" aria-hidden="true" />
              {user.assigned_locations.length > 1 || role === 'admin' ? (
                <select
                  value={selectedLocation}
                  onChange={(e) => setSelectedLocation(e.target.value)}
                  className="bg-transparent text-[#172033] dark:text-slate-100 text-xs font-mono font-semibold focus:outline-none cursor-pointer"
                  aria-label="Active facility selector"
                >
                  {user.assigned_locations.map((loc) => (
                    <option key={loc} value={loc} className="bg-white dark:bg-[#111C2E]">
                      {loc}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-[#172033] dark:text-slate-100 font-mono font-semibold">{selectedLocation || user.assigned_locations[0]}</span>
              )}
            </div>
          )}

          {/* Theme Switcher */}
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
            aria-label={theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
            className="p-1.5 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 sm:h-8 sm:w-8 rounded-md border border-[#E2E8F0] dark:border-[#24344D] bg-[#F8FAFC] dark:bg-[#17243A] text-[#64748B] dark:text-slate-300 hover:text-[#172033] dark:hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
          </button>

          {/* Compact Mobile User Profile Button (< md) */}
          <button
            type="button"
            onClick={() => navigate('/profile')}
            aria-label="View profile"
            title="My Profile"
            className="md:hidden min-h-[40px] min-w-[40px] rounded-md bg-[#2563EB] text-white text-[11px] font-bold flex items-center justify-center shrink-0"
          >
            {userInitials}
          </button>

          {/* Telemetry connection indicator */}
          <span
            title={connected ? 'Real-time updates connected' : 'Standard HTTP sync'}
            className={`hidden xl:inline-flex items-center gap-1.5 px-2 py-1 h-8 rounded-md text-[11px] font-medium border ${
              connected
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/30'
                : 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0] dark:bg-[#17243A] dark:text-slate-400 dark:border-[#24344D]'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-[#16A34A]' : 'bg-slate-400'}`} aria-hidden="true" />
            {connected ? 'Live' : 'Sync'}
          </span>

          {/* Profile & Role badge */}
          <div className="hidden md:flex items-center gap-1.5 text-xs border-l border-[#E2E8F0] dark:border-[#24344D] pl-3 shrink-0">
            <ShieldCheck className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
            <span className="font-semibold text-[#172033] dark:text-slate-100 max-w-[130px] truncate">{user?.name || user?.username}</span>
            <span className="badge badge-navy uppercase text-[10px]">{role}</span>
          </div>

          <button
            type="button"
            onClick={() => navigate('/change-password')}
            className="hidden sm:flex items-center gap-1.5 text-xs text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60 px-2 py-1.5 rounded-md transition-colors font-medium"
            title="Change password"
            aria-label="Change password"
          >
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="hidden sm:flex items-center gap-1.5 text-xs text-[#64748B] dark:text-slate-400 hover:text-[#DC2626] dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 px-2 py-1.5 rounded-md transition-colors font-medium"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">Sign out</span>
          </button>
        </header>

        {/* Workspace Content */}
        <main id="main-content" className="flex-1 p-3.5 sm:p-5 lg:p-6 max-w-[1440px] w-full mx-auto">
          <ErrorBoundary key={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
};
