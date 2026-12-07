import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Package, Plus, RefreshCw, AlertTriangle, FileText, ExternalLink, LayoutGrid, Table as TableIcon
} from 'lucide-react';
import { trackerApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  PageHeader, DataTable, DataTableColumn, Button, Modal
} from '../../components/ui';
import type { PartCatalog } from '../../types';

export const PartCatalogue: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const canCreate = user?.role === 'admin';

  const [catalogue, setCatalogue] = useState<PartCatalog[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  // Create / Edit Modal
  const [showModal, setShowModal] = useState(false);
  const [editingCat, setEditingCat] = useState<PartCatalog | null>(null);
  const [partNumber, setPartNumber] = useState('');
  const [name, setName] = useState('');
  const [revision, setRevision] = useState('A');
  const [material, setMaterial] = useState('');
  const [description, setDescription] = useState('');
  const [minStock, setMinStock] = useState(0);
  const [drawingUrl, setDrawingUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCatalogue = useCallback(async () => {
    setLoading(true);
    try {
      const data = await trackerApi.getPartCatalog();
      setCatalogue(data);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load part catalog');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadCatalogue();
  }, [loadCatalogue]);

  const openEditModal = (c: PartCatalog) => {
    setEditingCat(c);
    setPartNumber(c.part_number);
    setName(c.name);
    setRevision(c.revision || 'A');
    setMaterial(c.material || '');
    setDescription(c.description || '');
    setMinStock(c.min_stock_level || 0);
    setDrawingUrl(c.drawing_url || '');
    setError(null);
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!partNumber.trim() || !name.trim() || !material.trim()) {
      setError('Part Number, Part Name, and Material specification are required.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingCat) {
        await trackerApi.updatePartCatalog(editingCat.id, {
          name: name.trim(),
          revision: revision.trim().toUpperCase() || 'A',
          material: material.trim(),
          description: description.trim() || undefined,
          min_stock_level: Number(minStock) || 0,
          drawing_url: drawingUrl.trim() || undefined
        });
        toast.success(`Catalog part ${editingCat.part_number} updated`);
      } else {
        await trackerApi.createPartCatalog({
          part_number: partNumber.trim().toUpperCase(),
          name: name.trim(),
          revision: revision.trim().toUpperCase() || 'A',
          material: material.trim(),
          description: description.trim() || undefined,
          min_stock_level: Number(minStock) || 0,
          drawing_url: drawingUrl.trim() || undefined
        });
        toast.success(`Catalog part ${partNumber.trim().toUpperCase()} added`);
      }
      setShowModal(false);
      setEditingCat(null);
      setPartNumber('');
      setName('');
      setRevision('A');
      setMaterial('');
      setDescription('');
      setMinStock(0);
      setDrawingUrl('');
      loadCatalogue();
    } catch (err: any) {
      setError(err.message || 'Failed to save catalog item');
    } finally {
      setSubmitting(false);
    }
  };

  const columns: DataTableColumn<PartCatalog>[] = [
    {
      key: 'part_number',
      header: 'Part Number',
      sortable: true,
      render: (c) => (
        <span className="font-mono font-semibold text-[#172033] dark:text-white bg-slate-100 dark:bg-[#17243A] px-2 py-0.5 rounded">
          {c.part_number}
        </span>
      )
    },
    {
      key: 'revision',
      header: 'Rev',
      sortable: true,
      align: 'center',
      render: (c) => (
        <span className="font-mono text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
          REV {c.revision}
        </span>
      )
    },
    {
      key: 'name',
      header: 'Part Name',
      sortable: true,
      render: (c) => (
        <div>
          <p className="font-medium text-[#172033] dark:text-white">{c.name}</p>
          {c.description && <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate max-w-xs">{c.description}</p>}
        </div>
      )
    },
    {
      key: 'material',
      header: 'Material Spec',
      sortable: true,
      render: (c) => <span className="font-mono text-xs text-[#172033] dark:text-slate-200">{c.material}</span>
    },
    {
      key: 'total_units',
      header: 'Total Units',
      sortable: true,
      align: 'right',
      render: (c) => <span className="font-mono font-semibold text-[#172033] dark:text-white tabular-nums">{c.total_units || 0}</span>
    },
    {
      key: 'in_stock_units',
      header: 'In Stock',
      sortable: true,
      align: 'right',
      render: (c) => (
        <span className="font-mono font-semibold text-[#16A34A] dark:text-emerald-400 tabular-nums">{c.in_stock_units || 0}</span>
      )
    },
    {
      key: 'min_stock_level',
      header: 'Min Stock',
      sortable: true,
      align: 'right',
      render: (c) => <span className="font-mono text-xs text-[#64748B] dark:text-slate-400 tabular-nums">{c.min_stock_level || 0}</span>
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      exportValue: () => '',
      render: (c) => (
        <div className="flex items-center justify-end gap-2">
          <Link
            to={`${user?.role === 'viewer' ? '/viewer' : '/admin'}/inventory?catalog_id=${c.id}`}
            className="text-[#2563EB] dark:text-blue-400 hover:text-[#172033] dark:text-white text-xs font-medium inline-flex items-center gap-1 hover:underline"
          >
            <span>Matrix</span>
            <ExternalLink className="w-3 h-3" />
          </Link>
          {canCreate && (
            <Button size="sm" variant="secondary" onClick={() => openEditModal(c)}>
              Edit
            </Button>
          )}
        </div>
      )
    }
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Master Part Catalogue"
        subtitle="Engineering specifications, material grades, and stock unit rollups"
        badge={
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-[#17243A] text-[#172033] dark:text-slate-200 border border-[#E2E8F0] dark:border-[#24344D]">
            <Package className="w-3.5 h-3.5" />
            {catalogue.length} Parts
          </span>
        }
        action={
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#E2E8F0] dark:border-[#24344D] bg-white dark:bg-[#111C2E] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-md text-xs ${viewMode === 'table' ? 'bg-navy-900 text-white' : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:text-white'}`}
                title="Table view"
              >
                <TableIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`p-1.5 rounded-md text-xs ${viewMode === 'cards' ? 'bg-navy-900 text-white' : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:text-white'}`}
                title="Card view"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
            <Button variant="secondary" size="sm" onClick={loadCatalogue}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
            {canCreate && (
              <Button
                variant="primary"
                onClick={() => {
                  setEditingCat(null);
                  setPartNumber('');
                  setName('');
                  setRevision('A');
                  setMaterial('');
                  setDescription('');
                  setMinStock(0);
                  setDrawingUrl('');
                  setError(null);
                  setShowModal(true);
                }}
              >
                <Plus className="w-4 h-4" />
                <span>Add Catalog Item</span>
              </Button>
            )}
          </div>
        }
      />

      {viewMode === 'table' ? (
        <DataTable
          data={catalogue}
          columns={columns}
          rowKey={(c) => c.id}
          loading={loading}
          searchableKeys={(c) => [c.part_number, c.name, c.material, c.revision || '', c.description || '']}
          searchPlaceholder="Search part number, material, revision..."
          exportFilename="part_catalogue"
          emptyTitle="No parts in catalog"
          emptyDescription="Add a master part specification before creating inward or outward challans."
        />
      ) : loading ? (
        <div className="card p-10 text-center text-xs text-[#64748B] dark:text-slate-400">Loading catalog items...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {catalogue.map((c) => (
            <div key={c.id} className="card p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-sm font-bold text-[#172033] dark:text-white bg-slate-100 dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] px-2.5 py-0.5 rounded-lg">
                    {c.part_number}
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-blue-50 text-blue-700 border border-blue-200">
                    REV {c.revision}
                  </span>
                </div>
                <h3 className="text-base font-bold text-[#172033] dark:text-white">{c.name}</h3>
                <div className="mt-2 space-y-1 text-xs">
                  <div className="text-[#64748B] dark:text-slate-300">
                    Material: <strong className="text-[#172033] dark:text-white font-mono">{c.material}</strong>
                  </div>
                  {c.description && <p className="text-[#64748B] dark:text-slate-400 text-[11px] line-clamp-2">{c.description}</p>}
                </div>
                <div className="mt-4 pt-3 border-t border-[#E2E8F0] dark:border-[#24344D] grid grid-cols-2 gap-2 text-center font-mono">
                  <div className="bg-[#F8FAFC] dark:bg-[#17243A] p-2 rounded-lg border border-[#E2E8F0] dark:border-[#24344D]">
                    <span className="text-[10px] text-[#64748B] dark:text-slate-400 uppercase block font-semibold">Total Units</span>
                    <strong className="text-[#172033] dark:text-white text-sm">{c.total_units || 0}</strong>
                  </div>
                  <div className="bg-emerald-50 p-2 rounded-lg border border-emerald-200">
                    <span className="text-[10px] text-[#16A34A] dark:text-emerald-400 uppercase block font-semibold">In Stock</span>
                    <strong className="text-emerald-800 text-sm">{c.in_stock_units || 0}</strong>
                  </div>
                </div>
              </div>
              <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#24344D] flex items-center justify-between text-xs">
                {c.drawing_url ? (
                  <span className="text-[#2563EB] dark:text-blue-400 font-mono text-[11px] flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5" />
                    <span>Drawing linked</span>
                  </span>
                ) : (
                  <span className="text-slate-400 text-[11px]">No drawing link</span>
                )}
                <Link
                  to={`/admin/inventory?catalog_id=${c.id}`}
                  className="text-[#2563EB] dark:text-blue-400 hover:underline font-medium flex items-center gap-1 text-[11px]"
                >
                  <span>Inventory Matrix</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Add Master Part Catalogue Item"
        subtitle="Register new part specification in the master catalog"
        size="md"
      >
        {error && (
          <div className="p-3 mb-4 rounded-lg bg-red-50 border border-red-200 text-[#DC2626] dark:text-red-400 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Part Number *</label>
              <input
                type="text"
                value={partNumber}
                onChange={(e) => setPartNumber(e.target.value)}
                required
                disabled={Boolean(editingCat)}
                placeholder="e.g. SH-4521"
                className="input font-mono uppercase"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Revision *</label>
              <input
                type="text"
                value={revision}
                onChange={(e) => setRevision(e.target.value)}
                required
                placeholder="e.g. B"
                className="input font-mono uppercase"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Part Name *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="e.g. Drive Shaft Splined"
              className="input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Material Spec *</label>
              <input
                type="text"
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                required
                placeholder="e.g. EN8 / 42CrMo4 Alloy"
                className="input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Min Stock Alert Level</label>
              <input
                type="number"
                min="0"
                value={minStock}
                onChange={(e) => setMinStock(parseInt(e.target.value) || 0)}
                className="input font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Technical Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Precision machined spline drive shaft..."
              className="input"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#172033] dark:text-slate-200 mb-1">Engineering Drawing URL</label>
            <input
              type="text"
              value={drawingUrl}
              onChange={(e) => setDrawingUrl(e.target.value)}
              placeholder="/drawings/SH-4521-RevB.pdf"
              className="input font-mono"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0] dark:border-[#24344D]">
            <Button variant="secondary" type="button" onClick={() => setShowModal(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Catalog Item'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
