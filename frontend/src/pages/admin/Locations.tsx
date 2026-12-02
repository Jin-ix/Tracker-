import React, { useState, useEffect } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Location } from '../../types';
import {
  MapPin,
  Plus,
  Building,
  Factory,
  Warehouse,
  Truck,
  Users,
  CheckCircle2,
  ExternalLink
} from 'lucide-react';
import { Badge, Button, Modal, Input, Select, Spinner } from '../../components/ui';

export const Locations: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    id: '',
    name: '',
    type: 'plant',
    address: '',
    contact: ''
  });

  const loadLocations = async () => {
    try {
      setLoading(true);
      const res = await apiRequest<Location[]>('/locations');
      setLocations(res);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLocations();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      await apiRequest('/locations', {
        method: 'POST',
        body: JSON.stringify(formData)
      });
      setShowModal(false);
      setFormData({ id: '', name: '', type: 'plant', address: '', contact: '' });
      toast.success('Facility location added');
      loadLocations();
    } catch (err: any) {
      toast.error('Error creating location', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const getLocationIcon = (type: string) => {
    switch (type.toLowerCase()) {
      case 'plant':
        return <Factory className="w-5 h-5 text-blue-600" />;
      case 'warehouse':
        return <Warehouse className="w-5 h-5 text-purple-600" />;
      case 'supplier':
        return <Truck className="w-5 h-5 text-amber-600" />;
      case 'department':
        return <Building className="w-5 h-5 text-slate-600" />;
      case 'customer':
        return <Users className="w-5 h-5 text-green-600" />;
      default:
        return <MapPin className="w-5 h-5 text-blue-600" />;
    }
  };

  const getLocationBadge = (type: string) => {
    switch (type.toLowerCase()) {
      case 'plant':
        return <span className="badge badge-blue uppercase font-bold text-[10px]">Plant</span>;
      case 'warehouse':
        return <span className="badge badge-purple uppercase font-bold text-[10px]">Warehouse</span>;
      case 'supplier':
        return <span className="badge badge-amber uppercase font-bold text-[10px]">Supplier</span>;
      case 'department':
        return <span className="badge badge-slate uppercase font-bold text-[10px]">Department</span>;
      case 'customer':
        return <span className="badge badge-green uppercase font-bold text-[10px]">Customer</span>;
      default:
        return <span className="badge badge-blue uppercase font-bold text-[10px]">{type}</span>;
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Facilities & Location Master</h1>
            <span className="badge badge-blue font-bold text-[10px] font-mono">{locations.length} REGISTERED</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Manufacturing plants, regional warehouses, tier-1 suppliers, QC inspection bays and delivery endpoints
          </p>
        </div>

        {user?.role === 'admin' && (
          <Button
            variant="primary"
            size="md"
            onClick={() => setShowModal(true)}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            Add New Location
          </Button>
        )}
      </div>

      {/* Grid of Facilities */}
      {loading ? (
        <div className="card p-12 text-center">
          <Spinner size="lg" className="mx-auto mb-3" />
          <p className="text-xs text-slate-500">Loading facility matrix...</p>
        </div>
      ) : locations.length === 0 ? (
        <div className="card p-12 text-center">
          <p className="text-sm text-slate-500">No registered locations found.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {locations.map((loc) => (
            <div key={loc.id} className="card p-5 hover:shadow-card-md transition-shadow">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100 shrink-0">
                  {getLocationIcon(loc.type)}
                </div>
                <div className="text-right">
                  {getLocationBadge(loc.type)}
                </div>
              </div>

              <div>
                <span className="font-mono text-xs font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                  {loc.id}
                </span>
                <h3 className="font-bold text-slate-900 text-sm mt-2">{loc.name}</h3>
                <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                  {loc.address || 'Address not specified'}
                </p>
              </div>

              {loc.contact && (
                <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-600 flex items-center justify-between">
                  <span className="text-slate-400">Contact:</span>
                  <span className="font-medium text-slate-800">{loc.contact}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Add Location Modal */}
      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Register New Facility Location"
        size="md"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Location Code / ID"
              placeholder="e.g. WH-NORTH"
              required
              value={formData.id}
              onChange={(e) => setFormData({ ...formData, id: e.target.value.toUpperCase() })}
            />
            <Select
              label="Facility Type"
              value={formData.type}
              onChange={(e) => setFormData({ ...formData, type: e.target.value })}
            >
              <option value="plant">Manufacturing Plant</option>
              <option value="warehouse">Warehouse & Hub</option>
              <option value="supplier">Vendor / Supplier</option>
              <option value="department">Shop Floor Department</option>
              <option value="customer">Customer Consignee</option>
            </Select>
          </div>

          <Input
            label="Location Name"
            placeholder="e.g. North Distribution Hub"
            required
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          />

          <Input
            label="Physical Address"
            placeholder="e.g. Industrial Area Phase 2, Pune"
            value={formData.address}
            onChange={(e) => setFormData({ ...formData, address: e.target.value })}
          />

          <Input
            label="Contact Person & Phone"
            placeholder="e.g. Rahul Sharma (+91 9876543210)"
            value={formData.contact}
            onChange={(e) => setFormData({ ...formData, contact: e.target.value })}
          />

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <Button variant="secondary" size="md" type="button" onClick={() => setShowModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="md" type="submit" loading={submitting}>
              Save Facility
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
