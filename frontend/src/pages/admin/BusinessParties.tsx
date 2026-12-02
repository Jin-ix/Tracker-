import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2, Plus, RefreshCw, AlertTriangle, Mail, Phone, MapPin, FileText, LayoutGrid, Table as TableIcon
} from 'lucide-react';
import { trackerApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  PageHeader, DataTable, DataTableColumn, StatusBadge, Button, Modal
} from '../../components/ui';
import type { BusinessParty } from '../../types';

export const BusinessParties: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const canCreate = user?.role === 'admin';

  const [parties, setParties] = useState<BusinessParty[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  // Create Modal
  const [showModal, setShowModal] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<'client' | 'vendor' | 'both'>('vendor');
  const [contactPerson, setContactPerson] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadParties = useCallback(async () => {
    setLoading(true);
    try {
      const data = await trackerApi.getBusinessParties({
        party_type: typeFilter || undefined
      });
      setParties(data);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load business parties');
    } finally {
      setLoading(false);
    }
  }, [typeFilter, toast]);

  useEffect(() => {
    loadParties();
  }, [loadParties]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!code.trim() || !name.trim()) {
      setError('Party Code and Company Name are required.');
      return;
    }

    setSubmitting(true);
    try {
      await trackerApi.createBusinessParty({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        type,
        contact_person: contactPerson.trim() || undefined,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        gst_number: gstNumber.trim().toUpperCase() || undefined
      });
      toast.success(`Party "${name.trim()}" added`);
      setShowModal(false);
      setCode('');
      setName('');
      setContactPerson('');
      setEmail('');
      setPhone('');
      setAddress('');
      setGstNumber('');
      loadParties();
    } catch (err: any) {
      setError(err.message || 'Failed to add business party');
    } finally {
      setSubmitting(false);
    }
  };

  const columns: DataTableColumn<BusinessParty>[] = [
    {
      key: 'code',
      header: 'Party Code',
      sortable: true,
      render: (p) => (
        <span className="font-mono font-semibold text-navy-900 bg-slate-100 px-2 py-0.5 rounded">
          {p.code}
        </span>
      )
    },
    {
      key: 'name',
      header: 'Company / Entity Name',
      sortable: true,
      render: (p) => <span className="font-medium text-slate-900">{p.name}</span>
    },
    {
      key: 'type',
      header: 'Role Type',
      sortable: true,
      render: (p) => <StatusBadge status={p.type} />
    },
    {
      key: 'contact_person',
      header: 'Contact Person',
      sortable: true,
      render: (p) => <span className="text-slate-700">{p.contact_person || '—'}</span>
    },
    {
      key: 'phone',
      header: 'Phone / Email',
      render: (p) => (
        <div className="text-xs text-slate-600 space-y-0.5">
          {p.phone && <div className="font-mono">{p.phone}</div>}
          {p.email && <div className="text-slate-500">{p.email}</div>}
          {!p.phone && !p.email && '—'}
        </div>
      )
    },
    {
      key: 'gst_number',
      header: 'GSTIN',
      sortable: true,
      render: (p) => (
        <span className="font-mono text-xs text-slate-700">{p.gst_number || '—'}</span>
      )
    },
    {
      key: 'address',
      header: 'Address',
      render: (p) => (
        <span className="text-xs text-slate-500 max-w-[220px] truncate block" title={p.address}>
          {p.address || '—'}
        </span>
      )
    }
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Business Parties Registry"
        subtitle="Unified directory of suppliers, OEM clients, and dual-role subcontracting vendors"
        badge={
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            <Building2 className="w-3.5 h-3.5" />
            {parties.length} Parties
          </span>
        }
        action={
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-md text-xs ${viewMode === 'table' ? 'bg-navy-900 text-white' : 'text-slate-500 hover:text-slate-900'}`}
                title="Table view"
              >
                <TableIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`p-1.5 rounded-md text-xs ${viewMode === 'cards' ? 'bg-navy-900 text-white' : 'text-slate-500 hover:text-slate-900'}`}
                title="Card view"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
            <Button variant="secondary" size="sm" onClick={loadParties}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
            {canCreate && (
              <Button
                variant="primary"
                onClick={() => {
                  setError(null);
                  setShowModal(true);
                }}
              >
                <Plus className="w-4 h-4" />
                <span>Add Business Party</span>
              </Button>
            )}
          </div>
        }
      />

      {viewMode === 'table' ? (
        <DataTable
          data={parties}
          columns={columns}
          rowKey={(p) => p.id}
          loading={loading}
          searchableKeys={(p) => [p.code, p.name, p.type, p.contact_person || '', p.email || '', p.phone || '', p.gst_number || '', p.address || '']}
          searchPlaceholder="Search party code, name, GSTIN..."
          exportFilename="business_parties"
          emptyTitle="No business parties found"
          emptyDescription="Register supplying vendors, OEM clients, or dual-role subcontractors."
          toolbarFilters={
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by party type"
              className="input py-1.5 text-xs w-44"
            >
              <option value="">All Roles</option>
              <option value="vendor">Vendors (Suppliers)</option>
              <option value="client">Clients (OEM)</option>
              <option value="both">Both (Client & Vendor)</option>
            </select>
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="input py-1.5 text-xs w-44"
            >
              <option value="">All Roles</option>
              <option value="vendor">Vendors (Suppliers)</option>
              <option value="client">Clients (OEM)</option>
              <option value="both">Both (Client & Vendor)</option>
            </select>
          </div>
          {loading ? (
            <div className="card p-10 text-center text-xs text-slate-500">Loading business parties...</div>
          ) : parties.length === 0 ? (
            <div className="card p-10 text-center text-xs text-slate-500">No business parties found.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {parties.map((p) => (
                <div key={p.id} className="card p-5 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-mono text-xs font-semibold text-navy-900 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                        {p.code}
                      </span>
                      <StatusBadge status={p.type} />
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">{p.name}</h3>
                    {p.contact_person && (
                      <p className="text-xs text-slate-600 mt-1">Contact: {p.contact_person}</p>
                    )}
                    <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                      {p.email && (
                        <div className="flex items-center gap-2">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{p.email}</span>
                        </div>
                      )}
                      {p.phone && (
                        <div className="flex items-center gap-2">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{p.phone}</span>
                        </div>
                      )}
                      {p.gst_number && (
                        <div className="flex items-center gap-2 font-mono text-[11px]">
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>GST: <strong className="text-slate-900">{p.gst_number}</strong></span>
                        </div>
                      )}
                    </div>
                  </div>
                  {p.address && (
                    <div className="pt-3 border-t border-slate-200 text-xs text-slate-500 flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="line-clamp-2">{p.address}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Add Business Party"
        subtitle="Register a client, supplier vendor, or dual-role contractor"
        size="md"
      >
        {error && (
          <div className="p-3 mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleCreate} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Party Code *</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                placeholder="e.g. STEELCRAFT"
                className="input font-mono uppercase"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Party Type *</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as any)}
                className="input"
              >
                <option value="vendor">Vendor (Supplier)</option>
                <option value="client">Client (Customer)</option>
                <option value="both">Both (Client & Vendor)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Company / Entity Name *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="e.g. Steelcraft Alloys & Forgings Ltd"
              className="input"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Person</label>
              <input
                type="text"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                placeholder="e.g. Rajesh Patel"
                className="input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">GST Number</label>
              <input
                type="text"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value)}
                placeholder="e.g. 24AABCS1429B1Z8"
                className="input font-mono uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e.g. sales@company.com"
                className="input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. +91 98250 11223"
                className="input"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
            <textarea
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              rows={2}
              placeholder="e.g. Plot 42, GIDC Phase 1, Vadodara, Gujarat"
              className="input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <Button variant="secondary" type="button" onClick={() => setShowModal(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Business Party'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
