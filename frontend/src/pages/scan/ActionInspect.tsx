import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiRequest } from '../../api/client';
import { db } from '../../db/indexedDB';
import { playSuccessSound, playErrorSound } from '../../components/AudioFeedback';
import { ArrowLeft, AlertCircle, ShieldCheck } from 'lucide-react';
import { Button, PageHeader } from '../../components/ui';

export const ActionInspect: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { selectedLocation } = useAuth();
  const toast = useToast();
  const part = location.state?.part;
  const rawCode = location.state?.rawCode;

  const [result, setResult] = useState<'Passed' | 'Rejected' | 'Rework'>('Passed');
  const [measurements, setMeasurements] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!part) {
    return (
      <div className="card p-10 text-center max-w-md mx-auto">
        <p className="text-slate-600 mb-4 text-sm">No component selected for inspection.</p>
        <Button variant="primary" size="md" onClick={() => navigate('/scan')}>
          Return to Scanner
        </Button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const clientEventId = crypto.randomUUID();

    const fullNotes = measurements.trim()
      ? `Measurements: ${measurements.trim()}. ${notes.trim()}`
      : notes.trim();

    const payload = {
      client_event_id: clientEventId,
      qr_payload: rawCode,
      part_id: part.id,
      action: 'Inspect',
      location: selectedLocation || part.current_location,
      device: 'phone',
      inspection_result: result,
      notes: fullNotes || undefined
    };

    try {
      if (navigator.onLine) {
        await apiRequest('/scans/record', { method: 'POST', body: JSON.stringify(payload) });
        toast.success('Inspection logged', `${part.id}: ${result}`);
      } else {
        await db.offlineScans.add({ ...payload, timestamp: new Date().toISOString(), synced: false });
        toast.info('Queued offline', 'Inspection verdict will sync automatically');
      }
      playSuccessSound();
      navigate('/scan', { replace: true });
    } catch (err: any) {
      playErrorSound();
      setError(err.message || 'Inspection recording failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto space-y-5">
      <PageHeader
        title="Quality Inspection"
        subtitle={`Record metrology and inspection verdict for ${part.id}`}
        action={
          <Button variant="secondary" size="sm" onClick={() => navigate(-1)}>
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </Button>
        }
      />

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="card p-4 flex items-start justify-between gap-2 border-l-4 border-l-navy-800">
        <div>
          <span className="text-[10px] font-mono text-navy-700 font-bold uppercase tracking-wider block mb-0.5">
            Inspection Target
          </span>
          <h2 className="font-bold text-slate-900 text-base font-mono">{part.id}</h2>
          <p className="text-xs text-slate-600">{part.name} ({part.part_number})</p>
        </div>
        <div className="text-right text-xs">
          <span className="text-slate-500 block text-[10px]">QC Bay</span>
          <span className="font-mono font-semibold text-slate-900">{selectedLocation || part.current_location}</span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="card p-5 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-2">Quality Verdict *</label>
          <div className="grid grid-cols-3 gap-2">
            {(['Passed', 'Rejected', 'Rework'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setResult(r)}
                className={`py-3 px-2 rounded-lg text-xs font-semibold transition flex flex-col items-center justify-center gap-1 border ${
                  result === r
                    ? r === 'Passed'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                      : r === 'Rejected'
                      ? 'bg-red-50 border-red-500 text-red-800'
                      : 'bg-amber-50 border-amber-500 text-amber-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span>{r}</span>
                <span className="text-[10px] font-normal opacity-80">
                  {r === 'Passed' ? 'Conforming' : r === 'Rejected' ? 'Scrap / Defect' : 'Rework Loop'}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Dimensional / Metallurgical Measurements
          </label>
          <input
            type="text"
            placeholder="e.g. Dia 45.02mm, Runout 0.01mm"
            value={measurements}
            onChange={(e) => setMeasurements(e.target.value)}
            className="input"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Inspector Observations & Remarks
          </label>
          <textarea
            rows={3}
            placeholder="Visual finish, hardness, dimensions..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="input resize-none"
          />
        </div>

        <Button
          type="submit"
          variant={result === 'Rejected' ? 'danger' : 'primary'}
          disabled={loading}
          className="w-full justify-center"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>{loading ? 'Recording Quality Audit...' : `Log Verdict: ${result}`}</span>
        </Button>
      </form>
    </div>
  );
};
