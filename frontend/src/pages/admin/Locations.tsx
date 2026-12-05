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
  Edit3
} from 'lucide-react';
import { Button, EmptyState, Input, Modal, PageHeader, Select, KpiSkeletonGrid } from '../../components/ui';

export const Locations: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingLoc, setEditingLoc] = useState<Location | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    id: '',
    name: '',
    type: 'plant',
    address: '',
    contact: '',
  });

  const loadLocations = async () => {
    try {
      setLoading(true);
      const res = await apiRequest<Location[]>('/locations');
      setLocations(res || []);
    } catch (e: any) {
      toast.error('Failed to load facilities', e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLocations();
  }, []);

  const openCreate = () => {
    setEditingLoc(null);
    setFormData({ id: '', name: '', type: 'plant', address: '', contact: '' });
    setShowModal(true);
  };

  const openEdit = (loc: Location) => {
    setEditingLoc(loc);
    setFormData({
      id: loc.id,
      name: loc.name,
      type: loc.type || 'plant',
      address: loc.address || '',
      contact: loc.contact || '',
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    try {
      setSubmitting(true);
      if (editingLoc) {
        await apiRequest(`/locations/${encodeURIComponent(editingLoc.id)}`, {
          method: 'PUT',
          body: JSON.stringify(formData),
        });
        toast.success('Facility updated');
      } else {
        await apiRequest('/locations', {
          method: 'POST',
          body: JSON.stringify(formData),
        });
        toast.success('Facility location added');
      }
      setShowModal(false);
      setEditingLoc(null);
      loadLocations();
    } catch (err: any) {
      toast.error(editingLoc ? 'Error updating facility' : 'Error creating location', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const getLocationIcon = (type: string) => {
    switch (type.toLowerCase()) {
      case 'plant':
        return <Factory className="w-4 h-4 text-[#0F172A]" aria-hidden="true" />;
      case 'warehouse':
        return <Warehouse className="w-4 h-4 text-[#1E3A5F]" aria-hidden="true" />;
      case 'department':
        return <Building className="w-4 h-4 text-slate-700" aria-hidden="true" />;
      default:
        return <MapPin className="w-4 h-4 text-[#0F172A]" aria-hidden="true" />;
    }
  };

  const getLocationBadge = (type: string) => {
    switch (type.toLowerCase()) {
      case 'plant':
        return <span className="badge badge-navy uppercase text-[10px]">Plant</span>;
      case 'warehouse':
        return <span className="badge badge-blue uppercase text-[10px]">Warehouse</span>;
      case 'department':
        return <span className="badge badge-slate uppercase text-[10px]">Department</span>;
      default:
        return <span className="badge badge-slate uppercase text-[10px]">{type}</span>;
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Facilities & Location Master"
        subtitle="Internal manufacturing plants, warehouses, and quality inspection departments (external vendors/clients are managed under Business Parties)"
        badge={<span className="badge badge-navy font-mono">{locations.length} FACILITIES</span>}
        action={
          user?.role === 'admin' && (
            <Button variant="primary" size="sm" onClick={openCreate} leftIcon={<Plus className="w-3.5 h-3.5" />}>
              Add Facility
            </Button>
          )
        }
      />

      {loading ? (
        <KpiSkeletonGrid count={3} />
      ) : locations.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<MapPin className="w-5 h-5" />}
            title="No registered facilities"
            description="Add an internal manufacturing plant, warehouse, or inspection bay to begin tracking."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {locations.map((loc) => (
            <div key={loc.id} className="card p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <div className="p-2 bg-slate-100 dark:bg-[#17243A] rounded-md border border-[#E2E8F0] dark:border-[#24344D] shrink-0">
                      {getLocationIcon(loc.type)}
                    </div>
                    <span className="font-mono text-xs font-bold text-[#172033] dark:text-slate-100 bg-slate-100 dark:bg-[#17243A] px-2 py-0.5 rounded border border-[#E2E8F0] dark:border-[#24344D]">
                      {loc.id}
                    </span>
                  </div>
                  {getLocationBadge(loc.type)}
                </div>

                <h2 className="font-bold text-[#172033] dark:text-white text-sm">{loc.name}</h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1 line-clamp-2">{loc.address || 'Address not specified'}</p>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#1E2E47] flex items-center justify-between gap-2 text-xs">
                <span className="text-[#64748B] dark:text-slate-400 truncate">{loc.contact || 'No desk contact'}</span>
                {user?.role === 'admin' && (
                  <Button variant="ghost" size="sm" onClick={() => openEdit(loc)} leftIcon={<Edit3 className="w-3.5 h-3.5" />}>
                    Edit
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title={editingLoc ? `Edit Facility — ${editingLoc.id}` : 'Register Internal Facility'}
        size="md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Facility Code / ID"
              placeholder="e.g. WH-NORTH"
              required
              disabled={Boolean(editingLoc)}
              value={formData.id}
              onChange={(e) => setFormData({ ...formData, id: e.target.value.toUpperCase() })}
            />
            <Select
              label="Facility Type"
              required
              value={formData.type}
              onChange={(e) => setFormData({ ...formData, type: e.target.value })}
            >
              <option value="plant">Manufacturing Plant</option>
              <option value="warehouse">Warehouse &amp; Hub</option>
              <option value="department">Shop Floor Department / QC Lab</option>
            </Select>
          </div>

          <Input
            label="Facility Name"
            placeholder="e.g. North Distribution Hub"
            required
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          />

          <Input
            label="Physical Address"
            placeholder="e.g. Industrial Area Phase 2"
            value={formData.address}
            onChange={(e) => setFormData({ ...formData, address: e.target.value })}
          />

          <Input
            label="Contact Person / Desk"
            placeholder="e.g. Stores Desk (+91 9876543210)"
            value={formData.contact}
            onChange={(e) => setFormData({ ...formData, contact: e.target.value })}
          />

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <Button variant="secondary" size="md" type="button" onClick={() => setShowModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="md" type="submit" loading={submitting}>
              {editingLoc ? 'Save Changes' : 'Save Facility'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
