import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { Part, ScanEvent } from '../../types';
import {
  ArrowLeft,
  QrCode,
  Download,
  Clock,
  ShieldCheck,
  CheckCircle2,
  FileText,
  MapPin,
  Calendar,
  Layers,
  Paperclip,
  Truck,
  Building,
  User,
  ExternalLink,
  History,
  Activity,
  AlertTriangle
} from 'lucide-react';
import { Badge, Button, Card, Spinner } from '../../components/ui';

export const PartDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [part, setPart] = useState<Part | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadDetail() {
      try {
        setLoading(true);
        const res = await apiRequest<Part>(`/parts/${id}`);
        setPart(res);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }
    loadDetail();
  }, [id]);

  if (loading) {
    return (
      <div className="card p-16 text-center max-w-5xl mx-auto">
        <Spinner size="lg" className="mx-auto mb-3" />
        <p className="text-xs text-slate-500 font-medium">Loading comprehensive part record...</p>
      </div>
    );
  }

  if (!part) {
    return (
      <div className="card p-12 text-center max-w-lg mx-auto">
        <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-900 mb-1">Component Not Found</h2>
        <p className="text-xs text-slate-500 mb-4">No registered mechanical part exists with ID: {id}</p>
        <Button variant="primary" size="md" onClick={() => navigate(-1)}>
          Go Back
        </Button>
      </div>
    );
  }

  const p = part;
  const history: ScanEvent[] = p.movement_history || [];

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="p-2 hover:bg-slate-100 rounded-xl text-slate-500 hover:text-slate-900 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black text-slate-900 font-mono tracking-tight">{p.id}</h1>
              <span className={`badge font-bold text-[11px] ${
                p.status === 'In Stock' ? 'badge-green' :
                p.status === 'Dispatched' || p.status === 'In Transit' ? 'badge-purple' :
                p.status === 'Received' ? 'badge-blue' :
                p.status === 'Rejected' ? 'badge-red' :
                'badge-slate'
              }`}>
                {p.status}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">{p.name}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={`/api/parts/${p.id}/label.pdf`}
            target="_blank"
            rel="noreferrer"
            className="btn btn-primary btn-md text-xs shadow-sm"
          >
            <QrCode className="w-4 h-4" />
            <span>Print QR Label (50x30mm)</span>
          </a>
        </div>
      </div>

      {/* 2-Column Technical Specification Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Section 1: Identity & Technical Spec */}
        <div className="card p-6 space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 pb-2 border-b border-slate-100 flex items-center justify-between">
            <span>Identity & Technical Specification</span>
            <ShieldCheck className="w-4 h-4 text-blue-600" />
          </h2>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-slate-400 block mb-0.5">Part Number:</span>
              <span className="font-bold text-slate-900 font-mono text-sm">{p.part_number}</span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Engineering Revision:</span>
              <span className="font-bold text-slate-900 font-mono text-sm">Rev {p.revision}</span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Material Composition:</span>
              <span className="font-medium text-slate-800">{p.material || 'Standard Alloy'}</span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Lot / Heat Number:</span>
              <span className="font-mono font-bold text-slate-800">{p.lot || 'N/A'}</span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Serial Number:</span>
              <span className="font-mono font-medium text-slate-800">{p.serial || '—'}</span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Standard Pack Quantity:</span>
              <span className="font-bold text-slate-800">{p.quantity} Unit(s)</span>
            </div>
          </div>
        </div>

        {/* Section 2: Origin & Current Floor State */}
        <div className="card p-6 space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 pb-2 border-b border-slate-100 flex items-center justify-between">
            <span>Origin & Current Location</span>
            <MapPin className="w-4 h-4 text-emerald-600" />
          </h2>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-slate-400 block mb-0.5">Origin Facility:</span>
              <span className="font-semibold text-slate-800">{p.origin_location}</span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Current Location:</span>
              <span className="font-semibold text-blue-600 flex items-center gap-1 mt-0.5">
                <MapPin className="w-3.5 h-3.5" /> {p.current_location}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Manufactured On:</span>
              <span className="font-mono text-slate-800">{p.manufactured_on || 'Standard'}</span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Quality Inspection State:</span>
              <span className={`inline-block font-semibold mt-0.5 px-2 py-0.5 rounded text-[10px] ${
                p.quality_status === 'Passed' ? 'bg-emerald-100 text-emerald-800' :
                p.quality_status === 'Rejected' ? 'bg-red-100 text-red-800' :
                'bg-slate-100 text-slate-600'
              }`}>
                {p.quality_status || 'Pending'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Movement Timeline */}
      <div className="card p-6 space-y-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 pb-2 border-b border-slate-100 flex items-center justify-between">
          <span>Complete Movement & Scan Chronology</span>
          <History className="w-4 h-4 text-blue-600" />
        </h2>

        {history.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No movement scans logged yet for this component.
          </div>
        ) : (
          <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
            {history.map((ev, i) => (
              <div key={ev.id || i} className="relative">
                {/* Dot */}
                <div className={`absolute -left-6 top-1 w-3.5 h-3.5 rounded-full border-2 border-white ${
                  ev.action === 'Dispatch' ? 'bg-purple-600' :
                  ev.action === 'Receive' ? 'bg-green-600' :
                  ev.action === 'Inspect' ? 'bg-blue-600' :
                  'bg-slate-500'
                }`} />

                <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 text-xs">
                  <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
                    <span className="font-bold text-slate-900 uppercase tracking-wide">
                      {ev.action}
                    </span>
                    <span className="text-slate-400 font-mono text-[11px]">
                      {new Date(ev.timestamp).toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-slate-600 mt-1 flex-wrap">
                    <span className="flex items-center gap-1 font-semibold text-slate-800">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" /> {ev.location}
                      {ev.destination && <span className="font-normal text-slate-400">→ {ev.destination}</span>}
                    </span>
                    <span>•</span>
                    <span className="text-slate-500">Operator #{ev.user_id || 'System'}</span>
                    {ev.vehicle_number && (
                      <>
                        <span>•</span>
                        <span className="font-mono text-slate-600">Vehicle: {ev.vehicle_number}</span>
                      </>
                    )}
                  </div>

                  {ev.notes && (
                    <p className="mt-2 text-slate-700 bg-white p-2.5 rounded-lg border border-slate-200 text-[11px]">
                      {ev.notes}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
