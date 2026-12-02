import React, { useState, useEffect } from 'react';
import { apiRequest } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { User, Location } from '../../types';
import {
  Users as UsersIcon,
  Plus,
  ShieldCheck,
  MapPin,
  X,
  Check,
  UserCheck,
  UserX,
  Lock,
  Mail,
  Shield
} from 'lucide-react';
import { Badge, Button, Modal, Input, Select, Spinner } from '../../components/ui';

export const UsersPage: React.FC = () => {
  const toast = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    username: '',
    password: '',
    role: 'operator',
    assigned_locations: ['PLANT-1']
  });

  const loadData = async () => {
    try {
      setLoading(true);
      const [u, locs] = await Promise.all([
        apiRequest<User[]>('/users'),
        apiRequest<Location[]>('/locations')
      ]);
      setUsers(u);
      setLocations(locs);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      await apiRequest('/users', {
        method: 'POST',
        body: JSON.stringify(formData)
      });
      setShowModal(false);
      setFormData({ name: '', username: '', password: '', role: 'operator', assigned_locations: ['PLANT-1'] });
      toast.success('User account created');
      loadData();
    } catch (err: any) {
      toast.error('Error creating user', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const toggleLocation = (locId: string) => {
    setFormData(prev => ({
      ...prev,
      assigned_locations: prev.assigned_locations.includes(locId)
        ? prev.assigned_locations.filter(id => id !== locId)
        : [...prev.assigned_locations, locId]
    }));
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Users & Access Control</h1>
            <span className="badge badge-purple text-[10px] font-bold">RBAC SECURED</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Enterprise role-based permissions: Admin (full control), Operator (shop-floor mobile scanner), Viewer (read-only audit)
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          onClick={() => setShowModal(true)}
          leftIcon={<Plus className="w-4 h-4" />}
        >
          Create New User
        </Button>
      </div>

      {/* Users Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>User Details</th>
                <th>Role & Permissions</th>
                <th>Assigned Locations</th>
                <th>Account Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <Spinner size="md" className="mx-auto mb-2" />
                    <span className="text-xs">Loading user registry...</span>
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400 text-xs">
                    No active user accounts found.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const roleBadgeClass =
                    u.role === 'admin'
                      ? 'badge-purple'
                      : u.role === 'operator'
                      ? 'badge-blue'
                      : 'badge-green';

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-slate-900 text-white font-bold text-xs flex items-center justify-center shrink-0">
                            {u.name?.slice(0, 2).toUpperCase() || 'U'}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 text-xs">{u.name}</div>
                            <div className="text-[11px] text-slate-400 font-mono">@{u.username}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${roleBadgeClass} capitalize font-bold text-[10px]`}>
                          {u.role}
                        </span>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {u.assigned_locations && u.assigned_locations.length > 0 ? (
                            u.assigned_locations.map((loc) => (
                              <span
                                key={loc}
                                className="font-mono text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-semibold border border-slate-200"
                              >
                                {loc}
                              </span>
                            ))
                          ) : (
                            <span className="text-slate-400 text-[11px]">All Locations (Global)</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span className="badge badge-green text-[10px] font-semibold flex items-center gap-1 w-fit">
                          <span className="w-1.5 h-1.5 bg-green-500 rounded-full" />
                          Active
                        </span>
                      </td>
                      <td className="text-right">
                        <span className="text-slate-400 text-[11px] font-mono">
                          ID: {u.id.slice(0, 8)}...
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create User Modal */}
      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Create New User Account"
        size="md"
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <Input
            label="Full Name"
            placeholder="e.g. John Doe"
            required
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Username"
              placeholder="e.g. operator_a"
              required
              value={formData.username}
              onChange={(e) => setFormData({ ...formData, username: e.target.value })}
            />
            <Input
              label="Password or 4-Digit PIN"
              type="password"
              placeholder="••••••••"
              required
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
            />
          </div>

          <Select
            label="System Role"
            value={formData.role}
            onChange={(e) => setFormData({ ...formData, role: e.target.value })}
          >
            <option value="operator">Operator (Mobile Barcode Scanner & Floor Moves)</option>
            <option value="admin">Administrator (Full System & Inventory Management)</option>
            <option value="viewer">Viewer (Read-Only Floor Audit & Reports)</option>
          </Select>

          <div>
            <label className="label mb-2">Assigned Facilities & Shop Floors</label>
            <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto p-2 bg-slate-50 border border-slate-200 rounded-xl">
              {locations.map((loc) => {
                const checked = formData.assigned_locations.includes(loc.id);
                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => toggleLocation(loc.id)}
                    className={`flex items-center justify-between p-2 rounded-lg text-xs font-semibold text-left transition ${
                      checked
                        ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
                        : 'bg-white text-slate-600 border border-slate-200/60 hover:bg-slate-100'
                    }`}
                  >
                    <span className="truncate">{loc.name} ({loc.id})</span>
                    {checked && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Operators can only execute movements at their assigned locations.
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <Button variant="secondary" size="md" type="button" onClick={() => setShowModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="md" type="submit" loading={submitting}>
              Create User
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
