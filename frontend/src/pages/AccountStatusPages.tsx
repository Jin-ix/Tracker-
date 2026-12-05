import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { homeFor } from '../components/ProtectedRoute';
import { QrCode, ShieldOff, ShieldAlert, ArrowLeft, LogIn } from 'lucide-react';

interface StatusShellProps {
  icon: React.ReactNode;
  badge: string;
  badgeClass: string;
  title: string;
  message: string;
  action?: React.ReactNode;
}

const StatusShell: React.FC<StatusShellProps> = ({ icon, badge, badgeClass, title, message, action }) => (
  <div className="min-h-screen bg-[#F4F6F8] dark:bg-[#0B1220] text-[#172033] dark:text-slate-100 flex flex-col">
    <header className="bg-[#17243A] dark:bg-[#0D1626] border-b border-slate-800 dark:border-[#24344D]">
      <div className="max-w-5xl mx-auto px-5 h-14 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 bg-[#2563EB] rounded-md flex items-center justify-center">
            <QrCode className="w-4 h-4 text-white" aria-hidden="true" />
          </div>
          <span className="font-bold text-white text-sm">
            Tracker <span className="text-blue-400">ERP</span>
          </span>
        </Link>
        <Link to="/login" className="btn btn-sm btn-primary">
          <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
          Sign In
        </Link>
      </div>
    </header>

    <main className="flex-1 flex items-center justify-center p-5">
      <div className="card max-w-md w-full p-6 sm:p-8 text-center space-y-4">
        <div className="mx-auto w-12 h-12 rounded-full bg-slate-100 dark:bg-[#17243A] border border-[#E2E8F0] dark:border-[#24344D] flex items-center justify-center">
          {icon}
        </div>
        <span className={`badge ${badgeClass} mx-auto`}>{badge}</span>
        <h1 className="text-lg font-bold text-[#172033] dark:text-white">{title}</h1>
        <p className="text-xs text-[#64748B] dark:text-slate-400 leading-relaxed">{message}</p>
        <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
          {action}
          <Link to="/" className="btn btn-md btn-secondary">
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Portal Home
          </Link>
        </div>
      </div>
    </main>
  </div>
);

export const AccountSuspendedPage: React.FC = () => (
  <StatusShell
    icon={<ShieldOff className="w-6 h-6 text-[#DC2626]" />}
    badge="ACCOUNT SUSPENDED"
    badgeClass="badge-red"
    title="Account Access Suspended"
    message="This account has been suspended or deactivated by an administrator. Existing sessions have been revoked. Please contact an administrator for assistance."
    action={
      <Link to="/login" className="btn btn-md btn-primary">
        Back to Sign In
      </Link>
    }
  />
);

export const UnauthorizedPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  return (
    <StatusShell
      icon={<ShieldAlert className="w-6 h-6 text-amber-600 dark:text-amber-400" />}
      badge="ACCESS RESTRICTED"
      badgeClass="badge-amber"
      title="Unauthorized Module Access"
      message="Your current role does not have permission to view or operate this section of Tracker ERP. Access attempts are enforced and audited on the server."
      action={
        <button
          type="button"
          onClick={() => navigate(user ? homeFor(user.role) : '/login', { replace: true })}
          className="btn btn-md btn-primary"
        >
          Go to Authorized Workspace
        </button>
      }
    />
  );
};
