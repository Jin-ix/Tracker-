import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Alert } from '../../types';
import { CheckCircle, Clock, Check, RefreshCw, ExternalLink } from 'lucide-react';
import { Button, PageHeader, EmptyState, TableSkeleton } from '../../components/ui';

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
      setAlerts(res || []);
    } catch (e: any) {
      toast.error('Failed to load alerts', e.message);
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
      setAlerts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, is_acknowledged: true, acknowledged_by: user?.username || 'admin' } : a))
      );
      toast.success('Alert acknowledged');
    } catch (e: any) {
      toast.error('Failed to acknowledge alert', e.message);
    }
  };

  const filteredAlerts = alerts.filter((alt) => {
    if (activeTab === 'unacknowledged') return !isAck(alt);
    if (activeTab === 'critical') return alt.severity === 'critical' || alt.severity === 'error';
    if (activeTab === 'warning') return alt.severity === 'warning';
    return true;
  });

  const criticalCount = alerts.filter((a) => !isAck(a) && (a.severity === 'critical' || a.severity === 'error')).length;
  const warningCount = alerts.filter((a) => !isAck(a) && a.severity === 'warning').length;
  const unackCount = alerts.filter((a) => !isAck(a)).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Operational Alerts & Exceptions"
        subtitle="Quality rejections, damaged receipts, return exceptions, and cryptographic QR verification alerts"
        badge={
          unackCount > 0 ? (
            <span className="badge badge-red font-mono">{unackCount} ACTIVE</span>
          ) : (
            <span className="badge badge-green">ALL CLEAR</span>
          )
        }
        action={
          <div className="flex items-center gap-2">
            <select
              value={filterSeverity}
              onChange={(e) => setFilterSeverity(e.target.value)}
              aria-label="Filter alerts by severity"
              className="input h-8 text-xs py-1 w-36"
            >
              <option value="">All Severities</option>
              <option value="critical">Critical</option>
              <option value="error">Error</option>
              <option value="warning">Warning</option>
              <option value="info">Info</option>
            </select>
            <Button
              variant="secondary"
              size="sm"
              onClick={loadAlerts}
              loading={loading}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Refresh
            </Button>
          </div>
        }
      />

      {/* Restrained Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E2E8F0] dark:border-[#24344D] pb-2">
        {[
          { key: 'all', label: `All (${alerts.length})` },
          { key: 'unacknowledged', label: `Pending Action (${unackCount})` },
          { key: 'critical', label: `Critical / Error (${criticalCount})` },
          { key: 'warning', label: `Warnings (${warningCount})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key as any)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              activeTab === tab.key
                ? 'bg-[#2563EB] text-white'
                : 'text-[#64748B] dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-[#17243A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Alert List */}
      <div className="space-y-2.5">
        {loading ? (
          <TableSkeleton rows={4} />
        ) : filteredAlerts.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={<CheckCircle className="w-5 h-5 text-emerald-700" />}
              title="No Exceptions Found"
              description="All tracked mechanical units and delivery challans are currently in compliance."
            />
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
                className={`card p-4 border-l-4 ${
                  isCritical
                    ? 'border-l-red-700'
                    : isWarning
                    ? 'border-l-amber-600'
                    : 'border-l-[#1E3A5F]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`badge uppercase text-[10px] ${
                          isCritical ? 'badge-red' : isWarning ? 'badge-amber' : 'badge-blue'
                        }`}
                      >
                        {alt.severity}
                      </span>
                      <span className="text-xs font-mono font-semibold text-[#172033] dark:text-slate-200 bg-slate-100 dark:bg-[#17243A] px-2 py-0.5 rounded border border-[#E2E8F0] dark:border-[#24344D]">
                        {alt.alert_type || alt.type}
                      </span>
                      {acknowledged && (
                        <span className="badge badge-slate text-[10px]">
                          <Check className="w-3 h-3 text-[#16A34A]" aria-hidden="true" /> Acknowledged
                        </span>
                      )}
                      {dateStr && (
                        <span className="text-[11px] text-[#64748B] dark:text-slate-400 flex items-center gap-1 font-mono">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {new Date(dateStr).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>

                    <p className="text-xs sm:text-sm font-medium text-[#172033] dark:text-white leading-relaxed">{alt.message}</p>

                    {alt.part_id && (
                      <div className="flex items-center gap-2 text-xs pt-0.5">
                        <span className="text-[#64748B] dark:text-slate-400">Affected UID:</span>
                        <Link
                          to={`/parts/${encodeURIComponent(alt.part_id)}`}
                          className="font-mono font-bold text-[#2563EB] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                        >
                          {alt.part_id}
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </Link>
                      </div>
                    )}
                  </div>

                  {!acknowledged && user?.role === 'admin' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleAcknowledge(alt.id)}
                      leftIcon={<Check className="w-3.5 h-3.5 text-emerald-700" />}
                    >
                      Acknowledge
                    </Button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
