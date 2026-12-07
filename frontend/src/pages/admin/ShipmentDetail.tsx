import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import {
  Truck,
  ArrowLeft,
  FileDown,
  QrCode,
  CheckCircle,
  AlertTriangle,
  Clock,
  User,
  Phone,
  FileText,
  MapPin,
  Calendar,
  Layers,
  ChevronRight,
  ShieldCheck,
  CheckCircle2,
  Box
} from 'lucide-react';
import { Badge, Button, Card, Spinner } from '../../components/ui';

export const ShipmentDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [shipment, setShipment] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadShipment() {
      if (!id) return;
      try {
        setLoading(true);
        const data = await apiRequest(`/shipments/${id}`);
        setShipment(data);
      } catch (err: any) {
        setError(err.message || 'Failed to load shipment');
      } finally {
        setLoading(false);
      }
    }
    loadShipment();
  }, [id]);

  if (loading) {
    return (
      <div className="card p-16 text-center max-w-6xl mx-auto">
        <Spinner size="lg" className="mx-auto mb-3" />
        <p className="text-xs text-slate-500 font-medium">Loading shipment reconciliation record...</p>
      </div>
    );
  }

  if (error || !shipment) {
    return (
      <div className="card p-12 text-center max-w-lg mx-auto">
        <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-900 mb-1">Consignment Record Not Found</h2>
        <p className="text-xs text-slate-500 mb-4">{error || 'Invalid shipment record'}</p>
        <Button variant="primary" size="md" onClick={() => navigate(-1)}>
          Go Back
        </Button>
      </div>
    );
  }

  const s = shipment;
  const recon = s.reconciliation || {};

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900 tracking-tight font-mono">{s.challan_number}</h1>
              <span className={`badge font-bold text-[10px] ${
                s.status === 'Dispatched' || s.status === 'In Transit'
                  ? 'badge-purple'
                  : s.status === 'Received' || s.status === 'Verified'
                  ? 'badge-green'
                  : 'badge-slate'
              }`}>
                {s.status}
              </span>
            </div>
            <p className="text-xs text-slate-500 font-mono mt-0.5">
              Shipment Ref: {s.id} • Issued on {s.created_at ? new Date(s.created_at).toLocaleDateString() : 'N/A'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={`/api/shipments/${s.id}/challan.pdf`}
            target="_blank"
            rel="noreferrer"
            className="btn btn-primary btn-md text-xs shadow-sm"
          >
            <FileDown className="w-4 h-4" />
            <span>Download Challan PDF</span>
          </a>
        </div>
      </div>

      {/* Progress & Reconciliation Card */}
      <div className="card p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block">
              Consignment Progress & Delivery Reconciliation
            </span>
            <span className="text-sm font-bold text-slate-900">
              {recon.total_received} of {recon.total_sent} items received ({recon.progress_pct}%)
            </span>
          </div>
          <span className={`badge font-bold text-xs py-1 px-3 ${
            recon.status === 'Fully Reconciled'
              ? 'badge-green'
              : recon.status === 'Discrepancy Detected'
              ? 'badge-red'
              : 'badge-amber'
          }`}>
            Reconciliation: {recon.status}
          </span>
        </div>

        {/* Progress bar */}
        <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden flex my-2">
          <div
            className="bg-emerald-500 h-full transition-all duration-500"
            style={{ width: `${recon.progress_pct}%` }}
          />
        </div>

        {/* Breakdown counters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-3 border-t border-slate-100 text-xs">
          <div className="p-3 bg-slate-50 rounded-xl">
            <span className="text-slate-400 text-[11px] block">Dispatched Quantity</span>
            <strong className="text-lg text-slate-900 font-mono">{recon.total_sent}</strong>
          </div>
          <div className="p-3 bg-emerald-50 rounded-xl">
            <span className="text-emerald-700 text-[11px] block">Received (Accepted)</span>
            <strong className="text-lg text-emerald-700 font-mono">{recon.total_received - recon.total_damaged}</strong>
          </div>
          <div className="p-3 bg-red-50 rounded-xl">
            <span className="text-red-700 text-[11px] block">Damaged / Rejected</span>
            <strong className="text-lg text-red-700 font-mono">{recon.total_damaged}</strong>
          </div>
          <div className="p-3 bg-amber-50 rounded-xl">
            <span className="text-amber-700 text-[11px] block">Pending Receiving</span>
            <strong className="text-lg text-amber-700 font-mono">{recon.total_pending}</strong>
          </div>
        </div>
      </div>

      {/* Logistics & Consignment QR Card */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 card p-6 space-y-4">
          <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2 pb-2 border-b border-slate-100">
            <Truck className="w-4 h-4 text-blue-600" />
            <span>Logistics & Transporter Route</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-slate-400 block text-[11px] mb-1">Origin Facility (From)</span>
              <p className="font-bold text-slate-900 text-sm">{s.from_location_name || s.from_location}</p>
              <span className="text-slate-500 font-mono text-[10px]">{s.from_location}</span>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-slate-400 block text-[11px] mb-1">Destination Facility (To)</span>
              <p className="font-bold text-slate-900 text-sm text-blue-600">{s.to_location_name || s.to_location}</p>
              <span className="text-slate-500 font-mono text-[10px]">{s.to_location}</span>
            </div>

            <div>
              <span className="text-slate-400 block text-[11px] mb-0.5">Carrier / Transporter</span>
              <p className="font-semibold text-slate-800">{s.transporter || 'Direct Fleet'}</p>
            </div>

            <div>
              <span className="text-slate-400 block text-[11px] mb-0.5">Vehicle License Plate</span>
              <p className="font-mono font-bold text-slate-800">{s.vehicle_number || 'N/A'}</p>
            </div>

            <div>
              <span className="text-slate-400 block text-[11px] mb-0.5">Driver Contact</span>
              <p className="font-semibold text-slate-800">{s.driver_name || 'N/A'} {s.driver_phone && `(${s.driver_phone})`}</p>
            </div>

            <div>
              <span className="text-slate-400 block text-[11px] mb-0.5">Tax Invoice / E-Way Bill</span>
              <p className="font-mono text-slate-800">{s.eway_bill_number || s.gst_number || 'Internal Transfer'}</p>
            </div>
          </div>

          {s.remarks && (
            <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl text-xs text-amber-900">
              <span className="font-bold block mb-0.5">Consignment Notes / Instructions:</span>
              {s.remarks}
            </div>
          )}
        </div>

        {/* Consignment QR Box */}
        <div className="card p-6 flex flex-col items-center justify-between text-center">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Consignment QR Code</h3>
            <p className="text-[11px] text-slate-500 mt-1">
              Scan with Mobile App to batch-receive this shipment
            </p>
          </div>

          <div className="my-4 p-4 bg-slate-900 rounded-2xl shadow-inner text-white flex flex-col items-center">
            <QrCode className="w-24 h-24 text-white" />
            <span className="font-mono text-[10px] text-slate-300 mt-2 block break-all max-w-[150px]">
              {s.challan_number}
            </span>
          </div>

          <span className="badge badge-purple text-[10px] font-mono">
            HMAC Encrypted Manifest
          </span>
        </div>
      </div>

      {/* Itemised Parts Table */}
      <div className="card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-[#24344D] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">Manifest Line Items</h2>
            <p className="text-xs text-slate-400 mt-0.5">Component breakdown and individual reconciliation</p>
          </div>
          <span className="badge badge-slate font-bold text-xs">
            {s.items?.length || 0} Parts Listed
          </span>
        </div>

        <div className="md:hidden divide-y divide-slate-100 dark:divide-[#24344D]">
          {s.items?.map((item: any) => (
            <div key={item.id} className="p-3.5 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono font-bold text-blue-600">{item.part_id}</div>
                  <div className="font-bold text-slate-900 dark:text-white">{item.part_name}</div>
                  <div className="text-[11px] font-mono text-slate-400">{item.part_number}</div>
                </div>
                <span className="badge badge-slate text-[10px] font-semibold shrink-0">{item.current_part_status}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px] bg-slate-50 dark:bg-[#17243A] p-2 rounded">
                <div>
                  <span className="text-slate-400 block">Sent / Rec</span>
                  <span className="font-mono font-bold">{item.quantity_sent} / {item.quantity_received}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Lot / SN</span>
                  <span className="font-mono truncate block">{item.lot || '—'} / {item.serial || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Condition</span>
                  <span className={`badge text-[10px] font-bold ${
                    item.condition === 'OK' ? 'badge-green' : item.condition === 'Damaged' ? 'badge-red' : 'badge-amber'
                  }`}>{item.condition}</span>
                </div>
              </div>
              <Link
                to={`/admin/parts/${item.part_id}`}
                className="btn btn-sm btn-secondary w-full justify-center"
              >
                <span>Record</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Part Identity</th>
                <th>Component Name</th>
                <th>Lot & Serial</th>
                <th className="text-center">Sent</th>
                <th className="text-center">Received</th>
                <th>Inward Condition</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {s.items?.map((item: any) => (
                <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="font-mono font-bold text-blue-600 text-xs">
                    <div>{item.part_id}</div>
                    <div className="text-[11px] font-normal text-slate-400">{item.part_number}</div>
                  </td>
                  <td className="font-bold text-slate-900 text-xs">{item.part_name}</td>
                  <td className="font-mono text-xs text-slate-500">
                    <div>Lot: {item.lot || '—'}</div>
                    <div className="text-[10px] text-slate-400">SN: {item.serial || '—'}</div>
                  </td>
                  <td className="text-center font-mono font-bold text-xs">{item.quantity_sent}</td>
                  <td className="text-center font-mono font-bold text-emerald-600 text-xs">
                    {item.quantity_received}
                  </td>
                  <td>
                    <span className={`badge text-[10px] font-bold ${
                      item.condition === 'OK'
                        ? 'badge-green'
                        : item.condition === 'Damaged'
                        ? 'badge-red'
                        : 'badge-amber'
                    }`}>
                      {item.condition}
                    </span>
                  </td>
                  <td>
                    <span className="badge badge-slate text-[10px] font-semibold">{item.current_part_status}</span>
                  </td>
                  <td className="text-right">
                    <Link
                      to={`/admin/parts/${item.part_id}`}
                      className="btn btn-sm btn-ghost text-blue-600 text-xs inline-flex items-center gap-1"
                    >
                      <span>Record</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
