import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiRequest } from '../../api/client';
import { db } from '../../db/indexedDB';
import { playSuccessSound, playErrorSound } from '../../components/AudioFeedback';
import { ArrowLeft, CheckCircle, AlertCircle } from 'lucide-react';
import { Button, PageHeader } from '../../components/ui';

export const ActionReceive: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { selectedLocation } = useAuth();
  const toast = useToast();
  const part = location.state?.part;
  const rawCode = location.state?.rawCode;

  const [condition, setCondition] = useState<'OK' | 'Damaged' | 'Short'>('OK');
  const [quantity, setQuantity] = useState<number>(part?.quantity || 1);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!part) {
    return (
      <div className="card p-10 text-center max-w-md mx-auto">
        <p className="text-slate-600 mb-4 text-sm">No component selected for receiving.</p>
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

    const payload = {
      client_event_id: clientEventId,
      qr_payload: rawCode,
      part_id: part.id,
      action: 'Receive',
      location: selectedLocation || part.current_location,
      device: 'phone',
      condition,
      quantity,
      notes: notes.trim() || undefined
    };

    try {
      if (navigator.onLine) {
        await apiRequest('/scans/record', { method: 'POST', body: JSON.stringify(payload) });
        toast.success('Inbound receipt logged', `${part.id} received (${condition})`);
      } else {
        await db.offlineScans.add({ ...payload, timestamp: new Date().toISOString(), synced: false });
        toast.info('Queued offline', 'Receipt will sync automatically once online');
      }
      playSuccessSound();
      navigate('/scan', { replace: true });
    } catch (err: any) {
      playErrorSound();
      setError(err.message || 'Receive recording failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto space-y-5">
      <PageHeader
        title="Inbound Receiving"
        subtitle={`Verify incoming condition and receive ${part.id}`}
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

      <div className="card p-4 flex items-start justify-between gap-2 border-l-4 border-l-emerald-600">
        <div>
          <span className="text-[10px] font-mono text-emerald-700 font-bold uppercase tracking-wider block mb-0.5">
            Receiving Component
          </span>
          <h2 className="font-bold text-slate-900 text-base font-mono">{part.id}</h2>
          <p className="text-xs text-slate-600">{part.name} ({part.part_number})</p>
        </div>
        <div className="text-right text-xs">
          <span className="text-slate-500 block text-[10px]">Receiving Bay</span>
          <span className="font-mono font-semibold text-slate-900">{selectedLocation || part.current_location}</span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="card p-5 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-2">Inward Condition Verification *</label>
          <div className="grid grid-cols-3 gap-2">
            {(['OK', 'Damaged', 'Short'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCondition(c)}
                className={`py-3 px-2 rounded-lg text-xs font-semibold transition flex flex-col items-center justify-center gap-1 border ${
                  condition === c
                    ? c === 'OK'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                      : c === 'Damaged'
                      ? 'bg-red-50 border-red-500 text-red-800'
                      : 'bg-amber-50 border-amber-500 text-amber-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span>{c}</span>
                <span className="text-[10px] font-normal opacity-80">
                  {c === 'OK' ? 'Accept' : c === 'Damaged' ? 'Flag Defect' : 'Quantity Short'}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Received Quantity *</label>
          <input
            type="number"
            min="1"
            required
            value={quantity}
            onChange={(e) => setQuantity(parseInt(e.target.value) || 1)}
            className="input font-mono"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Receiving Notes / Condition Findings
          </label>
          <textarea
            rows={3}
            placeholder="Package integrity, seal condition, driver verification notes..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="input resize-none"
          />
        </div>

        <Button
          id="confirm-receive-btn"
          type="submit"
          variant="primary"
          disabled={loading}
          className="w-full justify-center"
        >
          <CheckCircle className="w-4 h-4" />
          <span>{loading ? 'Recording Inbound Receipt...' : 'Confirm Inbound Receipt'}</span>
        </Button>
      </form>
    </div>
  );
};
