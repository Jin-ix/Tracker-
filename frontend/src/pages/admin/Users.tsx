import React, { useState, useEffect, useCallback } from 'react';
import { apiRequest, securityApi, usersAdminApi } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import {
  Location,
  User,
  UserActivityLogItem,
  UserDirectoryStats,
} from '../../types';
import {
  Plus,
  Check,
  Edit3,
  KeyRound,
  Search,
  Eye,
  ShieldCheck,
  Users as UsersIcon,
  Activity,
  Lock,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  Ban,
  RotateCcw,
} from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  Input,
  Modal,
  PageHeader,
  Select,
} from '../../components/ui';

type TabKey = 'users' | 'activity' | 'permissions';

const PAGE_SIZE = 15;

export const UsersPage: React.FC = () => {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<TabKey>('users');

  // Directory state
  const [users, setUsers] = useState<User[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [stats, setStats] = useState<UserDirectoryStats>({
    total_users: 0,
    admins_used: 0,
    admin_limit: 3,
    operators: 0,
    viewers: 0,
    active: 0,
    suspended: 0,
  });
  const [departments, setDepartments] = useState<string[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [page, setPage] = useState(0);

  // Activity logs & permissions
  const [activityLogs, setActivityLogs] = useState<UserActivityLogItem[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [rolePerms, setRolePerms] = useState<Record<string, Array<{ permission: string; description: string }>>>({});

  // Detail modal
  const [detailTarget, setDetailTarget] = useState<{
    user: User;
    recent_activity: UserActivityLogItem[];
  } | null>(null);

  // Create/Edit modal
  const [showModal, setShowModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    username: '',
    email: '',
    phone: '',
    employee_id: '',
    company_name: '',
    department: '',
    designation: '',
    company_responsibility: '',
    work_location: '',
    password: '',
    role: 'operator',
    assigned_locations: [] as string[],
  });

  // Suspend / Activate / Reset Password
  const [confirmSuspendUser, setConfirmSuspendUser] = useState<User | null>(null);
  const [toggling, setToggling] = useState(false);
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  const adminLimitReached = stats.admins_used >= stats.admin_limit;

  const loadDirectory = useCallback(async () => {
    try {
      setLoading(true);
      const [dir, locs] = await Promise.all([
        usersAdminApi.getDirectory({
          search: search.trim() || undefined,
          role: roleFilter || undefined,
          status: statusFilter || undefined,
          department: deptFilter || undefined,
          skip: page * PAGE_SIZE,
          limit: PAGE_SIZE,
        }),
        apiRequest<Location[]>('/locations'),
      ]);
      setUsers(dir.items || []);
      setTotalUsers(dir.total || 0);
      if (dir.stats) setStats(dir.stats);
      setDepartments(dir.departments || []);
      setLocations(locs || []);
    } catch (e: any) {
      toast.error('Failed to load user directory', e.message);
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter, deptFilter, page, toast]);

  const loadActivity = useCallback(async () => {
    try {
      setActivityLoading(true);
      const res = await usersAdminApi.getActivityLogs({ limit: 100 });
      setActivityLogs(res.items || []);
    } catch (e: any) {
      toast.error('Failed to load activity logs', e.message);
    } finally {
      setActivityLoading(false);
    }
  }, [toast]);

  const loadPermissions = useCallback(async () => {
    try {
      const res = await usersAdminApi.getRolePermissions();
      setRolePerms(res || {});
    } catch (e: any) {
      toast.error('Failed to load role permissions', e.message);
    }
  }, [toast]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    if (activeTab === 'activity') loadActivity();
    if (activeTab === 'permissions') loadPermissions();
  }, [activeTab, loadActivity, loadPermissions]);

  const openDetailModal = async (u: User) => {
    try {
      const detail = await usersAdminApi.getUserDetail(u.id);
      setDetailTarget(detail);
    } catch (e: any) {
      toast.error('Could not load user details', e.message);
    }
  };

  const openCreateModal = () => {
    setEditingUser(null);
    setFormData({
      name: '',
      username: '',
      email: '',
      phone: '',
      employee_id: '',
      company_name: '',
      department: '',
      designation: '',
      company_responsibility: '',
      work_location: '',
      password: '',
      role: 'operator',
      assigned_locations: locations.length > 0 ? [locations[0].id] : [],
    });
    setShowModal(true);
  };

  const openEditModal = (u: User) => {
    setEditingUser(u);
    setFormData({
      name: u.full_name || u.name || '',
      username: u.username,
      email: u.email || '',
      phone: u.phone || '',
      employee_id: u.employee_id || '',
      company_name: u.company_name || '',
      department: u.department || '',
      designation: u.designation || '',
      company_responsibility: u.company_responsibility || '',
      work_location: u.work_location || '',
      password: '',
      role: u.role,
      assigned_locations: u.assigned_locations || [],
    });
    setShowModal(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    try {
      setSubmitting(true);
      if (editingUser) {
        const updatePayload: any = {
          name: formData.name.trim(),
          full_name: formData.name.trim(),
          role: formData.role,
          assigned_locations: formData.assigned_locations,
        };
        if (formData.email.trim()) updatePayload.email = formData.email.trim().toLowerCase();
        if (formData.phone.trim()) updatePayload.phone = formData.phone.trim();
        if (formData.employee_id.trim()) updatePayload.employee_id = formData.employee_id.trim().toUpperCase();
        if (formData.company_name.trim()) updatePayload.company_name = formData.company_name.trim();
        if (formData.department.trim()) updatePayload.department = formData.department.trim();
        if (formData.designation.trim()) updatePayload.designation = formData.designation.trim();
        if (formData.company_responsibility.trim()) updatePayload.company_responsibility = formData.company_responsibility.trim();
        if (formData.work_location.trim()) updatePayload.work_location = formData.work_location.trim();
        if (formData.password.trim()) updatePayload.password = formData.password.trim();

        await apiRequest(`/users/${encodeURIComponent(editingUser.id)}`, {
          method: 'PUT',
          body: JSON.stringify(updatePayload),
        });
        toast.success('User account updated');
      } else {
        const createPayload: any = {
          name: formData.name.trim(),
          full_name: formData.name.trim(),
          username: formData.username.trim(),
          password: formData.password,
          role: formData.role,
          assigned_locations: formData.assigned_locations,
        };
        if (formData.email.trim()) createPayload.email = formData.email.trim().toLowerCase();
        if (formData.phone.trim()) createPayload.phone = formData.phone.trim();
        if (formData.employee_id.trim()) createPayload.employee_id = formData.employee_id.trim().toUpperCase();
        if (formData.company_name.trim()) createPayload.company_name = formData.company_name.trim();
        if (formData.department.trim()) createPayload.department = formData.department.trim();
        if (formData.designation.trim()) createPayload.designation = formData.designation.trim();
        if (formData.company_responsibility.trim()) createPayload.company_responsibility = formData.company_responsibility.trim();
        if (formData.work_location.trim()) createPayload.work_location = formData.work_location.trim();

        await apiRequest('/users', {
          method: 'POST',
          body: JSON.stringify(createPayload),
        });
        toast.success('User account created');
      }
      setShowModal(false);
      setEditingUser(null);
      loadDirectory();
    } catch (err: any) {
      toast.error(editingUser ? 'Error updating user' : 'Error creating user', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const executeSuspendOrActivate = async (u: User) => {
    setToggling(true);
    try {
      const suspended = u.account_status === 'suspended' || u.active === false;
      if (suspended) {
        await usersAdminApi.activateUser(u.id);
        toast.success('User account reactivated');
      } else {
        await usersAdminApi.suspendUser(u.id);
        toast.success('User account suspended');
      }
      loadDirectory();
    } catch (err: any) {
      toast.error('Status update failed', err.message);
    } finally {
      setToggling(false);
      setConfirmSuspendUser(null);
    }
  };

  const toggleLocation = (locId: string, list: string[], setter: (next: string[]) => void) => {
    setter(list.includes(locId) ? list.filter((id) => id !== locId) : [...list, locId]);
  };

  const openPasswordReset = async (u: User) => {
    setResetBusy(true);
    try {
      const res = await securityApi.issuePasswordReset(u.id);
      setResetTarget(u);
      setResetToken(res.reset_token);
    } catch (err: any) {
      toast.error('Could not issue a reset token', err.message);
    } finally {
      setResetBusy(false);
    }
  };

  const clearLockout = async (u: User) => {
    try {
      await securityApi.unlockAccount(u.id);
      toast.success('Sign-in lockout cleared', `@${u.username} can sign in again`);
    } catch (err: any) {
      toast.error('Could not clear the lockout', err.message);
    }
  };

  const editingAlreadyAdmin = Boolean(editingUser && editingUser.role === 'admin');
  const canAssignAdminInModal = !adminLimitReached || editingAlreadyAdmin;
  const totalPages = Math.max(1, Math.ceil(totalUsers / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <PageHeader
        title="User Management & Access Control"
        subtitle="Manage Admin (max 3), Operator, and Viewer accounts, roles, and activity logs"
        badge={
          <span className={`badge font-mono ${adminLimitReached ? 'badge-amber' : 'badge-navy'}`}>
            Admin Accounts: {stats.admins_used} / {stats.admin_limit}
          </span>
        }
        action={
          <Button variant="primary" size="sm" onClick={openCreateModal} leftIcon={<Plus className="w-3.5 h-3.5" />}>
            Create User
          </Button>
        }
      />

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Users', value: stats.total_users, accent: 'text-[#172033] dark:text-white' },
          {
            label: 'Total Admins',
            value: `${stats.admins_used} / ${stats.admin_limit}`,
            accent: adminLimitReached ? 'text-amber-600 dark:text-amber-400' : 'text-[#2563EB]',
          },
          { label: 'Total Operators', value: stats.operators, accent: 'text-[#2563EB]' },
          { label: 'Total Viewers', value: stats.viewers, accent: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Active Accounts', value: stats.active, accent: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Suspended Accounts', value: stats.suspended, accent: 'text-[#DC2626]' },
        ].map((kpi) => (
          <div key={kpi.label} className="card p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
              {kpi.label}
            </div>
            <div className={`text-lg font-bold font-mono mt-0.5 ${kpi.accent}`}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {adminLimitReached && (
        <div className="bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-400/30 text-amber-900 dark:text-amber-200 text-xs rounded-md px-3.5 py-2.5 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Maximum Admin account limit reached ({stats.admins_used} / {stats.admin_limit}).</strong> Only 3 Admin accounts are permitted in this system. Demote an existing Admin to free a slot before promoting another user.
          </span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E2E8F0] dark:border-[#24344D] pb-2">
        {[
          { key: 'users' as TabKey, label: 'Users Directory', icon: UsersIcon },
          { key: 'activity' as TabKey, label: 'Activity Logs', icon: Activity },
          { key: 'permissions' as TabKey, label: 'Role Permissions', icon: Lock },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`px-3 py-2 sm:py-1.5 min-h-[44px] sm:min-h-0 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                active
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-[#64748B] dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#17243A]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: USER DIRECTORY */}
      {activeTab === 'users' && (
        <div className="space-y-3">
          <div className="card p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="lg:col-span-2 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
                placeholder="Search name, email, employee ID, company..."
                className="input h-9 pl-8 text-xs"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(0);
              }}
              aria-label="Filter by role"
              className="input h-9 text-xs"
            >
              <option value="">All Roles</option>
              <option value="admin">Admin</option>
              <option value="operator">Operator / Staff</option>
              <option value="viewer">Viewer</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(0);
              }}
              aria-label="Filter by status"
              className="input h-9 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
            <select
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(0);
              }}
              aria-label="Filter by department"
              className="input h-9 text-xs"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="card overflow-hidden">
            {/* Mobile Card Directory (< md) */}
            <div className="md:hidden divide-y divide-[#E2E8F0] dark:divide-[#24344D]">
              {loading ? (
                <div className="px-4 py-8 text-center text-xs text-[#64748B]">Loading user directory...</div>
              ) : users.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-[#64748B]">No matching users found.</div>
              ) : (
                users.map((u) => {
                  const suspended = u.account_status === 'suspended' || u.active === false;
                  const roleBadge =
                    u.role === 'admin' ? 'badge-navy' : u.role === 'viewer' ? 'badge-green' : 'badge-blue';
                  return (
                    <div key={u.id} className="p-3.5 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-[#172033] dark:text-white truncate">{u.full_name || u.name}</div>
                          <div className="text-[11px] font-mono text-[#64748B]">@{u.username} {u.employee_id ? `· ${u.employee_id}` : ''}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className={`badge ${roleBadge} uppercase text-[10px]`}>{u.role}</span>
                          <span className={`badge text-[10px] ${suspended ? 'badge-red' : 'badge-green'}`}>
                            {suspended ? 'Suspended' : 'Active'}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-1.5 text-[11px] text-[#64748B] dark:text-slate-300">
                        {u.email && <div className="truncate">{u.email}</div>}
                        {u.phone && <div className="font-mono">{u.phone}</div>}
                        {(u.department || u.designation) && (
                          <div className="truncate">{[u.department, u.designation].filter(Boolean).join(' · ')}</div>
                        )}
                        {u.company_name && <div className="truncate">{u.company_name}</div>}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-[#1E2E47]">
                        <Button variant="secondary" size="sm" onClick={() => openDetailModal(u)} leftIcon={<Eye className="w-3.5 h-3.5" />}>
                          View
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => openEditModal(u)} leftIcon={<Edit3 className="w-3.5 h-3.5" />}>
                          Edit
                        </Button>
                        {!suspended && (
                          <Button variant="ghost" size="sm" onClick={() => openPasswordReset(u)} loading={resetBusy} leftIcon={<KeyRound className="w-3.5 h-3.5" />}>
                            Reset
                          </Button>
                        )}
                        {u.username !== 'admin' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmSuspendUser(u)}
                            className={suspended ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}
                            leftIcon={suspended ? <RotateCcw className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                          >
                            {suspended ? 'Reactivate' : 'Suspend'}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] dark:bg-[#17243A] border-b border-[#E2E8F0] dark:border-[#24344D] text-[10px] uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5">Employee ID</th>
                    <th className="px-3 py-2.5">Name</th>
                    <th className="px-3 py-2.5">Email</th>
                    <th className="px-3 py-2.5">Phone</th>
                    <th className="px-3 py-2.5">Company</th>
                    <th className="px-3 py-2.5">Department</th>
                    <th className="px-3 py-2.5">Designation</th>
                    <th className="px-3 py-2.5">Role</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Registered</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#24344D]">
                  {loading ? (
                    <tr>
                      <td colSpan={11} className="px-3 py-8 text-center text-[#64748B]">
                        Loading user directory...
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-3 py-8 text-center text-[#64748B]">
                        No matching users found.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => {
                      const suspended = u.account_status === 'suspended' || u.active === false;
                      const roleBadge =
                        u.role === 'admin' ? 'badge-navy' : u.role === 'viewer' ? 'badge-green' : 'badge-blue';
                      return (
                        <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-[#17243A]/60">
                          <td className="px-3 py-2.5 font-mono text-[11px] font-semibold text-[#172033] dark:text-white">
                            {u.employee_id || '—'}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-[#172033] dark:text-white">{u.full_name || u.name}</div>
                            <div className="text-[10px] font-mono text-[#64748B]">@{u.username}</div>
                          </td>
                          <td className="px-3 py-2.5 text-[#64748B] dark:text-slate-300">{u.email || '—'}</td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-[#64748B] dark:text-slate-300">{u.phone || '—'}</td>
                          <td className="px-3 py-2.5 text-[#172033] dark:text-slate-200">{u.company_name || '—'}</td>
                          <td className="px-3 py-2.5 text-[#64748B] dark:text-slate-300">{u.department || '—'}</td>
                          <td className="px-3 py-2.5 text-[#64748B] dark:text-slate-300">{u.designation || '—'}</td>
                          <td className="px-3 py-2.5">
                            <span className={`badge ${roleBadge} uppercase text-[10px]`}>{u.role}</span>
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={`badge text-[10px] ${suspended ? 'badge-red' : 'badge-green'}`}>
                              {suspended ? 'Suspended' : 'Active'}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-[#64748B]">
                            {u.created_at ? String(u.created_at).slice(0, 10) : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1">
                            <Button variant="ghost" size="sm" onClick={() => openDetailModal(u)} leftIcon={<Eye className="w-3.5 h-3.5" />}>
                              View
                            </Button>
                            <Button variant="secondary" size="sm" onClick={() => openEditModal(u)} leftIcon={<Edit3 className="w-3.5 h-3.5" />}>
                              Edit
                            </Button>
                            {!suspended && (
                              <Button variant="ghost" size="sm" onClick={() => openPasswordReset(u)} loading={resetBusy} leftIcon={<KeyRound className="w-3.5 h-3.5" />}>
                                Reset
                              </Button>
                            )}
                            {u.username !== 'admin' && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setConfirmSuspendUser(u)}
                                className={suspended ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}
                                leftIcon={suspended ? <RotateCcw className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                              >
                                {suspended ? 'Reactivate' : 'Suspend'}
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3 sm:py-2.5 border-t border-[#E2E8F0] dark:border-[#24344D] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#64748B]">
              <span>
                Showing {users.length} of {totalUsers} accounts (Page {page + 1} of {totalPages})
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  leftIcon={<ChevronLeft className="w-3.5 h-3.5" />}
                >
                  Prev
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  leftIcon={<ChevronRight className="w-3.5 h-3.5" />}
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ACTIVITY LOGS */}
      {activeTab === 'activity' && (
        <div className="card overflow-hidden">
          <div className="md:hidden divide-y divide-[#E2E8F0] dark:divide-[#24344D]">
            {activityLoading ? (
              <div className="px-4 py-8 text-center text-xs text-[#64748B]">Loading activity logs...</div>
            ) : activityLogs.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#64748B]">No user activity entries recorded yet.</div>
            ) : (
              activityLogs.map((row) => (
                <div key={row.id} className="p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-[#2563EB]">{row.action}</span>
                    <span className="font-mono text-[10px] text-[#64748B]">
                      {String(row.created_at).slice(0, 19).replace('T', ' ')}
                    </span>
                  </div>
                  <div className="font-semibold text-[#172033] dark:text-white">
                    {row.user_name || row.username || row.user_id || 'System'} · <span className="font-normal text-[#64748B]">{row.module}</span>
                  </div>
                  {row.detail && <p className="text-[11px] text-[#64748B] dark:text-slate-300">{row.detail}</p>}
                  {(row.record_id || row.ip_address) && (
                    <div className="font-mono text-[10px] text-[#64748B] flex flex-wrap gap-3">
                      {row.record_id && <span>Record: {row.record_id}</span>}
                      {row.ip_address && <span>IP: {row.ip_address}</span>}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] dark:bg-[#17243A] border-b border-[#E2E8F0] dark:border-[#24344D] text-[10px] uppercase tracking-wider text-[#64748B]">
                <tr>
                  <th className="px-3 py-2.5">Timestamp</th>
                  <th className="px-3 py-2.5">User</th>
                  <th className="px-3 py-2.5">Action</th>
                  <th className="px-3 py-2.5">Module</th>
                  <th className="px-3 py-2.5">Record</th>
                  <th className="px-3 py-2.5">Detail</th>
                  <th className="px-3 py-2.5">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#24344D]">
                {activityLoading ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-[#64748B]">Loading activity logs...</td>
                  </tr>
                ) : activityLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-[#64748B]">No user activity entries recorded yet.</td>
                  </tr>
                ) : (
                  activityLogs.map((row) => (
                    <tr key={row.id}>
                      <td className="px-3 py-2 font-mono text-[11px] text-[#64748B]">
                        {String(row.created_at).slice(0, 19).replace('T', ' ')}
                      </td>
                      <td className="px-3 py-2 font-semibold">{row.user_name || row.username || row.user_id || 'System'}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-[#2563EB]">{row.action}</td>
                      <td className="px-3 py-2">{row.module}</td>
                      <td className="px-3 py-2 font-mono text-[11px]">{row.record_id || '—'}</td>
                      <td className="px-3 py-2 text-[#64748B] dark:text-slate-300">{row.detail || '—'}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-[#64748B]">{row.ip_address || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: ROLE PERMISSIONS */}
      {activeTab === 'permissions' && (
        <div className="grid md:grid-cols-3 gap-4">
          {(['admin', 'operator', 'viewer'] as const).map((r) => (
            <div key={r} className="card p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#24344D] pb-2">
                <span className="font-bold text-sm uppercase text-[#172033] dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
                  {r}
                </span>
                <span className="text-[10px] font-mono text-[#64748B]">
                  {r === 'admin' ? 'Max 3 Slots' : 'Unlimited'}
                </span>
              </div>
              <div className="space-y-2">
                {(rolePerms[r] || []).map((p) => (
                  <div key={p.permission} className="p-2 rounded bg-[#F8FAFC] dark:bg-[#0B1220] border border-[#E2E8F0] dark:border-[#24344D]">
                    <div className="font-mono text-[11px] font-semibold text-[#2563EB] dark:text-blue-300">{p.permission}</div>
                    <div className="text-[11px] text-[#64748B] dark:text-slate-400">{p.description}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* User Detail Modal */}
      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={detailTarget ? `User Profile — ${detailTarget.user.full_name || detailTarget.user.name}` : 'User Profile'}
        size="lg"
      >
        {detailTarget && (
          <div className="space-y-4 text-xs">
            <div className="grid sm:grid-cols-3 gap-3 bg-[#F8FAFC] dark:bg-[#0B1220] border border-[#E2E8F0] dark:border-[#24344D] rounded p-3">
              <div><span className="text-[#64748B] block">Employee ID</span><strong className="font-mono">{detailTarget.user.employee_id || '—'}</strong></div>
              <div><span className="text-[#64748B] block">Email</span><strong>{detailTarget.user.email || '—'}</strong></div>
              <div><span className="text-[#64748B] block">Phone</span><strong>{detailTarget.user.phone || '—'}</strong></div>
              <div><span className="text-[#64748B] block">Company</span><strong>{detailTarget.user.company_name || '—'}</strong></div>
              <div><span className="text-[#64748B] block">Department</span><strong>{detailTarget.user.department || '—'}</strong></div>
              <div><span className="text-[#64748B] block">Designation</span><strong>{detailTarget.user.designation || '—'}</strong></div>
              <div><span className="text-[#64748B] block">Responsibility</span><strong>{detailTarget.user.company_responsibility || '—'}</strong></div>
              <div><span className="text-[#64748B] block">Work Location</span><strong>{detailTarget.user.work_location || '—'}</strong></div>
              <div><span className="text-[#64748B] block">Role / Status</span><strong className="uppercase">{detailTarget.user.role} • {detailTarget.user.account_status || 'active'}</strong></div>
            </div>

            <div>
              <div className="font-semibold mb-1.5">Recent Activity</div>
              {detailTarget.recent_activity.length === 0 ? (
                <p className="text-[#64748B]">No recent activity recorded.</p>
              ) : (
                <div className="max-h-48 overflow-y-auto divide-y divide-[#E2E8F0] dark:divide-[#24344D] border border-[#E2E8F0] dark:border-[#24344D] rounded">
                  {detailTarget.recent_activity.map((a) => (
                    <div key={a.id} className="px-3 py-1.5 flex items-center justify-between gap-2">
                      <span className="font-mono text-[#2563EB]">{a.action} ({a.module})</span>
                      <span className="text-[#64748B] font-mono">{String(a.created_at).slice(0, 16).replace('T', ' ')}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Password Reset Token Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => {
          setResetTarget(null);
          setResetToken(null);
        }}
        title={resetTarget ? `Password reset — @${resetTarget.username}` : 'Password reset'}
        subtitle="Single-use token for the user to set a new password"
        size="md"
      >
        <div className="space-y-4 text-xs text-[#172033] dark:text-slate-200">
          {resetToken ? (
            <div className="flex flex-col min-[380px]:flex-row items-stretch min-[380px]:items-center gap-2">
              <code className="flex-1 break-all font-mono text-[11px] bg-slate-100 dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] rounded-md p-2.5">
                {resetToken}
              </code>
              <Button variant="secondary" size="sm" onClick={() => navigator.clipboard?.writeText(resetToken)} leftIcon={<Check className="w-3.5 h-3.5" />}>
                Copy
              </Button>
            </div>
          ) : (
            <div>Preparing token…</div>
          )}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            {resetTarget && (
              <Button variant="ghost" size="sm" onClick={() => clearLockout(resetTarget)}>Clear sign-in lockout</Button>
            )}
            <Button variant="primary" size="sm" onClick={() => { setResetTarget(null); setResetToken(null); }}>Done</Button>
          </div>
        </div>
      </Modal>

      {/* Create / Edit User Modal */}
      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title={editingUser ? `Edit User — @${editingUser.username}` : 'Create New User Account'}
        size="lg"
      >
        <form onSubmit={handleSaveUser} className="space-y-3.5">
          {!canAssignAdminInModal && (
            <div className="bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-400/30 text-amber-900 dark:text-amber-200 text-xs rounded p-2.5 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Maximum Admin account limit reached. Only 3 Admin accounts are permitted in this system.</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Full Name" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} />
            <Input label="Username" required disabled={Boolean(editingUser)} value={formData.username} onChange={(e) => setFormData({ ...formData, username: e.target.value })} />
            <Input label="Email Address" type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} />
            <Input label="Phone Number" value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} />
            <Input label="Employee ID" value={formData.employee_id} onChange={(e) => setFormData({ ...formData, employee_id: e.target.value })} />
            <Input label="Company Name" value={formData.company_name} onChange={(e) => setFormData({ ...formData, company_name: e.target.value })} />
            <Input label="Department" value={formData.department} onChange={(e) => setFormData({ ...formData, department: e.target.value })} />
            <Input label="Designation" value={formData.designation} onChange={(e) => setFormData({ ...formData, designation: e.target.value })} />
            <Input label="Responsibility" value={formData.company_responsibility} onChange={(e) => setFormData({ ...formData, company_responsibility: e.target.value })} />
            <Input label="Work Location" value={formData.work_location} onChange={(e) => setFormData({ ...formData, work_location: e.target.value })} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={editingUser ? 'Set New Password (Optional)' : 'Initial Password'}
              type="password"
              autoComplete="new-password"
              required={!editingUser}
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
            />
            <Select label="System Role" required value={formData.role} onChange={(e) => setFormData({ ...formData, role: e.target.value })}>
              <option value="operator">Operator (Inward, Outward &amp; QR Operations)</option>
              <option value="staff">Staff (Operational Alias)</option>
              <option value="viewer">Viewer (Read-Only Access)</option>
              <option value="admin" disabled={!canAssignAdminInModal}>
                Administrator ({stats.admins_used}/{stats.admin_limit}){!canAssignAdminInModal ? ' — Limit Reached' : ''}
              </option>
            </Select>
          </div>

          <div>
            <span className="label mb-1.5">Assigned Facilities</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto p-2 bg-[#F8FAFC] dark:bg-[#0B1220] border border-[#E2E8F0] dark:border-[#24344D] rounded-md">
              {locations.map((loc) => {
                const checked = formData.assigned_locations.includes(loc.id);
                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => toggleLocation(loc.id, formData.assigned_locations, (next) => setFormData({ ...formData, assigned_locations: next }))}
                    className={`flex items-center justify-between p-2.5 sm:p-2 min-h-[44px] sm:min-h-0 rounded text-xs font-semibold text-left ${
                      checked
                        ? 'bg-[#2563EB] text-white border border-[#2563EB]'
                        : 'bg-white dark:bg-[#111C2E] text-[#172033] dark:text-slate-200 border border-[#E2E8F0] dark:border-[#24344D]'
                    }`}
                  >
                    <span className="truncate">{loc.name} ({loc.id})</span>
                    {checked && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap-reverse sm:flex-row items-center justify-end gap-2 pt-3 border-t border-[#E2E8F0] dark:border-[#24344D]">
            <Button variant="secondary" size="md" type="button" onClick={() => setShowModal(false)} className="w-full sm:w-auto">Cancel</Button>
            <Button variant="primary" size="md" type="submit" loading={submitting} className="w-full sm:w-auto">{editingUser ? 'Save Changes' : 'Create User'}</Button>
          </div>
        </form>
      </Modal>

      {/* Suspend / Reactivate Confirm */}
      <ConfirmDialog
        open={Boolean(confirmSuspendUser)}
        onClose={() => setConfirmSuspendUser(null)}
        onConfirm={() => confirmSuspendUser && executeSuspendOrActivate(confirmSuspendUser)}
        title={confirmSuspendUser?.account_status === 'suspended' || confirmSuspendUser?.active === false ? 'Reactivate User Account' : 'Suspend User Account'}
        description={
          confirmSuspendUser
            ? confirmSuspendUser.account_status === 'suspended' || confirmSuspendUser.active === false
              ? `Restore active workspace sign-in access for @${confirmSuspendUser.username}?`
              : `Suspend @${confirmSuspendUser.username} immediately and end active sessions? Note: suspended Admin accounts retain their Admin slot until demoted.`
            : ''
        }
        confirmLabel={confirmSuspendUser?.account_status === 'suspended' || confirmSuspendUser?.active === false ? 'Reactivate' : 'Suspend'}
        variant={confirmSuspendUser?.account_status === 'suspended' || confirmSuspendUser?.active === false ? 'primary' : 'danger'}
        loading={toggling}
      />
    </div>
  );
};
