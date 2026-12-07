import React, { useState, useEffect, useCallback } from 'react';
import { ShieldCheck, RefreshCw, LogIn } from 'lucide-react';
import { securityApi } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Button, Input, PageHeader, Select } from '../../components/ui';

interface SecurityEvent {
  id: number;
  event_type: string;
  outcome: 'success' | 'failure' | 'denied';
  user_id?: string | null;
  username?: string | null;
  ip_address?: string | null;
  resource_type?: string | null;
  resource_id?: string | null;
  detail?: string | null;
  timestamp: string;
}

const EVENT_LABELS: Record<string, string> = {
  login_success: 'Sign-in',
  login_failed: 'Failed sign-in',
  login_locked: 'Account locked',
  lockout_cleared: 'Lockout cleared',
  logout: 'Sign-out',
  password_changed: 'Password changed',
  password_reset_requested: 'Reset requested',
  password_reset_issued: 'Reset token issued',
  password_reset_completed: 'Password reset',
  account_deactivated: 'Account deactivated',
  account_reactivated: 'Account reactivated',
  user_created: 'User created',
  role_changed: 'Role changed',
  permission_changed: 'Permission changed',
  access_denied: 'Access denied',
  unauthorized: 'Unauthenticated access',
  rate_limited: 'Rate limited',
  qr_lookup_failed: 'QR lookup failed',
  qr_invalid: 'Invalid QR code',
  upload_rejected: 'Upload rejected',
  inward_created: 'Inward transaction',
  outward_created: 'Outward transaction',
  dispatch: 'Dispatch',
  return: 'Return receipt',
  scan_recorded: 'Scan recorded',
  settings_changed: 'Settings changed',
};

const outcomeBadge = (outcome: string) =>
  outcome === 'success' ? (
    <span className="badge badge-green text-[10px]">success</span>
  ) : outcome === 'denied' ? (
    <span className="badge badge-amber text-[10px]">denied</span>
  ) : (
    <span className="badge badge-red text-[10px]">failure</span>
  );

