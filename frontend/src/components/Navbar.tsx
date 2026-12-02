import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../api/client';
import {
  QrCode,
  LogOut,
  ShieldCheck,
  MapPin,
  Search,
  Box,
  Truck,
  Building,
  User as UserIcon,
  X,
  ChevronRight
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const { user, logout, selectedLocation, setSelectedLocation } = useAuth();
  const navigate = useNavigate();
  const basePath = user?.role === 'viewer' ? '/viewer' : '/admin';

  // Global search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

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

  // Click outside to close dropdown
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

  const handleSelectResult = (path: string) => {
    setDropdownOpen(false);
    setSearchQuery('');
    navigate(path);
  };

  return (
    <header className="bg-slate-900 border-b border-slate-800 text-white sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
        {/* Brand & Scan portal link */}
        <div className="flex items-center gap-3 shrink-0">
          <Link to="/" className="flex items-center gap-2.5 font-bold tracking-tight text-white hover:text-blue-400 transition">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/30">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <span className="text-base font-semibold block leading-tight">Precision Track</span>
              <span className="text-[10px] text-slate-400 font-mono tracking-widest uppercase">Parts Traceability</span>
            </div>
          </Link>

          {user && (
            <Link
              to="/scan"
              className="hidden sm:flex items-center gap-1.5 ml-3 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-600/30 transition"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Scan Portal</span>
            </Link>
          )}
        </div>

        {/* Global Search Bar (Only when logged in as Admin or Viewer) */}
        {user && user.role !== 'operator' && (
          <div ref={searchRef} className="relative flex-1 max-w-md hidden md:block">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Global search parts, challans, locations, serials..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => { if (searchResults) setDropdownOpen(true); }}
                className="w-full pl-9 pr-8 py-2 bg-slate-800/80 border border-slate-700/80 rounded-xl text-xs text-white placeholder-slate-400 focus:outline-none focus:border-blue-500 transition"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Dropdown Results */}
            {dropdownOpen && searchResults && (
              <div className="absolute left-0 right-0 top-full mt-2 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden z-50 divide-y divide-slate-800 max-h-[420px] overflow-y-auto">
                {/* Parts */}
                {searchResults.parts && searchResults.parts.length > 0 && (
                  <div className="p-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 py-1 block">
                      Mechanical Components ({searchResults.parts.length})
                    </span>
                    {searchResults.parts.map((p: any) => (
                      <button
                        key={p.id}
                        onClick={() => handleSelectResult(`${basePath}/parts/${p.id}`)}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-800/80 transition flex items-center justify-between text-xs group cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <Box className="w-4 h-4 text-blue-400 shrink-0" />
                          <div>
                            <span className="font-mono font-bold text-slate-200">{p.id}</span>
                            <span className="text-slate-400 ml-2">{p.name}</span>
                          </div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                          {p.status}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Shipments */}
                {searchResults.shipments && searchResults.shipments.length > 0 && (
                  <div className="p-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-purple-400 px-2 py-1 block">
                      Shipments & Challans ({searchResults.shipments.length})
                    </span>
                    {searchResults.shipments.map((s: any) => (
                      <button
                        key={s.id}
                        onClick={() => handleSelectResult(`${basePath}/shipments/${s.id}`)}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-800/80 transition flex items-center justify-between text-xs group cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <Truck className="w-4 h-4 text-purple-400 shrink-0" />
                          <div>
                            <span className="font-mono font-bold text-slate-200">{s.challan_number}</span>
                            <span className="text-slate-400 ml-2">{s.from_location} → {s.to_location}</span>
                          </div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-purple-300">
                          {s.status}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Locations */}
                {searchResults.locations && searchResults.locations.length > 0 && (
                  <div className="p-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 px-2 py-1 block">
                      Locations
                    </span>
                    {searchResults.locations.map((loc: any) => (
                      <button
                        key={loc.id}
                        onClick={() => handleSelectResult(`${basePath}/inventory?search=${encodeURIComponent(loc.name)}`)}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-800/80 transition flex items-center justify-between text-xs group cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <Building className="w-4 h-4 text-amber-400 shrink-0" />
                          <div>
                            <span className="font-semibold text-slate-200">{loc.name}</span>
                            <span className="text-slate-500 font-mono text-[10px] ml-2">{loc.id}</span>
                          </div>
                        </div>
                        <span className="text-[10px] text-slate-400 capitalize">{loc.type}</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Empty result */}
                {(!searchResults.parts?.length && !searchResults.shipments?.length && !searchResults.locations?.length) && (
                  <div className="p-6 text-center text-xs text-slate-400">
                    No matching records found for "{searchQuery}".
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* User & Location Controls */}
        {user && (
          <div className="flex items-center gap-3 shrink-0">
            {/* Location Selector */}
            {user.assigned_locations && user.assigned_locations.length > 0 && (
              <div className="flex items-center gap-1.5 bg-slate-800 border border-slate-700 rounded-xl px-2.5 py-1 text-xs">
                <MapPin className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <select
                  value={selectedLocation}
                  onChange={(e) => setSelectedLocation(e.target.value)}
                  className="bg-transparent text-slate-200 text-xs font-medium focus:outline-none cursor-pointer"
                >
                  {user.assigned_locations.map((loc) => (
                    <option key={loc} value={loc} className="bg-slate-900 text-white">
                      {loc}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* User Role Badge */}
            <div className="hidden lg:flex items-center gap-2 text-xs bg-slate-800/80 border border-slate-700/60 rounded-xl px-3 py-1">
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
              <span className="font-semibold text-slate-200 capitalize">{user.role}</span>
              <span className="text-slate-500">|</span>
              <span className="text-slate-400 max-w-[120px] truncate">{user.name.split(' ')[0]}</span>
            </div>

            {/* Logout button */}
            <button
              onClick={handleLogout}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition touch-target flex items-center justify-center cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
