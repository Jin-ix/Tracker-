import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { BarcodeScanner } from '../../components/Scanner/BarcodeScanner';
import { playSuccessSound, playErrorSound } from '../../components/AudioFeedback';
import { apiRequest } from '../../api/client';
import { ArrowLeft, Layers, Trash2, Check } from 'lucide-react';
import { Button, PageHeader } from '../../components/ui';

interface ScannedItem {
  part_id: string;
  name?: string;
  part_number?: string;
}

export const BatchScan: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { selectedLocation } = useAuth();
  const toast = useToast();

  const challanShipment = location.state?.challanShipment;
  const initialItems: ScannedItem[] = challanShipment?.parts || [];

  const [items, setItems] = useState<ScannedItem[]>(initialItems);
  const [action, setAction] = useState<'Dispatch' | 'Receive'>('Receive');
  const [loading, setLoading] = useState(false);
  const [successCount, setSuccessCount] = useState<number | null>(null);

  const handleScan = async (rawCode: string) => {
    try {
      const res = await apiRequest('/scans/verify-code', {
        method: 'POST',
        body: JSON.stringify({ qr_payload: rawCode })
      });

      const resolved = res.part || res.part_unit;
      const pid = resolved?.id || resolved?.uid || res.uid;
      if (pid) {
        if (items.some((i) => i.part_id === pid)) {
          toast.warning('Duplicate scan ignored', `${pid} is already staged in this batch`);
          return;
        }
        playSuccessSound();
        setItems((prev) => [
          {
            part_id: pid,
            name: resolved?.name || resolved?.part_name,
            part_number: resolved?.part_number
          },
          ...prev
        ]);
      }
    } catch {
      playErrorSound();
      toast.error('Unrecognized code', 'Unable to resolve scanned QR payload');
    }
  };

  const handleApplyBatch = async () => {
    if (items.length === 0) return;
    setLoading(true);

    let completed = 0;
    for (const item of items) {
      try {
        await apiRequest('/scans/record', {
          method: 'POST',
          body: JSON.stringify({
            client_event_id: crypto.randomUUID(),
            part_id: item.part_id,
            action,
            location: selectedLocation,
            device: 'phone',
            condition: 'OK',
            shipment_id: challanShipment?.shipment_id
          })
        });
        completed++;
      } catch (e) {
        console.error(`Failed to process item ${item.part_id}`, e);
      }
    }

    playSuccessSound();
    toast.success('Batch processed', `Recorded ${action.toLowerCase()} for ${completed} part(s)`);
    setSuccessCount(completed);
    setLoading(false);
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((i) => i.part_id !== id));
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <PageHeader
        title="Batch Consignment Scanner"
        subtitle={`Stage multiple QR-tagged parts for bulk ${action.toLowerCase()} processing`}
        badge={
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            <Layers className="w-3.5 h-3.5" />
            {items.length} Staged
          </span>
        }
        action={
          <Button variant="secondary" size="sm" onClick={() => navigate('/scan')}>
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Scanner</span>
          </Button>
        }
      />

      {successCount !== null ? (
        <div className="card p-8 text-center space-y-3">
          <div className="w-12 h-12 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-full flex items-center justify-center mx-auto">
            <Check className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900">Batch Transaction Completed</h3>
          <p className="text-xs text-slate-600">
            Successfully recorded {action.toLowerCase()} transactions for {successCount} components.
          </p>
          <Button variant="primary" size="md" onClick={() => navigate('/scan')} className="mt-2">
            Done / Return to Scanner
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          <div className="space-y-4">
            <div className="card p-1.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAction('Receive')}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition ${
                  action === 'Receive' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Inbound Receipt
              </button>
              <button
                type="button"
                onClick={() => setAction('Dispatch')}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition ${
                  action === 'Dispatch' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Outbound Dispatch
              </button>
            </div>

            <div className="card p-4">
              <BarcodeScanner onScan={handleScan} />
            </div>
          </div>

          <div className="card p-5 space-y-3">
            <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider block">
              Staged Components ({items.length})
            </span>

            <div className="max-h-72 overflow-y-auto space-y-2">
              {items.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8 bg-slate-50 rounded-lg border border-dashed border-slate-300">
                  Scan component QR codes to stage them in this batch consignment.
                </p>
              ) : (
                items.map((it) => (
                  <div
                    key={it.part_id}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-mono font-bold text-slate-900 block">{it.part_id}</span>
                      <span className="text-[11px] text-slate-600">
                        {it.name || 'Component'} {it.part_number && `(${it.part_number})`}
                      </span>
                    </div>
                    <button
                      onClick={() => removeItem(it.part_id)}
                      className="text-slate-400 hover:text-red-600 p-1 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <Button
              variant="primary"
              onClick={handleApplyBatch}
              disabled={items.length === 0 || loading}
              className="w-full justify-center"
            >
              {loading ? 'Processing Consignment...' : `Execute ${action} on ${items.length} Parts`}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
