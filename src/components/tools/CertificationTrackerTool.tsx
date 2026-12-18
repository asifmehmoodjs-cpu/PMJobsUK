import { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, BellRing, Edit2, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { EmptyState } from '../ui/EmptyState';
import { FormField } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { StatusBadge, type StatusTone } from '../ui/StatusBadge';
import { useToast } from '../ui/Toast';
import { getSupabaseBrowserClient, isSupabaseClientConfigured } from '../../../lib/supabase/client';
import type { Certification } from '../../../lib/supabase/types';

type CertStatus = 'active' | 'expiring_soon' | 'expired' | 'planned';

interface UserCertRow {
  id: string;
  user_id: string;
  certification_id: string | null;
  custom_name: string;
  credential_id: string;
  obtained_at: string | null;
  expires_at: string | null;
  reminder_days_before: number;
  reminder_sent_at: string | null;
  status: CertStatus;
  created_at: string;
  certifications?: { id: string; name: string; provider: string } | null;
}

const STATUS_TONE: Record<CertStatus, StatusTone> = {
  active: 'success',
  expiring_soon: 'warning',
  expired: 'danger',
  planned: 'info',
};

function computeEffectiveStatus(row: UserCertRow): CertStatus {
  if (row.status === 'planned') return 'planned';
  if (!row.expires_at) return row.status;
  const daysLeft = Math.ceil((new Date(row.expires_at).getTime() - Date.now()) / 86400000);
  if (daysLeft < 0) return 'expired';
  if (daysLeft <= (row.reminder_days_before || 60)) return 'expiring_soon';
  return 'active';
}

export function CertificationTrackerTool() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [catalog, setCatalog] = useState<Certification[]>([]);
  const [rows, setRows] = useState<UserCertRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [certId, setCertId] = useState('');
  const [customName, setCustomName] = useState('');
  const [credentialId, setCredentialId] = useState('');
  const [obtainedAt, setObtainedAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [reminderDays, setReminderDays] = useState('60');
  const [status, setStatus] = useState<CertStatus>('active');

  const loadAll = useCallback(async () => {
    if (!user || !isSupabaseClientConfigured()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const supabase = getSupabaseBrowserClient();
    const [catRes, userRes] = await Promise.all([
      supabase
        .from('certifications')
        .select('*')
        .eq('is_active', true)
        .order('name', { ascending: true }),
      supabase
        .from('user_certifications')
        .select('*, certifications(id, name, provider)')
        .eq('user_id', user.id)
        .order('expires_at', { ascending: true, nullsFirst: false }),
    ]);

    setCatalog((catRes.data as Certification[]) || []);
    setRows((userRes.data as unknown as UserCertRow[]) || []);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function openCreateModal() {
    setEditingId(null);
    setCertId(catalog[0]?.id || '');
    setCustomName('');
    setCredentialId('');
    setObtainedAt('');
    setExpiresAt('');
    setReminderDays('60');
    setStatus('active');
    setModalOpen(true);
  }

  function openEditModal(row: UserCertRow) {
    setEditingId(row.id);
    setCertId(row.certification_id || '');
    setCustomName(row.custom_name || '');
    setCredentialId(row.credential_id || '');
    setObtainedAt(row.obtained_at || '');
    setExpiresAt(row.expires_at || '');
    setReminderDays(String(row.reminder_days_before || 60));
    setStatus(row.status);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (!certId && !customName.trim()) {
      showToast('Select a UK PM certification or enter a custom credential name.', 'error');
      return;
    }

    const daysNum = Math.min(365, Math.max(7, Number(reminderDays) || 60));
    let resolvedStatus = status;
    if (status !== 'planned' && expiresAt) {
      const daysLeft = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86400000);
      if (daysLeft < 0) resolvedStatus = 'expired';
      else if (daysLeft <= daysNum) resolvedStatus = 'expiring_soon';
      else resolvedStatus = 'active';
    }

    const payload = {
      user_id: user.id,
      certification_id: certId || null,
      custom_name: certId ? '' : customName.trim(),
      credential_id: credentialId.trim(),
      obtained_at: obtainedAt || null,
      expires_at: expiresAt || null,
      reminder_days_before: daysNum,
      status: resolvedStatus,
    };

    setSaving(true);
    const supabase = getSupabaseBrowserClient();
    const res = editingId
      ? await supabase.from('user_certifications').update(payload).eq('id', editingId).eq('user_id', user.id)
      : await supabase.from('user_certifications').insert(payload);
    setSaving(false);

    if (res.error) {
      showToast(res.error.message, 'error');
      return;
    }

    setModalOpen(false);
    showToast(editingId ? 'Certification updated.' : 'Certification added to tracker.', 'success');
    void loadAll();
  }

  async function handleDelete(id: string) {
    if (!user) return;
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase
      .from('user_certifications')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    setRows((prev) => prev.filter((r) => r.id !== id));
    showToast('Certification removed.', 'success');
  }

  const expiringCount = useMemo(
    () =>
      rows.filter((r) => {
        const eff = computeEffectiveStatus(r);
        return eff === 'expiring_soon' || eff === 'expired';
      }).length,
    [rows]
  );

  if (loading) {
    return <div className="h-56 animate-pulse rounded-lg border border-blue-200 bg-white" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-white p-5">
        <div>
          <h2 className="text-sm font-bold text-blue-950">Tracked PM Credentials ({rows.length})</h2>
          <p className="text-xs text-slate-600">
            Automated renewal reminders email you ahead of expiry based on your reminder window.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
        >
          <Plus className="h-4 w-4" />
          Add Certification
        </button>
      </div>

      {expiringCount > 0 && (
        <div className="flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-5 py-3.5 text-xs text-amber-950">
          <BellRing className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            <strong>{expiringCount} credential{expiringCount > 1 ? 's' : ''}</strong>{' '}
            {expiringCount > 1 ? 'are' : 'is'} expiring soon or already expired. Review renewal dates below.
          </span>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={Award}
          title="No certifications tracked yet"
          description="Log your PRINCE2, APM PMQ, ChPP, MSP, AgilePM, or PMP credentials to receive expiry email reminders."
          action={
            <button
              type="button"
              onClick={openCreateModal}
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              Add your first certification
            </button>
          }
        />
      ) : (
        <div className="divide-y divide-blue-100 rounded-lg border border-blue-200 bg-white">
          {rows.map((row) => {
            const effStatus = computeEffectiveStatus(row);
            const title = row.certifications?.name || row.custom_name || 'Certification';
            const provider = row.certifications?.provider || 'Custom';
            const daysLeft = row.expires_at
              ? Math.ceil((new Date(row.expires_at).getTime() - Date.now()) / 86400000)
              : null;

            return (
              <div
                key={row.id}
                className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-blue-950">{title}</h3>
                    <StatusBadge
                      label={effStatus.replace('_', ' ')}
                      tone={STATUS_TONE[effStatus]}
                    />
                  </div>
                  <p className="text-xs text-slate-600">
                    {provider}
                    {row.credential_id ? ` · ID: ${row.credential_id}` : ''}
                    {row.obtained_at
                      ? ` · Obtained: ${new Date(row.obtained_at).toLocaleDateString('en-GB')}`
                      : ''}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {row.expires_at
                      ? `Expires: ${new Date(row.expires_at).toLocaleDateString('en-GB')} (${
                          daysLeft !== null && daysLeft < 0
                            ? `${Math.abs(daysLeft)} days overdue`
                            : `${daysLeft} days left`
                        }) · Reminder ${row.reminder_days_before}d prior`
                      : 'No expiry date set'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(row)}
                    className="inline-flex items-center gap-1 rounded-md border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-50"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(row.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Tracked Certification' : 'Add Certification'}
        subtitle="Set expiry and renewal email reminder preferences."
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <FormField label="UK PM Certification Catalogue">
            <select
              value={certId}
              onChange={(e) => setCertId(e.target.value)}
              className="w-full rounded-md border border-blue-200 bg-white px-3 py-2"
            >
              <option value="">Custom / Other Certification</option>
              {catalog.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.provider})
                </option>
              ))}
            </select>
          </FormField>

          {!certId && (
            <FormField label="Custom Certification Name" required>
              <input
                type="text"
                required={!certId}
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="e.g. SAFe 6.0 Agilist"
                className="w-full rounded-md border border-blue-200 px-3 py-2"
              />
            </FormField>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Credential / Certificate ID">
              <input
                type="text"
                value={credentialId}
                onChange={(e) => setCredentialId(e.target.value)}
                placeholder="e.g. GR657012345"
                className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono"
              />
            </FormField>
            <FormField label="Status">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as CertStatus)}
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2"
              >
                <option value="active">Active</option>
                <option value="expiring_soon">Expiring Soon</option>
                <option value="expired">Expired</option>
                <option value="planned">Planned (Studying)</option>
              </select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField label="Obtained Date">
              <input
                type="date"
                value={obtainedAt}
                onChange={(e) => setObtainedAt(e.target.value)}
                className="w-full rounded-md border border-blue-200 px-3 py-2"
              />
            </FormField>
            <FormField label="Expiry / Renewal Date">
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full rounded-md border border-blue-200 px-3 py-2"
              />
            </FormField>
            <FormField label="Remind Days Before">
              <input
                type="number"
                min={7}
                max={365}
                value={reminderDays}
                onChange={(e) => setReminderDays(e.target.value)}
                className="w-full rounded-md border border-blue-200 px-3 py-2"
              />
            </FormField>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-md border border-blue-200 px-4 py-2 font-semibold text-blue-900 hover:bg-blue-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-blue-900 px-4 py-2 font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Certification'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
