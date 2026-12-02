import React, { useState, useEffect } from 'react';
import { apiRequest } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import {
  Settings as SettingsIcon,
  Save,
  Building,
  Bell,
  QrCode,
  FileText,
  Shield,
  Server,
  CheckCircle2
} from 'lucide-react';
import { Button, Input } from '../../components/ui';

export const SettingsPage: React.FC = () => {
  const toast = useToast();
  const [settings, setSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [savedMessage, setSavedMessage] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function loadSettings() {
      try {
        const res = await apiRequest('/settings');
        setSettings(res);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }
    loadSettings();
  }, []);

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      await apiRequest('/settings/company_details', {
        method: 'PUT',
        body: JSON.stringify({ value: settings.company_details })
      });
      setSavedMessage(true);
      toast.success('System settings saved');
      setTimeout(() => setSavedMessage(false), 3000);
    } catch (e: any) {
      toast.error('Error saving settings', e.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-12 text-center text-slate-400 text-xs">Loading enterprise configuration...</div>;
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">System Configuration</h1>
            <span className="badge badge-blue font-bold text-[10px]">ENTERPRISE</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Challan printing parameters, legal company identification, HMAC signature secret keys and floor audit preferences
          </p>
        </div>

        {savedMessage && (
          <span className="badge badge-green text-xs font-semibold py-1.5 px-3 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-green-600" />
            Configuration Saved!
          </span>
        )}
      </div>

      {/* Grid of Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Company Details */}
        <div className="lg:col-span-2 space-y-6">
          <form onSubmit={handleSaveCompany} className="card p-6 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <Building className="w-4 h-4 text-blue-600" />
              <h2 className="font-bold text-slate-900 text-sm">
                Legal Company Information (Printed on Delivery Challans)
              </h2>
            </div>

            <div className="space-y-3">
              <Input
                label="Company Legal Name"
                value={settings?.company_details?.name || ''}
                onChange={(e) => setSettings({
                  ...settings,
                  company_details: { ...settings.company_details, name: e.target.value }
                })}
              />

              <Input
                label="Corporate Registered Address"
                value={settings?.company_details?.address || ''}
                onChange={(e) => setSettings({
                  ...settings,
                  company_details: { ...settings.company_details, address: e.target.value }
                })}
              />

              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="GSTIN / Tax ID"
                  value={settings?.company_details?.gstin || ''}
                  onChange={(e) => setSettings({
                    ...settings,
                    company_details: { ...settings.company_details, gstin: e.target.value }
                  })}
                />
                <Input
                  label="Contact Phone / Email"
                  value={settings?.company_details?.contact || ''}
                  onChange={(e) => setSettings({
                    ...settings,
                    company_details: { ...settings.company_details, contact: e.target.value }
                  })}
                />
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <Button
                variant="primary"
                size="md"
                type="submit"
                loading={saving}
                leftIcon={<Save className="w-4 h-4" />}
              >
                Save Company Details
              </Button>
            </div>
          </form>
        </div>

        {/* Right Column: Read-Only System Properties */}
        <div className="space-y-4">
          <div className="card p-5 space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Shield className="w-4 h-4 text-purple-600" />
              <h3 className="font-bold text-slate-900 text-xs uppercase tracking-wider">
                Cryptographic Security
              </h3>
            </div>
            <div className="text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">QR Signature:</span>
                <span className="font-mono font-bold text-slate-800">HMAC-SHA256</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Tamper Detection:</span>
                <span className="badge badge-green text-[10px]">Active</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Audit Trail:</span>
                <span className="badge badge-blue text-[10px]">Append-Only</span>
              </div>
            </div>
          </div>

          <div className="card p-5 space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Server className="w-4 h-4 text-emerald-600" />
              <h3 className="font-bold text-slate-900 text-xs uppercase tracking-wider">
                Platform Architecture
              </h3>
            </div>
            <div className="text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Backend API:</span>
                <span className="font-mono text-slate-800">FastAPI 0.128</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Database Engine:</span>
                <span className="font-mono text-slate-800">PostgreSQL 16</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Offline Engine:</span>
                <span className="font-mono text-slate-800">Dexie IndexedDB</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Telemetry:</span>
                <span className="font-mono text-slate-800">WebSocket /ws</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
