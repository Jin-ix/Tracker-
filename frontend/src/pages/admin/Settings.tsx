import React, { useState, useEffect } from 'react';
import { apiRequest } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Save, Building, Shield, CheckCircle2 } from 'lucide-react';
import { Button, Input, PageHeader, Section, Skeleton } from '../../components/ui';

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
      } catch (e: any) {
        toast.error('Failed to load settings', e.message);
      } finally {
        setLoading(false);
      }
    }
    loadSettings();
  }, [toast]);

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      await apiRequest('/settings/company_details', {
        method: 'PUT',
        body: JSON.stringify({ value: settings.company_details }),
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
    return (
      <div className="space-y-4">
        <div className="page-header">
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-3.5 w-72" />
          </div>
        </div>
        <div className="card p-5 space-y-4">
          <Skeleton lines={5} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="System Configuration"
        subtitle="Legal company identity printed on delivery challans and active cryptographic verification policy"
        badge={
          savedMessage ? (
            <span className="badge badge-green">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              Saved
            </span>
          ) : (
            <span className="badge badge-navy font-mono">SYSTEM MASTER</span>
          )
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <Section
          title="Company Details for Delivery Challans & Reports"
          subtitle="Appears cleanly in PDF Challan headers and tabular export branding"
          className="lg:col-span-2"
          action={<Building className="w-4 h-4 text-[#1E3A5F]" aria-hidden="true" />}
        >
          <form onSubmit={handleSaveCompany} className="p-4 sm:p-5 space-y-4">
            <Input
              label="Company Legal Name"
              placeholder="e.g. Precision Mechanical Components Pvt. Ltd."
              value={settings?.company_details?.name || ''}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  company_details: { ...settings.company_details, name: e.target.value },
                })
              }
            />

            <Input
              label="Corporate Registered Address"
              placeholder="e.g. Plot 42, Industrial Estate Phase II"
              value={settings?.company_details?.address || ''}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  company_details: { ...settings.company_details, address: e.target.value },
                })
              }
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="GSTIN / Tax ID"
                placeholder="e.g. 27AABCP1234C1Z5"
                className="font-mono uppercase"
                value={settings?.company_details?.gst ?? settings?.company_details?.gstin ?? ''}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    company_details: { ...settings.company_details, gst: e.target.value },
                  })
                }
              />
              <Input
                label="Contact Phone / Email"
                placeholder="e.g. +91-20-55550100"
                value={settings?.company_details?.contact || ''}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    company_details: { ...settings.company_details, contact: e.target.value },
                  })
                }
              />
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-200">
              <Button variant="primary" size="md" type="submit" loading={saving} leftIcon={<Save className="w-3.5 h-3.5" />}>
                Save Company Details
              </Button>
            </div>
          </form>
        </Section>

        <Section
          title="Verification & Audit Policy"
          subtitle="Enforced server-side across all endpoints"
          action={<Shield className="w-4 h-4 text-[#1E3A5F]" aria-hidden="true" />}
        >
          <div className="p-4 text-xs space-y-3">
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-[#1E2E47]">
              <span className="text-[#64748B] dark:text-slate-400">QR Payload Signature</span>
              <span className="font-mono font-bold text-[#172033] dark:text-white">HMAC-SHA256</span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-[#1E2E47]">
              <span className="text-[#64748B] dark:text-slate-400">Tamper Verification</span>
              <span className="badge badge-green">Active</span>
            </div>
            <div className="flex items-center justify-between py-1.5">
              <span className="text-[#64748B] dark:text-slate-400">Movement &amp; Audit Logs</span>
              <span className="badge badge-navy">Append-Only</span>
            </div>
          </div>
        </Section>
      </div>
    </div>
  );
};
