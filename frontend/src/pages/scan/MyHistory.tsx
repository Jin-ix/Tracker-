import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { ScanEvent } from '../../types';
import { ArrowLeft, Clock, MapPin, ChevronRight, Package, RefreshCw } from 'lucide-react';
import { Button, PageHeader, StatusBadge } from '../../components/ui';

export const MyHistory: React.FC = () => {
  const navigate = useNavigate();
  const [history, setHistory] = useState<ScanEvent[]>([]);
  const [loading, setLoading] = useState(true);

  const loadHistory = async () => {
    try {
      setLoading(true);
      const events = await apiRequest<ScanEvent[]>('/scans/my-history');
      setHistory(events);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <PageHeader
        title="Operator Scan History"
        subtitle="Personal trail of recent floor scans and lifecycle updates"
        action={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={loadHistory}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={() => navigate('/scan')}>
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Scanner</span>
            </Button>
          </div>
        }
      />

      {loading ? (
        <div className="card p-10 text-center text-slate-500 text-xs">Loading operator scan history...</div>
      ) : history.length === 0 ? (
        <div className="card p-10 text-center text-slate-500 text-xs">
          <Package className="w-8 h-8 mx-auto mb-2 opacity-50" />
          <span>No scans recorded under your account yet.</span>
        </div>
      ) : (
        <div className="space-y-3">
          {history.map((ev) => (
            <div
              key={ev.id}
              onClick={() => navigate(`/parts/${encodeURIComponent(ev.part_id)}`)}
              className="card p-4 space-y-2 hover:border-navy-600 cursor-pointer transition"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-navy-900 text-sm">{ev.part_id}</span>
                <StatusBadge status={ev.action} />
              </div>

              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span className="flex items-center gap-1 font-medium text-slate-800">
                  <MapPin className="w-3.5 h-3.5 text-navy-700" />
                  {ev.location}
                  {ev.destination && <span className="font-normal text-slate-500">→ {ev.destination}</span>}
                </span>
                <span className="flex items-center gap-1 font-mono text-[11px] text-slate-500">
                  <Clock className="w-3.5 h-3.5" />
                  {new Date(ev.timestamp).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>

              {ev.notes && (
                <p className="text-xs text-slate-600 pt-1.5 border-t border-slate-100 font-mono">
                  {ev.notes}
                </p>
              )}

              <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
                <span className="capitalize">{ev.device || 'Scanner'}</span>
                <span className="text-navy-700 font-medium flex items-center gap-0.5">
                  <span>Open Passport</span>
                  <ChevronRight className="w-3 h-3" />
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
