import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest, trackerApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Part, Location } from '../../types';
import { PartRegisterModal } from '../../components/parts/PartRegisterModal';
import {
  Plus,
  Upload,
  Search,
  QrCode,
  Eye,
  MapPin
} from 'lucide-react';
import { Button, Modal, Input, Select, Spinner } from '../../components/ui';

export const Parts: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const basePath = user?.role === 'viewer' ? '/viewer' : '/admin';

  const [parts, setParts] = useState<Part[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');

  // Modals
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showUnitRegisterModal, setShowUnitRegisterModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importResult, setImportResult] = useState<any>(null);
  const [registering, setRegistering] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    part_number: '',
    revision: 'A',
    name: '',
    material: '',
    lot: '',
    serial: '',
    quantity: 1,
    origin_location: 'PLANT-1',
    manufactured_on: new Date().toISOString().slice(0, 10).replace(/-/g, '')
  });

  const loadParts = async () => {
    try {
      setLoading(true);
      const query = new URLSearchParams();
      if (search) query.append('search', search);
      if (statusFilter) query.append('status', statusFilter);
      if (locationFilter) query.append('location', locationFilter);

      const res = await apiRequest<Part[]>(`/parts?${query.toString()}`);
      setParts(res);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const loadLocations = async () => {
    try {
      const locs = await apiRequest<Location[]>('/locations');
      setLocations(locs);
      if (locs.length > 0 && !formData.origin_location) {
        setFormData(prev => ({ ...prev, origin_location: locs[0].id }));
      }
    } catch (e) {}
  };

  useEffect(() => {
    loadLocations();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadParts();
    }, 300);
    return () => clearTimeout(timer);
  }, [search, statusFilter, locationFilter]);

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setRegistering(true);
      await apiRequest('/parts', {
        method: 'POST',
        body: JSON.stringify(formData)
      });
      setShowRegisterModal(false);
      toast.success('Part registered successfully');
      loadParts();
    } catch (err: any) {
      toast.error('Failed to register part', err.message);
    } finally {
      setRegistering(false);
    }
  };

  const handleImportSubmit = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const data = new FormData();
    data.append('file', file);

    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/parts/bulk-import', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: data
      });
      const result = await res.json();
      setImportResult(result);
      toast.success('Bulk import complete');
      loadParts();
    } catch (e: any) {
      toast.error('Import failed', e.message);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'In Stock':
        return <span className="badge badge-green font-bold text-[10px]">In Stock</span>;
      case 'Dispatched':
      case 'In Transit':
        return <span className="badge badge-purple font-bold text-[10px]">{status}</span>;
      case 'Received':
        return <span className="badge badge-blue font-bold text-[10px]">Received</span>;
      case 'Rejected':
        return <span className="badge badge-red font-bold text-[10px]">Rejected</span>;
      default:
        return <span className="badge badge-slate font-bold text-[10px]">{status}</span>;
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Parts Master & Register</h1>
            <span className="badge badge-blue font-mono font-bold text-[10px]">{parts.length} COMPONENTS</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Component identification, cryptographic QR codes, material traceability and quality verification status
          </p>
        </div>

        {user?.role !== 'viewer' && (
          <div className="flex flex-wrap items-center gap-2">
            {user?.role === 'admin' && (
              <Button
                variant="secondary"
                size="md"
                onClick={() => setShowImportModal(true)}
                leftIcon={<Upload className="w-4 h-4" />}
              >
                Import CSV/Excel
              </Button>
            )}
            <Button
              variant="secondary"
              size="md"
              onClick={() => setShowUnitRegisterModal(true)}
              leftIcon={<QrCode className="w-4 h-4" />}
            >
              Register Unit & QR
            </Button>
            {user?.role === 'admin' && (
              <Button
                variant="primary"
                size="md"
                onClick={() => setShowRegisterModal(true)}
                leftIcon={<Plus className="w-4 h-4" />}
              >
                Register New Part
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Filter Bar */}
      <div className="card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search by Part ID, Number, Name, Serial or Lot..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input pl-9 text-xs py-2 h-9"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input text-xs py-1.5 h-9 sm:w-44"
        >
          <option value="">All Statuses</option>
          <option value="Registered">Registered</option>
          <option value="In Stock">In Stock</option>
          <option value="Dispatched">Dispatched</option>
          <option value="In Transit">In Transit</option>
          <option value="Received">Received</option>
          <option value="Inspected">Inspected</option>
          <option value="Rejected">Rejected</option>
          <option value="Rework">Rework</option>
        </select>

        <select
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          className="input text-xs py-1.5 h-9 sm:w-44"
        >
          <option value="">All Locations</option>
          {locations.map((loc) => (
            <option key={loc.id} value={loc.id}>{loc.name} ({loc.id})</option>
          ))}
        </select>
      </div>

      {/* Parts Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Part Identity</th>
                <th>Specification & Name</th>
                <th>Material & Lot</th>
                <th>Current Location</th>
                <th>Stock Status</th>
                <th>Quality Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <Spinner size="md" className="mx-auto mb-2" />
                    <span className="text-xs">Loading mechanical components registry...</span>
                  </td>
                </tr>
              ) : parts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400 text-xs">
                    No components found matching current search criteria.
                  </td>
                </tr>
              ) : (
                parts.map((part) => (
                  <tr key={part.id} className="hover:bg-slate-50/70 transition-colors">
                    <td>
                      <div className="font-mono font-bold text-blue-600 text-xs">
                        {part.id}
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {part.manufactured_on || 'Mfg: Standard'}
                      </span>
                    </td>
                    <td>
                      <div className="font-bold text-slate-900 text-xs">{part.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {part.part_number} <span className="text-slate-400">(Rev {part.revision})</span>
                      </div>
                    </td>
                    <td className="text-xs text-slate-600">
                      <div>{part.material || 'Standard Alloy'}</div>
                      <div className="text-[11px] text-slate-400 font-mono">Lot: {part.lot || 'N/A'}</div>
                    </td>
                    <td>
                      <div className="flex items-center gap-1 text-xs font-semibold text-slate-700">
                        <MapPin className="w-3.5 h-3.5 text-blue-600" />
                        <span>{part.current_location}</span>
                      </div>
                    </td>
                    <td>
                      {getStatusBadge(part.status)}
                    </td>
                    <td>
                      <span className={`inline-block font-semibold text-[10px] px-2 py-0.5 rounded ${
                        part.quality_status === 'Passed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : part.quality_status === 'Rejected'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}>
                        {part.quality_status || 'Pending'}
                      </span>
                    </td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => navigate(`/parts/${encodeURIComponent(part.id)}`)}
                          className="btn btn-sm btn-secondary text-xs"
                          title="View Details & History"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Details</span>
                        </button>
                        {user?.role !== 'viewer' && (
                          <button
                            type="button"
                            onClick={() => trackerApi.openLabelPdf(part.id, { code_type: 'QR' })}
                            className="btn btn-sm btn-ghost text-xs text-blue-600"
                            title="Print QR Label"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Register Part Modal */}
      <Modal
        open={showRegisterModal}
        onClose={() => setShowRegisterModal(false)}
        title="Register New Mechanical Component"
        size="lg"
      >
        <form onSubmit={handleRegisterSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Part Number"
              placeholder="e.g. SH-4521"
              required
              value={formData.part_number}
              onChange={(e) => setFormData({ ...formData, part_number: e.target.value.toUpperCase() })}
            />
            <Input
              label="Revision"
              placeholder="e.g. A or B"
              required
              value={formData.revision}
              onChange={(e) => setFormData({ ...formData, revision: e.target.value.toUpperCase() })}
            />
            <Input
              label="Component Name"
              placeholder="e.g. Drive Shaft Splined"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Material Specification"
              placeholder="e.g. EN8 / 42CrMo4"
              required
              value={formData.material}
              onChange={(e) => setFormData({ ...formData, material: e.target.value })}
            />
            <Input
              label="Lot / Heat Number"
              placeholder="e.g. L-0911"
              required
              value={formData.lot}
              onChange={(e) => setFormData({ ...formData, lot: e.target.value })}
            />
            <Input
              label="Serial Number (Optional)"
              placeholder="e.g. SN-00123"
              value={formData.serial}
              onChange={(e) => setFormData({ ...formData, serial: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Quantity"
              type="number"
              min="1"
              required
              value={formData.quantity}
              onChange={(e) => setFormData({ ...formData, quantity: parseInt(e.target.value) || 1 })}
            />
            <Select
              label="Origin Facility"
              value={formData.origin_location}
              onChange={(e) => setFormData({ ...formData, origin_location: e.target.value })}
            >
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>{loc.name} ({loc.id})</option>
              ))}
            </Select>
            <Input
              label="Manufactured Date (YYYYMMDD)"
              placeholder="e.g. 20241124"
              required
              value={formData.manufactured_on}
              onChange={(e) => setFormData({ ...formData, manufactured_on: e.target.value })}
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <Button variant="secondary" size="md" type="button" onClick={() => setShowRegisterModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="md" type="submit" loading={registering}>
              Register & Sign QR
            </Button>
          </div>
        </form>
      </Modal>

      {/* Import Modal */}
      <Modal
        open={showImportModal}
        onClose={() => {
          setShowImportModal(false);
          setImportResult(null);
        }}
        title="Batch Import Parts via CSV/Excel"
        size="md"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-500 leading-relaxed">
            Upload a spreadsheet containing parts data. Columns required: <code className="font-mono text-slate-700 bg-slate-100 px-1 py-0.5 rounded">part_number</code>, <code className="font-mono text-slate-700 bg-slate-100 px-1 py-0.5 rounded">revision</code>, <code className="font-mono text-slate-700 bg-slate-100 px-1 py-0.5 rounded">name</code>, <code className="font-mono text-slate-700 bg-slate-100 px-1 py-0.5 rounded">material</code>, <code className="font-mono text-slate-700 bg-slate-100 px-1 py-0.5 rounded">lot</code>.
          </p>

          <div className="border-2 border-dashed border-slate-200 rounded-xl p-8 text-center hover:border-blue-500 transition-colors">
            <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <label className="cursor-pointer">
              <span className="btn btn-primary btn-sm">Select CSV or Excel File</span>
              <input
                type="file"
                accept=".csv, .xlsx, .xls"
                onChange={handleImportSubmit}
                className="hidden"
              />
            </label>
            <p className="text-[11px] text-slate-400 mt-2">Max file size: 5MB</p>
          </div>

          {importResult && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
              <div className="font-bold text-slate-800">Import Results:</div>
              <div className="text-emerald-600 font-semibold">✓ {importResult.imported_count || 0} parts registered successfully.</div>
              {importResult.errors && importResult.errors.length > 0 && (
                <div className="text-red-500 font-medium">⚠️ {importResult.errors.length} rows skipped due to validation errors.</div>
              )}
            </div>
          )}

          <div className="flex justify-end pt-3 border-t border-slate-100">
            <Button
              variant="secondary"
              size="md"
              onClick={() => {
                setShowImportModal(false);
                setImportResult(null);
              }}
            >
              Close
            </Button>
          </div>
        </div>
      </Modal>

      <PartRegisterModal
        open={showUnitRegisterModal}
        onClose={() => setShowUnitRegisterModal(false)}
        onRegistered={() => loadParts()}
      />
    </div>
  );
};
