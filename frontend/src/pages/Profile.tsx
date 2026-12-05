import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { authApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { User } from '../types';
import { PageHeader, Section, StatusBadge, Button, Input } from '../components/ui';
import { User as UserIcon, Building2, ShieldCheck, KeyRound, Save } from 'lucide-react';

export const ProfilePage: React.FC = () => {
  const { refreshUser } = useAuth();
  const toast = useToast();
  const [profile, setProfile] = useState<User | null>(null);
  const [permissions, setPermissions] = useState<Array<{ permission: string; description: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    department: '',
    designation: '',
    company_responsibility: '',
    work_location: '',
  });

  useEffect(() => {
    let active = true;
    authApi
      .getProfile()
      .then((res) => {
        if (!active) return;
        setProfile(res.user);
        setPermissions(res.permissions || []);
        setForm({
          full_name: res.user.full_name || res.user.name || '',
          phone: res.user.phone || '',
          department: res.user.department || '',
          designation: res.user.designation || '',
          company_responsibility: res.user.company_responsibility || '',
          work_location: res.user.work_location || '',
        });
      })
      .catch((err: any) => toast.error('Failed to load profile', err.message))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [toast]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, string> = {};
      if (form.full_name.trim()) payload.full_name = form.full_name.trim();
      if (form.phone.trim()) payload.phone = form.phone.trim();
      if (form.department.trim()) payload.department = form.department.trim();
      if (form.designation.trim()) payload.designation = form.designation.trim();
      if (form.company_responsibility.trim()) payload.company_responsibility = form.company_responsibility.trim();
      if (form.work_location.trim()) payload.work_location = form.work_location.trim();

      const updated = await authApi.updateProfile(payload);
      setProfile(updated);
      await refreshUser();
      toast.success('Profile updated');
    } catch (err: any) {
      toast.error('Could not update profile', err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-6 text-xs text-[#64748B] dark:text-slate-400">Loading profile...</div>;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="My Account Profile"
        subtitle="Personal employment profile, assigned facilities, and active role permissions"
        badge={<StatusBadge status={profile?.account_status === 'active' ? 'Available' : 'Quarantined'} dot />}
        action={
          <Link to="/change-password" className="btn btn-sm btn-secondary">
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            Change Password
          </Link>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <Section
          title="Personal & Employment Details"
          subtitle="Role and assigned facilities are managed by Administrators"
          className="lg:col-span-2"
          action={<UserIcon className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />}
        >
          <form onSubmit={handleSave} className="p-5 space-y-4">
            <div className="grid sm:grid-cols-2 gap-3 bg-[#F8FAFC] dark:bg-[#0B1220] border border-[#E2E8F0] dark:border-[#24344D] rounded-md p-3 text-xs">
              <div>
                <span className="text-[10px] uppercase font-bold text-[#64748B] dark:text-slate-400 block">Username / Email</span>
                <span className="font-mono font-semibold text-[#172033] dark:text-white">
                  {profile?.email || `@${profile?.username}`}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-[#64748B] dark:text-slate-400 block">Employee ID &amp; Role</span>
                <span className="font-mono font-semibold text-[#172033] dark:text-white">
                  {profile?.employee_id || 'N/A'} • {(profile?.role || '').toUpperCase()}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-[#64748B] dark:text-slate-400 block">Company</span>
                <span className="font-semibold text-[#172033] dark:text-white">{profile?.company_name || 'Internal'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-[#64748B] dark:text-slate-400 block">Assigned Facilities</span>
                <span className="font-mono text-[#172033] dark:text-white">
                  {profile?.assigned_locations?.length ? profile.assigned_locations.join(', ') : 'Global Scope'}
                </span>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <Input
                label="Full Name"
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              />
              <Input
                label="Phone Number"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
              <Input
                label="Department"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
              />
              <Input
                label="Designation"
                value={form.designation}
                onChange={(e) => setForm({ ...form, designation: e.target.value })}
              />
              <Input
                label="Responsibility"
                value={form.company_responsibility}
                onChange={(e) => setForm({ ...form, company_responsibility: e.target.value })}
              />
              <Input
                label="Work Location"
                value={form.work_location}
                onChange={(e) => setForm({ ...form, work_location: e.target.value })}
              />
            </div>

            <div className="flex justify-end pt-3 border-t border-[#E2E8F0] dark:border-[#24344D]">
              <Button variant="primary" size="md" type="submit" loading={saving} leftIcon={<Save className="w-3.5 h-3.5" />}>
                Save Profile
              </Button>
            </div>
          </form>
        </Section>

        <Section
          title="Assigned Role Permissions"
          subtitle={`Active privileges for ${(profile?.role || '').toUpperCase()}`}
          action={<ShieldCheck className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />}
        >
          <div className="p-4 space-y-2">
            {permissions.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400">No explicit permissions mapped.</p>
            ) : (
              permissions.map((perm) => (
                <div
                  key={perm.permission}
                  className="p-2.5 rounded border border-[#E2E8F0] dark:border-[#24344D] bg-[#F8FAFC] dark:bg-[#0B1220]"
                >
                  <div className="font-mono text-[11px] font-bold text-[#2563EB] dark:text-blue-300">{perm.permission}</div>
                  <div className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">{perm.description}</div>
                </div>
              ))
            )}
          </div>
        </Section>
      </div>
    </div>
  );
};
