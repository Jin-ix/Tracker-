import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiRequest } from '../../api/client';
import { db } from '../../db/indexedDB';
import { playSuccessSound, playErrorSound } from '../../components/AudioFeedback';
import { ArrowLeft, Truck, AlertCircle } from 'lucide-react';
import { Location } from '../../types';
import { Button, PageHeader } from '../../components/ui';

export const ActionDispatch: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { selectedLocation } = useAuth();
  const toast = useToast();
  const part = location.state?.part;
  const rawCode = location.state?.rawCode;

  const [locations, setLocations] = useState<Location[]>([]);
  const [destination, setDestination] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadLocations() {
      try {
        const locs = await apiRequest<Location[]>('/locations');
        const validDestinations = locs.filter((l) => l.id !== selectedLocation);
        setLocations(validDestinations);
        if (validDestinations.length > 0) setDestination(validDestinations[0].id);
      } catch (e) {
        console.error(e);
      }
    }
    loadLocations();
  }, [selectedLocation]);

  if (!part) {
    return (
      <div className="card p-10 text-center max-w-md mx-auto">
        <p className="text-slate-600 mb-4 text-sm">No component selected for dispatch.</p>
        <Button variant="primary" size="md" onClick={() => navigate('/scan')}>
          Return to Scanner
        </Button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destination) {
      setError('Please select a destination facility.');
      return;
    }

    setLoading(true);
    setError(null);
    const clientEventId = crypto.randomUUID();
    const payload = {
      client_event_id: clientEventId,
      qr_payload: rawCode,
      part_id: part.id,
      action: 'Dispatch',
      location: selectedLocation || part.current_location,
      device: 'phone',
      destination,
      vehicle_number: vehicleNumber.trim() || undefined,
      driver_name: driverName.trim() || undefined,
      driver_phone: driverPhone.trim() || undefined,
      notes: notes.trim() || undefined
    };

    try {
      if (navigator.onLine) {
        await apiRequest('/scans/record', { method: 'POST', body: JSON.stringify(payload) });
        toast.success('Dispatch logged', `${part.id} dispatched to ${destination}`);
      } else {
        await db.offlineScans.add({ ...payload, timestamp: new Date().toISOString(), synced: false });
        toast.info('Queued offline', 'Dispatch will sync automatically once online');
      }
      playSuccessSound();
      navigate('/scan', { replace: true });
    } catch (err: any) {
      playErrorSound();
      setError(err.message || 'Dispatch recording failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto space-y-5">
      <PageHeader
        title="Outbound Dispatch"
        subtitle={`Transfer component ${part.id} to another facility`}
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
            Component to Dispatch
          </span>
          <h2 className="font-bold text-slate-900 text-base font-mono">{part.id}</h2>
          <p className="text-xs text-slate-600">{part.name} ({part.part_number})</p>
        </div>
        <div className="text-right text-xs">
          <span className="text-slate-500 block text-[10px]">Origin</span>
          <span className="font-mono font-semibold text-slate-900">{selectedLocation || part.current_location}</span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="card p-5 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Destination Facility (To) *</label>
          <select required value={destination} onChange={(e) => setDestination(e.target.value)} className="input">
            <option value="">Select Destination Location</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name} ({loc.id}) — {loc.type}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle License Plate</label>
          <input
            id="dispatch-vehicle-input"
            type="text"
            placeholder="e.g. MH-12-AB-9876"
            value={vehicleNumber}
            onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
            className="input font-mono"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Driver Name</label>
            <input
              id="dispatch-driver-input"
              type="text"
              placeholder="Driver full name"
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              className="input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Driver Phone</label>
            <input
              type="text"
              placeholder="Phone number"
              value={driverPhone}
              onChange={(e) => setDriverPhone(e.target.value)}
              className="input font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Dispatch Remarks</label>
          <textarea
            rows={2}
            placeholder="Gate pass number, carrier remarks, transit seal ID..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="input resize-none"
          />
        </div>

        <Button
          id="confirm-dispatch-btn"
          type="submit"
          variant="primary"
          disabled={loading}
          className="w-full justify-center"
        >
          <Truck className="w-4 h-4" />
          <span>{loading ? 'Recording Dispatch Event...' : 'Confirm Outbound Dispatch'}</span>
        </Button>
      </form>
    </div>
  );
};
