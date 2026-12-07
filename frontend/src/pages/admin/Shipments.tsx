import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Shipment, Location, Part } from '../../types';
import {
  Truck,
  Plus,
  FileDown,
  Clock,
  CheckCircle,
  Eye,
  X,
  Search,
  Filter,
  FileText,
  MapPin,
  Calendar,
  AlertCircle
} from 'lucide-react';
import { Badge, Button, Modal, Input, Select, Spinner } from '../../components/ui';

export const Shipments: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const basePath = user?.role === 'viewer' ? '/viewer' : '/admin';
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [availableParts, setAvailableParts] = useState<Part[]>([]);
  const [loading, setLoading] = useState(true);

  // Create Shipment Modal
  const [showModal, setShowModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [selectedPartIds, setSelectedPartIds] = useState<string[]>([]);
  const [formData, setFormData] = useState({
    from_location: '',
    to_location: '',
    vehicle_number: '',
    driver_name: '',
    driver_phone: '',
    transporter: '',
    gst_number: '',
    eway_bill_number: '',
    remarks: ''
  });

  const loadShipments = async () => {
    try {
      setLoading(true);
      const res = await apiRequest<Shipment[]>('/shipments');
      setShipments(res);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const loadLocationsAndParts = async () => {
    try {
      const locs = await apiRequest<Location[]>('/locations');
      setLocations(locs);
      if (locs.length > 0) {
        setFormData(prev => ({
          ...prev,
          from_location: prev.from_location || locs[0].id,
          to_location: prev.to_location || (locs[1]?.id || locs[0].id)
        }));
      }
      const parts = await apiRequest<Part[]>('/parts?status=In Stock');
      setAvailableParts(parts);
    } catch (e) {}
  };

  useEffect(() => {
    loadShipments();
    loadLocationsAndParts();
  }, []);

  const handleCreateShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedPartIds.length === 0) {
      toast.warning('Selection required', 'Please select at least 1 mechanical component for this consignment');
      return;
    }

    try {
      setCreating(true);
      await apiRequest('/shipments', {
        method: 'POST',
        body: JSON.stringify({
          ...formData,
          part_ids: selectedPartIds
        })
      });
      setShowModal(false);
      setSelectedPartIds([]);
      setFormData({
        from_location: locations[0]?.id || '',
        to_location: locations[1]?.id || locations[0]?.id || '',
        vehicle_number: '',
        driver_name: '',
        driver_phone: '',
        transporter: '',
        gst_number: '',
        eway_bill_number: '',
        remarks: ''
      });
      loadShipments();
      toast.success('Delivery challan created');
    } catch (e: any) {
      toast.error('Failed to generate delivery challan', e.message);
    } finally {
      setCreating(false);
    }
  };

  const toggleSelectPart = (id: string) => {
    setSelectedPartIds(prev =>
      prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Shipments & Delivery Challans</h1>
            <span className="badge badge-purple font-mono font-bold text-[10px]">{shipments.length} CONSIGNMENTS</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Inter-facility material transfers, transporter dispatch, vehicle tracking and destination reconciliation
          </p>
        </div>

        {user?.role === 'admin' && (
          <Button
            variant="primary"
            size="md"
            onClick={() => {
              loadLocationsAndParts();
              setShowModal(true);
            }}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            Create Delivery Challan
          </Button>
        )}
      </div>

      {/* Shipments Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Challan / Consignment</th>
                <th>Route (From → To)</th>
                <th>Transporter & Vehicle</th>
                <th>Manifest Details</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <Spinner size="md" className="mx-auto mb-2" />
                    <span className="text-xs">Loading shipment registers...</span>
                  </td>
                </tr>
              ) : shipments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 text-xs">
                    No active or historical shipments found.
                  </td>
                </tr>
              ) : (
                shipments.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                    <td>
                      <Link to={`${basePath}/shipments/${s.id}`} className="font-mono font-bold text-blue-600 hover:underline text-xs block">
                        {s.challan_number}
                      </Link>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {s.created_at ? new Date(s.created_at).toLocaleDateString() : 'N/A'}
                      </div>
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                        <span>{s.from_location}</span>
                        <span className="text-slate-400">→</span>
                        <span className="text-blue-600">{s.to_location}</span>
                      </div>
                    </td>
                    <td className="text-xs text-slate-600">
                      <div className="font-medium text-slate-800">{s.transporter || 'Direct Fleet'}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {s.vehicle_number ? `Veh: ${s.vehicle_number}` : 'No vehicle specified'}
                      </div>
                    </td>
                    <td className="text-xs text-slate-700">
                      <span className="font-bold text-slate-900 font-mono">
                        {s.item_count || s.items?.length || 0}
                      </span>{' '}
                      Part(s)
                    </td>
                    <td>
                      <span className={`badge font-bold text-[10px] ${
                        s.status === 'Dispatched' || s.status === 'In Transit'
                          ? 'badge-purple'
                          : s.status === 'Received' || s.status === 'Verified'
                          ? 'badge-green'
                          : 'badge-slate'
                      }`}>
                        {s.status}
                      </span>
                    </td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => navigate(`${basePath}/shipments/${s.id}`)}
                          className="btn btn-sm btn-secondary text-xs"
                          title="View Reconciliation & Items"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                        <a
                          href={`/api/shipments/${s.id}/challan.pdf`}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-sm btn-ghost text-xs text-blue-600"
                          title="Download PDF Delivery Challan"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Shipment Modal */}
      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Create Shipment & Generate Delivery Challan"
        size="lg"
      >
        <form onSubmit={handleCreateShipment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Origin Facility (From)"
              value={formData.from_location}
              onChange={(e) => setFormData({ ...formData, from_location: e.target.value })}
            >
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>{loc.name} ({loc.id})</option>
              ))}
            </Select>

            <Select
              label="Destination Facility (To)"
              value={formData.to_location}
              onChange={(e) => setFormData({ ...formData, to_location: e.target.value })}
            >
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>{loc.name} ({loc.id})</option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Vehicle Number"
              placeholder="e.g. MH-12-AB-1234"
              required
              value={formData.vehicle_number}
              onChange={(e) => setFormData({ ...formData, vehicle_number: e.target.value })}
            />
            <Input
              label="Driver Name"
              placeholder="e.g. Suresh Kumar"
              value={formData.driver_name}
              onChange={(e) => setFormData({ ...formData, driver_name: e.target.value })}
            />
            <Input
              label="Driver Phone"
              placeholder="e.g. 9876543210"
              value={formData.driver_phone}
              onChange={(e) => setFormData({ ...formData, driver_phone: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Transporter / Carrier"
              placeholder="e.g. BlueDart Logistics"
              value={formData.transporter}
              onChange={(e) => setFormData({ ...formData, transporter: e.target.value })}
            />
            <Input
              label="GST Number"
              value={formData.gst_number}
              onChange={(e) => setFormData({ ...formData, gst_number: e.target.value })}
            />
            <Input
              label="E-Way Bill Number"
              placeholder="e.g. 121345678901"
              value={formData.eway_bill_number}
              onChange={(e) => setFormData({ ...formData, eway_bill_number: e.target.value })}
            />
          </div>

          {/* Select Parts for Shipment */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="label mb-0">Select Components for Consignment</label>
              <span className="text-xs font-bold text-blue-600">
                {selectedPartIds.length} Selected
              </span>
            </div>

            <div className="border border-slate-200 rounded-xl p-3 max-h-48 overflow-y-auto space-y-2 bg-slate-50">
              {availableParts.length === 0 ? (
                <div className="text-center py-4 text-xs text-slate-400">
                  No parts currently marked 'In Stock' available for dispatch.
                </div>
              ) : (
                availableParts.map((p) => {
                  const selected = selectedPartIds.includes(p.id);
                  return (
                    <div
                      key={p.id}
                      onClick={() => toggleSelectPart(p.id)}
                      className={`p-2.5 rounded-lg border text-xs flex items-center justify-between cursor-pointer transition ${
                        selected
                          ? 'bg-blue-50 border-blue-300 text-blue-900 font-medium'
                          : 'bg-white border-slate-200 hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => {}}
                          className="rounded text-blue-600"
                        />
                        <span className="font-mono font-bold">{p.id}</span>
                        <span className="text-slate-500">— {p.name} ({p.part_number})</span>
                      </div>
                      <span className="text-slate-400 font-mono text-[11px]">{p.current_location}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <Button variant="secondary" size="md" type="button" onClick={() => setShowModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="md" type="submit" loading={creating}>
              Issue Challan & Dispatch
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
