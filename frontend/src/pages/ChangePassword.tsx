import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { authApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { homeFor } from '../components/ProtectedRoute';
import { Button, Input, PageHeader } from '../components/ui';

/** Checks mirroring the server policy, used only for instant feedback before submitting. */
function policyProblems(password: string, username: string): string[] {
  const problems: string[] = [];
  if (password.length < 10) problems.push('at least 10 characters');
  if (password.length > 64) problems.push('at most 64 characters');
  if (/\s/.test(password)) problems.push('no spaces');
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9\s]/].filter((re) => re.test(password)).length;
  if (classes < 3) problems.push('three of: uppercase, lowercase, digit, symbol');
  if (username && username.length >= 3 && password.toLowerCase().includes(username.toLowerCase())) {
    problems.push('must not contain the username');
  }
  return problems;
}

export const ChangePasswordPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const required = Boolean(user?.must_change_password);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const problems = newPassword ? policyProblems(newPassword, user?.username || '') : [];
  const mismatch = confirmPassword.length > 0 && confirmPassword !== newPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (problems.length) {
      setError(`The new password needs ${problems.join(', ')}.`);
      return;
    }
    if (confirmPassword !== newPassword) {
      setError('The two password entries do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await authApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setDone(true);
      const profile = await refreshUser();
      if (!profile?.must_change_password) {
        // Stay a moment on the confirmation, then continue to the role's home page.
        setTimeout(() => navigate(homeFor(profile?.role || 'viewer'), { replace: true }), 900);
      }
    } catch (err: any) {
      setError(err.message || 'The password could not be changed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] dark:bg-[#0B1220] flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#24344D] rounded-lg shadow-card p-6 sm:p-7">
        <PageHeader
          title="Change your password"
          subtitle={
            required
              ? 'Your account must use a new password before you can continue. All other sessions have been or will be signed out.'
              : 'Choose a strong new password. Other signed-in sessions for this account will be ended.'
          }
        />

        {required && (
          <div className="mb-4 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-400/30 rounded-md p-3">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>This is required because your current password is a default or does not meet the current security policy.</span>
          </div>
        )}

        {done ? (
          <div className="mb-4 flex items-start gap-2 text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-400/30 rounded-md p-3" role="status">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>Your password has been changed.</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && (
              <div role="alert" className="mb-1 bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-400/30 text-red-800 dark:text-red-300 text-xs rounded-md p-3 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
            <Input
              label="Current password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <Input
              label="New password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              helper="At least 10 characters with three of: uppercase, lowercase, digit, symbol. It must not contain your username."
              error={problems.length ? `Needs ${problems.join(', ')}.` : undefined}
              required
            />
            <Input
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              error={mismatch ? 'Passwords do not match.' : undefined}
              required
            />
            <Button variant="primary" type="submit" loading={submitting} leftIcon={<Lock className="w-4 h-4" />}>
              {required ? 'Set new password and continue' : 'Change password'}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
};