export const SecurityLogPage: React.FC = () => {
  const toast = useToast();
  const [items, setItems] = useState<SecurityEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [types, setTypes] = useState<{ event_type: string; count: number }[]>([]);
  const [loginActivity, setLoginActivity] = useState<SecurityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [eventType, setEventType] = useState('');
  const [outcome, setOutcome] = useState('');
  const [username, setUsername] = useState('');
  const [skip, setSkip] = useState(0);
  const limit = 50;

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [page, typeList, activity] = await Promise.all([
        securityApi.getSecurityEvents({
          event_type: eventType || undefined,
          outcome: outcome || undefined,
          username: username.trim() || undefined,
          skip,
          limit,
        }),
        securityApi.getSecurityEventTypes(),
        securityApi.getLoginActivity(10),
      ]);
      setItems(page.items || []);
      setTotal(page.total || 0);
      setTypes(typeList || []);
      setLoginActivity(activity.items || []);
    } catch (e: any) {
      toast.error('Security log unavailable', e.message);
    } finally {
      setLoading(false);
    }
  }, [eventType, outcome, username, skip, toast]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Security Log"
        subtitle="Append-only record of sign-in attempts, account changes, denied access and sensitive actions"
        badge={<span className="badge badge-navy font-mono">APPEND-ONLY</span>}
        action={
          <Button variant="secondary" size="sm" onClick={load} leftIcon={<RefreshCw className="w-3.5 h-3.5" />}>
            Refresh
          </Button>
        }
      />

      <div className="card p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Select label="Event" value={eventType} onChange={(e) => { setSkip(0); setEventType(e.target.value); }}>
            <option value="">All events</option>
            {types.map((t) => (
              <option key={t.event_type} value={t.event_type}>
                {EVENT_LABELS[t.event_type] || t.event_type} ({t.count})
              </option>
            ))}
          </Select>
          <Select label="Outcome" value={outcome} onChange={(e) => { setSkip(0); setOutcome(e.target.value); }}>
            <option value="">All outcomes</option>
            <option value="success">Success</option>
            <option value="failure">Failure</option>
            <option value="denied">Denied</option>
          </Select>
          <Input label="Username" value={username} onChange={(e) => { setSkip(0); setUsername(e.target.value); }} placeholder="Filter by username" />
        </div>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <div className="p-6 text-xs text-[#64748B]">Loading security events…</div>
        ) : items.length === 0 ? (
          <div className="p-6 text-xs text-[#64748B]">No security events match these filters.</div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-[#E2E8F0] dark:divide-[#24344D]">
              {items.map((event) => (
                <div key={event.id} className="p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#172033] dark:text-white">
                      {EVENT_LABELS[event.event_type] || event.event_type}
                    </span>
                    {outcomeBadge(event.outcome)}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#64748B]">
                    <span className="font-mono">{new Date(event.timestamp).toLocaleString()}</span>
                    <span>User: <strong className="text-[#172033] dark:text-slate-200">{event.username || '—'}</strong></span>
                    {event.ip_address && <span className="font-mono">IP: {event.ip_address}</span>}
                  </div>
                  {(event.resource_type || event.resource_id || event.detail) && (
                    <p className="text-[11px] text-[#64748B] dark:text-slate-300 break-words">
                      {[event.resource_type, event.resource_id].filter(Boolean).join(' ')}
                      {event.detail ? ` — ${event.detail}` : ''}
                    </p>
                  )}
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
              <thead className="bg-[#F4F6F8] dark:bg-[#0B1220] text-left">
                <tr>
                  <th className="px-4 py-2.5 font-semibold text-[#64748B]">Time</th>
                  <th className="px-4 py-2.5 font-semibold text-[#64748B]">Event</th>
                  <th className="px-4 py-2.5 font-semibold text-[#64748B]">Outcome</th>
                  <th className="px-4 py-2.5 font-semibold text-[#64748B]">User</th>
                  <th className="px-4 py-2.5 font-semibold text-[#64748B]">Source</th>
                  <th className="px-4 py-2.5 font-semibold text-[#64748B]">Details</th>
                </tr>
              </thead>
              <tbody>
                {items.map((event) => (
                  <tr key={event.id} className="border-t border-[#E2E8F0] dark:border-[#24344D]">
                    <td className="px-4 py-2 whitespace-nowrap font-mono text-[11px]">{new Date(event.timestamp).toLocaleString()}</td>
                    <td className="px-4 py-2">{EVENT_LABELS[event.event_type] || event.event_type}</td>
                    <td className="px-4 py-2">{outcomeBadge(event.outcome)}</td>
                    <td className="px-4 py-2">{event.username || '—'}</td>
                    <td className="px-4 py-2 font-mono text-[11px]">{event.ip_address || '—'}</td>
                    <td className="px-4 py-2 text-[#64748B] max-w-md truncate" title={event.detail || ''}>
                      {[event.resource_type, event.resource_id].filter(Boolean).join(' ')}
                      {event.detail ? ` — ${event.detail}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </>
        )}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 border-t border-[#E2E8F0] dark:border-[#24344D] text-xs text-[#64748B]">
          <span>
            {total === 0 ? 0 : skip + 1}–{Math.min(skip + limit, total)} of {total}
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={skip === 0} onClick={() => setSkip(Math.max(0, skip - limit))}>
              Previous
            </Button>
            <Button variant="secondary" size="sm" disabled={skip + limit >= total} onClick={() => setSkip(skip + limit)}>
              Next
            </Button>
          </div>
        </div>
      </div>

      <div className="card p-4">
        <div className="flex items-center gap-2 mb-3">
          <LogIn className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[#172033] dark:text-white">Recent sign-in activity</h3>
        </div>
        <ul className="space-y-1.5 text-xs">
          {loginActivity.map((event) => (
            <li key={event.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {outcomeBadge(event.outcome)}
              <span className="font-mono text-[11px] text-[#64748B]">{new Date(event.timestamp).toLocaleString()}</span>
              <span>{EVENT_LABELS[event.event_type] || event.event_type}</span>
              <span className="text-[#64748B]">{event.username || 'unknown user'}{event.ip_address ? ` from ${event.ip_address}` : ''}</span>
            </li>
          ))}
          {loginActivity.length === 0 && (
            <li className="flex items-center gap-2 text-[#64748B]">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" /> No sign-in activity recorded yet.
            </li>
          )}
        </ul>
      </div>
    </div>
  );
};
