import React, { useState, useEffect } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Alert } from '../../types';
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  ShieldAlert,
  Filter,
  Check,
  RefreshCw,
  AlertOctagon,
  Info,
  ExternalLink
} from 'lucide-react';
import { Badge, Button, PageHeader, Card, Spinner, EmptyState } from '../../components/ui';
import { Link } from 'react-router-dom';

export const AlertsPage: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterSeverity, setFilterSeverity] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'unacknowledged' | 'critical' | 'warning'>('all');

  const loadAlerts = async () => {
    try {
      setLoading(true);
      const q = new URLSearchParams();
      if (filterSeverity) q.append('severity', filterSeverity);
      const res = await apiRequest<Alert[]>(`/alerts?${q.toString()}`);
      setAlerts(res);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
  }, [filterSeverity]);

  const isAck = (a: Alert) => Boolean(a.is_acknowledged || a.acknowledged_by);

  const handleAcknowledge = async (id: string) => {
    try {
      await apiRequest(`/alerts/${id}/acknowledge`, { method: 'POST' });
      setAlerts(prev => prev.map(a => a.id === id ? { ...a, is_acknowledged: true, acknowledged_by: user?.username || 'admin' } : a));
      toast.success('Alert acknowledged');
    } catch (e: any) {
      toast.error('Failed to acknowledge alert', e.message);
    }
  };

  const filteredAlerts = alerts.filter(alt => {
    if (activeTab === 'unacknowledged') return !isAck(alt);
    if (activeTab === 'critical') return alt.severity === 'critical' || alt.severity === 'error';
    if (activeTab === 'warning') return alt.severity === 'warning';
    return true;
  });

  const criticalCount = alerts.filter(a => !isAck(a) && (a.severity === 'critical' || a.severity === 'error')).length;
  const warningCount = alerts.filter(a => !isAck(a) && a.severity === 'warning').length;
  const unackCount = alerts.filter(a => !isAck(a)).length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">System Alerts & Exceptions</h1>
            {unackCount > 0 && (
              <span className="badge badge-red font-mono font-bold animate-pulse">
                {unackCount} ACTIVE
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Real-time shop-floor exceptions, destination mismatches, duplicate scans, damaged parts, and tampered QR signatures
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={filterSeverity}
            onChange={(e) => setFilterSeverity(e.target.value)}
            className="input text-xs py-2 h-9 bg-slate-50 border-slate-200"
          >
            <option value="">All Severities</option>
            <option value="critical">Critical</option>
            <option value="error">Error</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </select>
          <Button
            variant="secondary"
            size="md"
            onClick={loadAlerts}
            leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('all')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
            activeTab === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          All Alerts ({alerts.length})
        </button>
        <button
          onClick={() => setActiveTab('unacknowledged')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
            activeTab === 'unacknowledged' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <span>Pending Action</span>
          {unackCount > 0 && (
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${activeTab === 'unacknowledged' ? 'bg-white text-blue-600 font-bold' : 'bg-red-100 text-red-700'}`}>
              {unackCount}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('critical')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
            activeTab === 'critical' ? 'bg-red-600 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <span>Critical / Error</span>
          {criticalCount > 0 && (
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${activeTab === 'critical' ? 'bg-white text-red-600 font-bold' : 'bg-red-100 text-red-700'}`}>
              {criticalCount}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('warning')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
            activeTab === 'warning' ? 'bg-amber-600 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <span>Warnings</span>
          {warningCount > 0 && (
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${activeTab === 'warning' ? 'bg-white text-amber-600 font-bold' : 'bg-amber-100 text-amber-700'}`}>
              {warningCount}
            </span>
          )}
        </button>
      </div>

      {/* Alert List */}
      <div className="space-y-3">
        {loading ? (
          <div className="card p-12 text-center">
            <Spinner size="lg" className="mx-auto mb-3" />
            <p className="text-xs text-slate-500 font-medium">Scanning live exception feed...</p>
          </div>
        ) : filteredAlerts.length === 0 ? (
          <div className="card p-12 text-center">
            <div className="w-12 h-12 bg-green-50 text-green-600 rounded-full flex items-center justify-center mx-auto mb-3 border border-green-200">
              <CheckCircle className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-800 text-sm">No Active Exceptions</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              All mechanical components, shipments and floor transactions are in compliance.
            </p>
          </div>
        ) : (
          filteredAlerts.map((alt) => {
            const isCritical = alt.severity === 'critical' || alt.severity === 'error';
            const isWarning = alt.severity === 'warning';
            const acknowledged = isAck(alt);
            const dateStr = alt.created_at || alt.raised_at;

            return (
              <div
                key={alt.id}
                className={`card p-4 transition-all border-l-4 ${
                  isCritical
                    ? 'border-l-red-600 bg-red-50/20'
                    : isWarning
                    ? 'border-l-amber-500 bg-amber-50/20'
                    : 'border-l-blue-500 bg-blue-50/20'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`badge uppercase font-bold text-[10px] ${
                          isCritical
                            ? 'badge-red'
                            : isWarning
                            ? 'badge-amber'
                            : 'badge-blue'
                        }`}
                      >
                        {alt.severity}
                      </span>
                      <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                        {alt.alert_type || alt.type}
                      </span>
                      {acknowledged && (
                        <span className="badge badge-slate text-[10px] flex items-center gap-1">
                          <Check className="w-3 h-3 text-green-600" /> Acknowledged
                        </span>
                      )}
                      {dateStr && (
                        <span className="text-[11px] text-slate-400 flex items-center gap-1 ml-auto sm:ml-0">
                          <Clock className="w-3 h-3" />
                          {new Date(dateStr).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </span>
                      )}
                    </div>

                    <p className="text-sm font-medium text-slate-800 leading-relaxed">
                      {alt.message}
                    </p>

                    {alt.part_id && (
                      <div className="flex items-center gap-2 text-xs pt-0.5">
                        <span className="text-slate-400">Affected Part:</span>
                        <Link
                          to={`/admin/parts/${alt.part_id}`}
                          className="font-mono font-bold text-blue-600 hover:underline flex items-center gap-1"
                        >
                          {alt.part_id}
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      </div>
                    )}
                  </div>

                  <div className="shrink-0 flex items-center gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                    {!acknowledged && user?.role === 'admin' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleAcknowledge(alt.id)}
                        leftIcon={<Check className="w-3.5 h-3.5 text-green-600" />}
                      >
                        Acknowledge
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
