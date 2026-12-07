import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { BarcodeScanner } from '../../components/Scanner/BarcodeScanner';
import { PartRegisterModal } from '../../components/parts/PartRegisterModal';
import { playSuccessSound, playErrorSound } from '../../components/AudioFeedback';
import { apiRequest } from '../../api/client';
import { db } from '../../db/indexedDB';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  History,
  WifiOff,
  RefreshCw,
  AlertOctagon,
  Package,
  Truck,
  Printer,
  Plus,
  ChevronRight,
  CheckCircle2,
  ArrowDownLeft,
  ArrowUpRight,
  ShieldCheck,
  QrCode
} from 'lucide-react';
import { Button, PageHeader, Section, StatusBadge } from '../../components/ui';

type ScanContextMode = 'passport' | 'dispatch' | 'return' | 'inspect';

export const ScanHome: React.FC = () => {
  const { user, selectedLocation } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [scanMode, setScanMode] = useState<ScanContextMode>('passport');
  const [verifying, setVerifying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verifiedPreview, setVerifiedPreview] = useState<any | null>(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [recentScans, setRecentScans] = useState<Array<{ id: string; name?: string; status?: string; time: string }>>(() => {
    try {
      const saved = localStorage.getItem('recent_scans');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const pendingScans = useLiveQuery(() => db.offlineScans.where('synced').equals(0).count()) || 0;

  useEffect(() => {
    async function syncOfflineQueue() {
      if (!isOnline) return;
      const unsynced = await db.offlineScans.where('synced').equals(0).toArray();
      if (unsynced.length === 0) return;

      for (const item of unsynced) {
        try {
          await apiRequest('/scans/record', {
            method: 'POST',
            body: JSON.stringify({
              client_event_id: item.client_event_id,
              qr_payload: item.qr_payload,
              part_id: item.part_id,
              action: item.action,
              location: item.location,
              device: item.device,
              destination: item.destination,
              vehicle_number: item.vehicle_number,
              driver_name: item.driver_name,
              driver_phone: item.driver_phone,
              quantity: item.quantity,
              condition: item.condition,
              inspection_result: item.inspection_result,
              notes: item.notes,
              offline_flag: true,
            }),
          });
          if (item.id) {
            await db.offlineScans.update(item.id, { synced: true });
          }
        } catch (e) {
          console.error('Offline sync error', e);
        }
      }
      toast.success('Offline Queue Synchronized', `Synced ${unsynced.length} pending shop-floor scan(s).`);
    }

    if (isOnline) {
      syncOfflineQueue();
    }
  }, [isOnline]);

  const recordRecentScan = (partId: string, name?: string, status?: string) => {
    const entry = {
      id: partId,
      name: name || 'Mechanical Component',
      status,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    const updated = [entry, ...recentScans.filter((s) => s.id !== partId)].slice(0, 6);
    setRecentScans(updated);
    try {
      localStorage.setItem('recent_scans', JSON.stringify(updated));
    } catch {}
  };

  const handleScan = async (rawCode: string) => {
    if (verifying) return;
    setVerifying(true);
    setErrorMessage(null);

    try {
      const result = await apiRequest('/scans/verify-code', {
        method: 'POST',
        body: JSON.stringify({ qr_payload: rawCode }),
      });

      if (result.type === 'challan') {
        playSuccessSound();
        navigate('/scan/batch', { state: { challanShipment: result, fromChallanQr: true } });
        return;
      }

      if (result.part && (result.uid || result.part.uid || result.part.id)) {
        const resolvedUid = result.uid || result.part.uid || result.part.id;
        const unitStatus = result.part.status;

        // Context-aware duplicate-operation guard
        if (scanMode === 'dispatch' && ['Dispatched', 'In Transit', 'Lost', 'Retired', 'Quarantined'].includes(unitStatus)) {
          playErrorSound();
          setVerifiedPreview(result.part);
          setErrorMessage(
            `Duplicate dispatch blocked: Part ${resolvedUid} currently has status "${unitStatus}". Switch to "Receive Return" or inspect its Digital Part Passport.`
          );
          return;
        }

        playSuccessSound();
        recordRecentScan(resolvedUid, result.part.name, unitStatus);
        toast.success('QR Verified', `${resolvedUid} (${unitStatus})`);

        navigate(`/parts/${encodeURIComponent(resolvedUid)}`, {
          state: { part: result.part, rawCode, intendedAction: scanMode },
        });
      } else {
        throw new Error('Unrecognized component payload format');
      }
    } catch (err: any) {
      playErrorSound();
      setErrorMessage(
        err.message || 'QR verification failed. Part does not match signed cryptographic signature or record.'
      );
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Shop-Floor QR Scanner & Lookup"
        subtitle={`Context-aware QR identification for facility ${selectedLocation || user?.assigned_locations?.[0] || 'PLANT-1'}`}
        badge={
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${
              isOnline
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}
          >
            {isOnline ? <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> : <WifiOff className="w-3 h-3" />}
            {isOnline ? 'Online Ready' : 'Offline Queueing'}
          </span>
        }
        action={
          <>
            <Button variant="secondary" size="sm" onClick={() => navigate('/scan/labels')} leftIcon={<Printer className="w-3.5 h-3.5" />}>
              Thermal Labels
            </Button>
            <Button variant="primary" size="sm" onClick={() => setShowRegisterModal(true)} leftIcon={<Plus className="w-3.5 h-3.5" />}>
              Register Part & QR
            </Button>
          </>
        }
      />

      {pendingScans > 0 && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-600 animate-spin" />
            <span>{pendingScans} scan transaction(s) queued offline in IndexedDB — waiting for sync.</span>
          </div>
          <span className="badge badge-amber uppercase text-[10px]">Auto-Sync</span>
        </div>
      )}

      {/* Context Mode Selector */}
      <div className="card p-3.5">
        <span className="label mb-2">Scan Workflow Context</span>
        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-4 gap-2">
          {([
            { id: 'passport', label: 'Inspect Passport', sub: 'Full UID dossier & actions', icon: QrCode },
            { id: 'dispatch', label: 'Outward Dispatch', sub: 'Guard against double-dispatch', icon: ArrowUpRight },
            { id: 'return', label: 'Return Receipt', sub: 'Link to open outward DC', icon: ArrowDownLeft },
            { id: 'inspect', label: 'Quality Check', sub: 'Update QC verdict / bin', icon: ShieldCheck },
          ] as const).map((m) => {
            const Icon = m.icon;
            const active = scanMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setScanMode(m.id);
                  setErrorMessage(null);
                }}
                className={`p-2.5 rounded-lg border text-left transition flex items-start gap-2.5 ${
                  active
                    ? 'bg-[#17243A] dark:bg-[#2563EB] text-white border-[#17243A] dark:border-[#2563EB] shadow-sm'
                    : 'bg-[#F8FAFC] dark:bg-[#17243A] text-[#172033] dark:text-slate-200 border-[#E2E8F0] dark:border-[#24344D] hover:bg-slate-100 dark:hover:bg-[#1E2E4A]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${active ? 'text-sky-300' : 'text-slate-500'}`} />
                <div className="min-w-0">
                  <div className="text-xs font-bold leading-tight">{m.label}</div>
                  <div className={`text-[10px] mt-0.5 ${active ? 'text-slate-300' : 'text-slate-500'}`}>{m.sub}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split: Scanner Left, Recent & Shortcuts Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 card p-3.5 sm:p-5 space-y-4">
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-start gap-2.5 fade-in">
              <AlertOctagon className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <strong className="block font-bold">Scan Verification Alert</strong>
                <span className="mt-0.5 block">{errorMessage}</span>
                {verifiedPreview && (
                  <button
                    type="button"
                    onClick={() => navigate(`/parts/${encodeURIComponent(verifiedPreview.uid || verifiedPreview.id)}`)}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#0F172A] underline"
                  >
                    Open Passport for {verifiedPreview.uid || verifiedPreview.id} →
                  </button>
                )}
              </div>
              <button onClick={() => setErrorMessage(null)} className="text-red-500 hover:text-red-800 font-bold">
                ×
              </button>
            </div>
          )}

          {verifying && (
            <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-sky-700" />
              <span className="font-semibold">Verifying cryptographic signature & ledger state...</span>
            </div>
          )}

          <BarcodeScanner onScan={handleScan} />
        </div>

        <div className="lg:col-span-5 space-y-4">
          {/* Operational Shortcuts */}
          <Section title="Operational Shortcuts" subtitle="Quick shop-floor tools">
            <div className="p-3.5 space-y-2">
              {[
                { to: '/operations/parts', icon: Package, title: 'Parts & UID Lookup', sub: 'Browse registered units & passports' },
                { to: '/operations/labels', icon: QrCode, title: 'Thermal Label Generator', sub: 'Print 50×30mm & 75×50mm QR tags' },
                { to: '/operations/inward', icon: ArrowDownLeft, title: 'Inward Receiving DCs', sub: 'Receive vendor deliveries' },
                { to: '/operations/outward', icon: ArrowUpRight, title: 'Outward Dispatch DCs', sub: 'Allocate units to outbound challan' },
              ].map((s) => {
                const Icon = s.icon;
                return (
                  <button
                    key={s.to}
                    type="button"
                    onClick={() => navigate(s.to)}
                    className="w-full p-2.5 rounded-lg border border-[#E2E8F0] dark:border-[#24344D] bg-[#F8FAFC] dark:bg-[#17243A] hover:bg-slate-100 dark:hover:bg-[#1E2E4A] flex items-center justify-between text-left transition"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-md bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#24344D] text-[#2563EB]">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-xs font-bold text-[#172033] dark:text-white block">{s.title}</span>
                        <span className="text-[11px] text-[#64748B] dark:text-slate-400">{s.sub}</span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </button>
                );
              })}
            </div>
          </Section>

          {/* Recent Component Lookups */}
          <Section title="Recent Verified Lookups" subtitle="Instant jump back to unit passports">
            {recentScans.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                <CheckCircle2 className="w-6 h-6 mx-auto mb-1.5 text-slate-300" />
                Recent scanned UIDs will appear here for fast re-access.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentScans.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => navigate(`/parts/${encodeURIComponent(s.id)}`)}
                    className="px-4 py-2.5 hover:bg-slate-50 flex items-center justify-between cursor-pointer text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Package className="w-4 h-4 text-[#0F172A] shrink-0" />
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-[#0F172A] block">{s.id}</span>
                        <span className="text-[11px] text-slate-500 truncate block">{s.name}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {s.status && <StatusBadge status={s.status} dot={false} />}
                      <span className="text-[10px] font-mono text-slate-400">{s.time}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>
        </div>
      </div>

      <PartRegisterModal open={showRegisterModal} onClose={() => setShowRegisterModal(false)} />
    </div>
  );
};
