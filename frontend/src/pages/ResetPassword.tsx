import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, AlertCircle, CheckCircle2 } from 'lucide-react';
import { authApi } from '../api/client';
import { Button, Input, PageHeader } from '../components/ui';

export const ResetPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const mismatch = confirmPassword.length > 0 && confirmPassword !== newPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (confirmPassword !== newPassword) {
      setError('The two password entries do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await authApi.resetPassword(token.trim(), newPassword);
      setToken('');
      setNewPassword('');
      setConfirmPassword('');
      setDone(true);
    } catch (err: any) {
      setError(err.message || 'The password could not be reset.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] dark:bg-[#0B1220] flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white dark:bg-[#111C2E] border border-[#E2E8F0] dark:border-[#24344D] rounded-lg shadow-card p-6 sm:p-7">
        <PageHeader
          title="Set a new password"
          subtitle="Paste the single-use reset token an administrator gave you and choose a new password."
        />
        {done ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2 text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-400/30 rounded-md p-3" role="status">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Your password has been reset. Sign in with the new password.</span>
            </div>
            <Button variant="primary" onClick={() => navigate('/login', { replace: true })}>
              Go to sign in
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && (
              <div role="alert" className="bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-400/30 text-red-800 dark:text-red-300 text-xs rounded-md p-3 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
            <Input
              label="Reset token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              autoComplete="off"
              helper="Tokens expire after 30 minutes and can be used once."
              required
            />
            <Input
              label="New password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              helper="At least 10 characters with three of: uppercase, lowercase, digit, symbol."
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
            <Button variant="primary" type="submit" loading={submitting} leftIcon={<KeyRound className="w-4 h-4" />}>
              Set new password
            </Button>
          </form>
        )}
      </div>
    </div>
  );
};
