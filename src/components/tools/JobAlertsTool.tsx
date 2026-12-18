import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Edit2, Mail, PauseCircle, PlayCircle, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { EmptyState } from '../ui/EmptyState';
import { FormField } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { useToast } from '../ui/Toast';
import { getSupabaseBrowserClient, isSupabaseClientConfigured } from '../../../lib/supabase/client';
import type { AlertFrequency } from '../../../lib/supabase/types';

interface JobAlertRow {
  id: string;
  user_id: string;
  name: string;
  keywords: string;
  location: string;
  radius_miles: number;
  job_type: 'all' | 'perm' | 'contract' | 'temp' | 'fixed-term';
  remote_type: 'all' | 'onsite' | 'hybrid' | 'remote';
  min_salary: number | null;
  min_day_rate: number | null;
  frequency: AlertFrequency;
  is_active: boolean;
  last_sent_at: string | null;
  created_at: string;
}

interface AlertLogRow {
  id: string;
  alert_id: string;
  status: string;
  sent_at: string;
  jobs: { title: string; company: string; slug: string } | null;
}

export function JobAlertsTool() {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [alerts, setAlerts] = useState<JobAlertRow[]>([]);
  const [logs, setLogs] = useState<AlertLogRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [keywords, setKeywords] = useState('');
  const [location, setLocation] = useState('');
  const [radiusMiles, setRadiusMiles] = useState('25');
  const [jobType, setJobType] = useState<JobAlertRow['job_type']>('all');
  const [remoteType, setRemoteType] = useState<JobAlertRow['remote_type']>('all');
  const [minSalary, setMinSalary] = useState('');
  const [minDayRate, setMinDayRate] = useState('');
  const [frequency, setFrequency] = useState<AlertFrequency>('daily');
  const [isActive, setIsActive] = useState(true);

  const loadData = useCallback(async () => {
    if (!user || !isSupabaseClientConfigured()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const supabase = getSupabaseBrowserClient();
    const [alertsRes, logsRes] = await Promise.all([
      supabase
        .from('job_alerts')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('alert_logs')
        .select('id, alert_id, status, sent_at, jobs(title, company, slug)')
        .eq('user_id', user.id)
        .order('sent_at', { ascending: false })
        .limit(15),
    ]);

    setAlerts((alertsRes.data as JobAlertRow[]) || []);
    setLogs((logsRes.data as unknown as AlertLogRow[]) || []);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openNewModal() {
    setEditingId(null);
    setName('');
    setKeywords('Project Manager');
    setLocation(profile?.location || '');
    setRadiusMiles('25');
    setJobType('all');
    setRemoteType('all');
    setMinSalary(profile?.target_salary_min ? String(profile.target_salary_min) : '');
    setMinDayRate(profile?.target_day_rate_min ? String(profile.target_day_rate_min) : '');
    setFrequency('daily');
    setIsActive(true);
    setModalOpen(true);
  }

  function openEditModal(alert: JobAlertRow) {
    setEditingId(alert.id);
    setName(alert.name);
    setKeywords(alert.keywords);
    setLocation(alert.location || '');
    setRadiusMiles(String(alert.radius_miles || 25));
    setJobType(alert.job_type);
    setRemoteType(alert.remote_type);
    setMinSalary(alert.min_salary ? String(alert.min_salary) : '');
    setMinDayRate(alert.min_day_rate ? String(alert.min_day_rate) : '');
    setFrequency(alert.frequency);
    setIsActive(alert.is_active);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (!name.trim()) {
      showToast('Enter a name for this job alert.', 'error');
      return;
    }

    const payload = {
      user_id: user.id,
      name: name.trim(),
      keywords: keywords.trim(),
      location: location.trim(),
      radius_miles: Math.max(5, Number(radiusMiles) || 25),
      job_type: jobType,
      remote_type: remoteType,
      min_salary: minSalary.trim() ? Math.max(0, Number(minSalary)) : null,
      min_day_rate: minDayRate.trim() ? Math.max(0, Number(minDayRate)) : null,
      frequency,
      is_active: isActive,
    };

    setSaving(true);
    const supabase = getSupabaseBrowserClient();
    const res = editingId
      ? await supabase.from('job_alerts').update(payload).eq('id', editingId).eq('user_id', user.id)
      : await supabase.from('job_alerts').insert(payload);
    setSaving(false);

    if (res.error) {
      showToast(res.error.message, 'error');
      return;
    }

    setModalOpen(false);
    showToast(editingId ? 'Job alert updated.' : 'Job alert created.', 'success');
    void loadData();
  }

  async function toggleActive(alert: JobAlertRow) {
    if (!user) return;
    const supabase = getSupabaseBrowserClient();
    const next = !alert.is_active;
    const { error } = await supabase
      .from('job_alerts')
      .update({ is_active: next })
      .eq('id', alert.id)
      .eq('user_id', user.id);
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    setAlerts((prev) => prev.map((a) => (a.id === alert.id ? { ...a, is_active: next } : a)));
    showToast(next ? 'Alert resumed.' : 'Alert paused.', 'success');
  }

  async function deleteAlert(id: string) {
    if (!user) return;
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.from('job_alerts').delete().eq('id', id).eq('user_id', user.id);
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    setAlerts((prev) => prev.filter((a) => a.id !== id));
    showToast('Job alert deleted.', 'success');
  }

  if (loading) {
    return <div className="h-56 animate-pulse rounded-lg border border-blue-200 bg-white" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-white p-5">
        <div>
          <h2 className="text-sm font-bold text-blue-950">UK Job Alert Subscriptions ({alerts.length})</h2>
          <p className="text-xs text-slate-600">
            Receive instant, daily, or weekly UK PM digests to {profile?.email || user?.email}.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
        >
          <Plus className="h-4 w-4" />
          Create Job Alert
        </button>
      </div>

      {alerts.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No job alerts configured"
          description="Set your target UK PM keywords, city, minimum GBP salary or day rate, and email digest cadence."
          action={
            <button
              type="button"
              onClick={openNewModal}
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              Create your first alert
            </button>
          }
        />
      ) : (
        <div className="divide-y divide-blue-100 rounded-lg border border-blue-200 bg-white">
          {alerts.map((alert) => (
            <div
              key={alert.id}
              className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-blue-950">{alert.name}</h3>
                  <StatusBadge
                    label={alert.is_active ? 'Active' : 'Paused'}
                    tone={alert.is_active ? 'success' : 'neutral'}
                  />
                  <StatusBadge label={alert.frequency} tone="info" />
                </div>
                <p className="text-xs text-slate-700">
                  Keywords: <strong>{alert.keywords || 'Any PM role'}</strong>
                  {alert.location ? ` · ${alert.location} (+${alert.radius_miles}mi)` : ' · All UK'}
                  {alert.job_type !== 'all' ? ` · ${alert.job_type}` : ''}
                  {alert.remote_type !== 'all' ? ` · ${alert.remote_type}` : ''}
                </p>
                <p className="text-[11px] text-slate-500">
                  {alert.min_salary ? `Min salary £${alert.min_salary.toLocaleString('en-GB')} · ` : ''}
                  {alert.min_day_rate ? `Min day rate £${alert.min_day_rate.toLocaleString('en-GB')}/d · ` : ''}
                  {alert.last_sent_at
                    ? `Last sent ${new Date(alert.last_sent_at).toLocaleString('en-GB', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}`
                    : 'Waiting for first matching roles'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleActive(alert)}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-50"
                >
                  {alert.is_active ? (
                    <>
                      <PauseCircle className="h-3.5 w-3.5" />
                      Pause
                    </>
                  ) : (
                    <>
                      <PlayCircle className="h-3.5 w-3.5 text-teal-700" />
                      Resume
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(alert)}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-50"
                >
                  <Edit2 className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void deleteAlert(alert.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Delivery History */}
      {logs.length > 0 && (
        <div className="rounded-lg border border-blue-200 bg-white p-5 space-y-3">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-blue-950">
            <Mail className="h-4 w-4 text-blue-900" />
            Recent Job Alert Matches Sent ({logs.length})
          </h3>
          <div className="divide-y divide-blue-100 text-xs">
            {logs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  {log.jobs?.slug ? (
                    <Link
                      to={`/jobs/${log.jobs.slug}`}
                      className="font-semibold text-blue-950 hover:underline"
                    >
                      {log.jobs.title}
                    </Link>
                  ) : (
                    <span className="font-semibold text-blue-950">Matched UK Role</span>
                  )}
                  {log.jobs?.company && <span className="ml-2 text-slate-500">{log.jobs.company}</span>}
                </div>
                <span className="text-[11px] text-slate-500">
                  {new Date(log.sent_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Job Alert' : 'Create UK PM Job Alert'}
        subtitle="Only matching UK Project Management listings will be emailed."
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <FormField label="Alert Name" required>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. London Outside IR35 Programme Manager"
              className="w-full rounded-md border border-blue-200 px-3 py-2"
            />
          </FormField>

          <FormField label="Keywords (Title, Methodologies, Sector)">
            <input
              type="text"
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="e.g. Programme Manager PRINCE2 FinTech"
              className="w-full rounded-md border border-blue-200 px-3 py-2"
            />
          </FormField>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="UK Location / City">
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Manchester, London, Edinburgh"
                className="w-full rounded-md border border-blue-200 px-3 py-2"
              />
            </FormField>
            <FormField label="Radius (Miles)">
              <select
                value={radiusMiles}
                onChange={(e) => setRadiusMiles(e.target.value)}
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2"
              >
                <option value="10">10 miles</option>
                <option value="25">25 miles</option>
                <option value="50">50 miles</option>
                <option value="100">100 miles</option>
              </select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField label="Engagement">
              <select
                value={jobType}
                onChange={(e) => setJobType(e.target.value as JobAlertRow['job_type'])}
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2"
              >
                <option value="all">All types</option>
                <option value="perm">Permanent</option>
                <option value="contract">Contract</option>
                <option value="fixed-term">Fixed-Term</option>
                <option value="temp">Interim / Temp</option>
              </select>
            </FormField>
            <FormField label="Working Pattern">
              <select
                value={remoteType}
                onChange={(e) => setRemoteType(e.target.value as JobAlertRow['remote_type'])}
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2"
              >
                <option value="all">Any</option>
                <option value="hybrid">Hybrid</option>
                <option value="remote">UK Remote</option>
                <option value="onsite">On-site</option>
              </select>
            </FormField>
            <FormField label="Email Frequency">
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as AlertFrequency)}
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2"
              >
                <option value="instant">Instant (High priority)</option>
                <option value="daily">Daily Digest</option>
                <option value="weekly">Weekly Roundup</option>
              </select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Min Permanent Salary (£)">
              <input
                type="number"
                min={0}
                step={2500}
                value={minSalary}
                onChange={(e) => setMinSalary(e.target.value)}
                placeholder="e.g. 65000"
                className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono"
              />
            </FormField>
            <FormField label="Min Contract Day Rate (£)">
              <input
                type="number"
                min={0}
                step={25}
                value={minDayRate}
                onChange={(e) => setMinDayRate(e.target.value)}
                placeholder="e.g. 500"
                className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono"
              />
            </FormField>
          </div>

          <label className="flex items-center gap-2 font-medium text-slate-800">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            Alert enabled immediately
          </label>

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
              {saving ? 'Saving...' : 'Save Job Alert'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
