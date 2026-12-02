import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Part } from '../../types';
import {
  ArrowLeft, Truck, CheckCircle, ShieldCheck, AlertTriangle, MapPin, ChevronRight
} from 'lucide-react';
import { Button, PageHeader, StatusBadge } from '../../components/ui';

export const ItemDetail: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { selectedLocation } = useAuth();

  const part: Part = location.state?.part;
  const rawCode: string = location.state?.rawCode || '';

  if (!part) {
    return (
      <div className="card p-10 text-center max-w-md mx-auto">
        <p className="text-slate-600 mb-4 text-sm">No component selected.</p>
        <Button variant="primary" size="md" onClick={() => navigate('/scan')}>
          Return to Scanner
        </Button>
      </div>
    );
  }

  const isRejected = part.status === 'Rejected' || part.quality_status === 'Rejected';
  const isAtDifferentLocation = part.current_location !== selectedLocation;
  const canDispatch = !isRejected && part.status !== 'Dispatched' && part.status !== 'In Transit';
  const canReceive = part.status === 'Dispatched' || part.status === 'In Transit';
  const canInspect = part.status === 'Received' || part.status === 'In Stock';

  return (
    <div className="max-w-lg mx-auto space-y-5">
      <PageHeader
        title="Component Scan Verification"
        subtitle="Context-aware operational routing for scanned component"
        action={
          <Button variant="secondary" size="sm" onClick={() => navigate('/scan')}>
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Scanner</span>
          </Button>
        }
      />

      {isRejected && (
        <div className="bg-red-50 border border-red-200 text-red-700 p-3.5 rounded-lg flex items-center gap-3 text-xs">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <p className="font-medium">Part is REJECTED. Cannot be dispatched or accepted without rework.</p>
        </div>
      )}

      {isAtDifferentLocation && canReceive && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 p-3.5 rounded-lg flex items-center gap-3 text-xs">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <p className="font-medium">
            Destination mismatch: Destined for {part.current_location}, but your workspace is {selectedLocation}.
          </p>
        </div>
      )}

      <div className="card p-5 space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <span className="font-mono text-xs font-bold text-navy-700 block mb-0.5">{part.id}</span>
            <h2 className="text-lg font-bold text-slate-900">{part.name}</h2>
            <p className="text-xs text-slate-500 font-mono">
              {part.part_number} (Rev {part.revision})
            </p>
          </div>
          <StatusBadge status={part.status} />
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs pt-3 border-t border-slate-200">
          <div>
            <span className="text-slate-500 block text-[11px]">Location</span>
            <span className="font-semibold text-slate-900 flex items-center gap-1 mt-0.5">
              <MapPin className="w-3.5 h-3.5 text-navy-700" />
              {part.current_location}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block text-[11px]">Material</span>
            <span className="font-medium text-slate-900">{part.material}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[11px]">Lot / Heat</span>
            <span className="font-mono text-slate-900">{part.lot}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[11px]">Quality</span>
            <span className="font-semibold text-emerald-700">{part.quality_status || 'Pending'}</span>
          </div>
        </div>
      </div>

      <div className="space-y-2.5">
        {canDispatch && (
          <button
            onClick={() => navigate('/scan/dispatch', { state: { part, rawCode } })}
            className="w-full p-4 rounded-xl card hover:border-navy-700 transition flex items-center justify-between text-left"
          >
            <div className="flex items-center gap-3">
              <Truck className="w-5 h-5 text-navy-700" />
              <div>
                <span className="font-semibold text-sm text-slate-900 block">Dispatch Component</span>
                <span className="text-xs text-slate-500">Transfer out to another facility</span>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </button>
        )}

        {canReceive && (
          <button
            onClick={() => navigate('/scan/receive', { state: { part, rawCode } })}
            className="w-full p-4 rounded-xl card hover:border-emerald-600 transition flex items-center justify-between text-left"
          >
            <div className="flex items-center gap-3">
              <CheckCircle className="w-5 h-5 text-emerald-600" />
              <div>
                <span className="font-semibold text-sm text-slate-900 block">Receive Component</span>
                <span className="text-xs text-slate-500">Acknowledge inward delivery</span>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </button>
        )}

        {canInspect && (
          <button
            onClick={() => navigate('/scan/inspect', { state: { part, rawCode } })}
            className="w-full p-4 rounded-xl card hover:border-blue-600 transition flex items-center justify-between text-left"
          >
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-blue-600" />
              <div>
                <span className="font-semibold text-sm text-slate-900 block">Inspect Component</span>
                <span className="text-xs text-slate-500">Log quality inspection verdict</span>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </button>
        )}

        <Button
          variant="primary"
          onClick={() => navigate(`/parts/${encodeURIComponent(part.id)}`)}
          className="w-full justify-center"
        >
          <span>Open Full Digital Part Passport</span>
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
};
