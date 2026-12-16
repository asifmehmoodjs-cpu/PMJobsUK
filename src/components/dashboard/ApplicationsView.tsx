import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Kanban, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { PageMeta } from '../PageMeta';
import { FormField } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { EmptyState } from '../ui/EmptyState';
import { useToast } from '../ui/Toast';
import { callEdgeFunction, getSupabaseBrowserClient } from '../../../lib/supabase/client';
import type { ApplicationStatus, JobApplicationRecord } from '../../../lib/supabase/types';

interface TrackerAppRow {
  id: string;
  title: string;
  company: string;
  location: string;
  apply_url: string;
  status: ApplicationStatus;
  salary_or_rate: string;
  notes: string;
  follow_up_date: string | null;
  created_at: string;
}

const KANBAN_COLUMNS: Array<{ key: ApplicationStatus; label: string }> = [
  { key: 'saved', label: 'Saved' },
  { key: 'applied', label: 'Applied' },
  { key: 'interview', label: 'Interview' },
  { key: 'offer', label: 'Offer' },
  { key: 'rejected', label: 'Rejected' },
];

export function ApplicationsView() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'direct' | 'kanban'>('direct');
  const [directApps, setDirectApps] = useState<JobApplicationRecord[]>([]);
  const [trackerApps, setTrackerApps] = useState<TrackerAppRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [withdrawTarget, setWithdrawTarget] = useState<JobApplicationRecord | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);

  // Add tracker modal
  const [addOpen, setAddOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCompany, setNewCompany] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newSalary, setNewSalary] = useState('');
  const [newStatus, setNewStatus] = useState<ApplicationStatus>('applied');
  const [newNotes, setNewNotes] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  const loadApplications = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const supabase = getSupabaseBrowserClient();

    const [directRes, trackerRes] = await Promise.all([
      callEdgeFunction<{ jobApplications: JobApplicationRecord[] }>('candidate-api', {
        method: 'POST',
        body: { action: 'get_dashboard_data' },
      }),
      supabase
        .from('applications')
        .select('id, title, company, location, apply_url, status, salary_or_rate, notes, follow_up_date, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
    ]);

    if (directRes.data) {
      setDirectApps(directRes.data.jobApplications || []);
    }
    setTrackerApps((trackerRes.data as TrackerAppRow[]) || []);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  async function handleConfirmWithdraw() {
    if (!withdrawTarget) return;
    setWithdrawing(true);
    const res = await callEdgeFunction('candidate-api', {
      method: 'POST',
      body: { action: 'withdraw_application', applicationId: withdrawTarget.id },
    });
    setWithdrawing(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Application withdrawn and employer CV access revoked.', 'info');
    setWithdrawTarget(null);
    await loadApplications();
  }

  async function handleMoveStage(appId: string, nextStatus: ApplicationStatus) {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase
      .from('applications')
      .update({
        status: nextStatus,
        applied_at: nextStatus === 'applied' ? new Date().toISOString() : undefined,
      })
      .eq('id', appId);
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    setTrackerApps((prev) => prev.map((a) => (a.id === appId ? { ...a, status: nextStatus } : a)));
  }

  async function handleDeleteTracker(appId: string) {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.from('applications').delete().eq('id', appId);
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    setTrackerApps((prev) => prev.filter((a) => a.id !== appId));
    showToast('Tracker entry deleted.', 'info');
  }

  async function handleAddTracker(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !newTitle.trim() || !newCompany.trim()) return;
    setSavingNew(true);
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.from('applications').insert({
      user_id: user.id,
      title: newTitle.trim(),
      company: newCompany.trim(),
      location: newLocation.trim(),
      salary_or_rate: newSalary.trim(),
      status: newStatus,
      notes: newNotes.trim(),
      applied_at: newStatus === 'applied' ? new Date().toISOString() : null,
    });
    setSavingNew(false);
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    setAddOpen(false);
    setNewTitle('');
    setNewCompany('');
    setNewLocation('');
    setNewSalary('');
    setNewNotes('');
    showToast('Added role to personal application tracker.', 'success');
    await loadApplications();
  }

  return (
    <div className="space-y-5">
      <PageMeta title="My Applications — PMJobsUK" noindex />

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-blue-900 px-6 py-4 text-white">
        <div>
          <h1 className="text-xl font-bold text-white">My Applications</h1>
          <p className="mt-1 text-xs text-blue-100">
            Track live on-platform employer submissions alongside your private Kanban pipeline.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-white px-3.5 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Add external role
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-blue-200">
        <button
          type="button"
          onClick={() => setActiveTab('direct')}
          className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
            activeTab === 'direct'
              ? 'border-blue-900 text-blue-950'
              : 'border-transparent text-slate-600 hover:text-blue-900'
          }`}
        >
          On-Platform Applications ({directApps.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('kanban')}
          className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
            activeTab === 'kanban'
              ? 'border-blue-900 text-blue-950'
              : 'border-transparent text-slate-600 hover:text-blue-900'
          }`}
        >
          Personal Kanban Tracker ({trackerApps.length})
        </button>
      </div>

      {loading ? (
        <div className="h-40 rounded-lg border border-blue-200 bg-white animate-pulse" />
      ) : activeTab === 'direct' ? (
        directApps.length === 0 ? (
          <EmptyState
            icon={Kanban}
            title="No on-platform applications yet"
            description="When you apply to a direct UK employer listing using 'Apply on PMJobsUK', live hiring updates appear here."
            action={
              <Link
                to="/dashboard/jobs"
                className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
              >
                Browse UK PM jobs
              </Link>
            }
          />
        ) : (
          <div className="divide-y divide-blue-100 rounded-lg border border-blue-200 bg-white">
            {directApps.map((app) => {
              const canWithdraw =
                app.status !== 'withdrawn' && app.status !== 'hired' && app.status !== 'rejected';
              return (
                <div
                  key={app.id}
                  className="flex flex-wrap items-center justify-between gap-4 p-5 hover:bg-blue-50/30"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={app.jobs?.slug ? `/jobs/${app.jobs.slug}` : '/jobs'}
                        className="text-sm font-semibold text-blue-950 hover:underline"
                      >
                        {app.jobs?.title || 'PM Listing'}
                      </Link>
                      <StatusBadge
                        label={app.status}
                        tone={
                          app.status === 'offer' || app.status === 'hired'
                            ? 'success'
                            : app.status === 'rejected' || app.status === 'withdrawn'
                            ? 'danger'
                            : app.status === 'shortlisted' || app.status === 'interview'
                            ? 'info'
                            : 'neutral'
                        }
                      />
                    </div>
                    <p className="text-xs text-slate-600">
                      {app.jobs?.employers?.name || app.jobs?.company} · {app.jobs?.location} · CV:{' '}
                      {app.cvs?.original_name || app.cvs?.file_name || 'CV removed'}
                    </p>
                    <p className="text-xs text-slate-500">
                      Submitted {new Date(app.created_at).toLocaleDateString('en-GB')} · Updated{' '}
                      {new Date(app.status_changed_at).toLocaleDateString('en-GB')}
                    </p>
                  </div>

                  {canWithdraw && (
                    <button
                      type="button"
                      onClick={() => setWithdrawTarget(app)}
                      className="rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      Withdraw
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : trackerApps.length === 0 ? (
        <EmptyState
          icon={Kanban}
          title="Personal Kanban board is empty"
          description="Add any external PM application or save a job from the board to track interviews, notes, and offers."
          action={
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              Add application
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-5">
          {KANBAN_COLUMNS.map((col) => {
            const colItems = trackerApps.filter((a) => a.status === col.key);
            return (
              <div key={col.key} className="flex flex-col rounded-lg border border-blue-200 bg-blue-50/30">
                <div className="flex items-center justify-between border-b border-blue-200 bg-blue-900 px-3 py-2 text-white rounded-t-lg">
                  <span className="text-xs font-semibold">{col.label}</span>
                  <span className="font-mono text-xs text-blue-200">{colItems.length}</span>
                </div>
                <div className="space-y-2.5 p-2.5 min-h-32">
                  {colItems.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-md border border-blue-200 bg-white p-3 space-y-2 shadow-2xs"
                    >
                      <div>
                        <p className="text-xs font-bold text-blue-950">{item.title}</p>
                        <p className="text-xs text-slate-600">{item.company}</p>
                        {item.salary_or_rate && (
                          <p className="mt-0.5 font-mono text-xs text-teal-800">{item.salary_or_rate}</p>
                        )}
                      </div>
                      {item.notes && (
                        <p className="text-xs text-slate-500 line-clamp-2">{item.notes}</p>
                      )}
                      <div className="flex items-center justify-between gap-2 border-t border-blue-100 pt-2">
                        <select
                          aria-label={`Move ${item.title} stage`}
                          value={item.status}
                          onChange={(e) =>
                            handleMoveStage(item.id, e.target.value as ApplicationStatus)
                          }
                          className="rounded border border-blue-200 bg-white px-2 py-1 text-xs text-slate-700"
                        >
                          {KANBAN_COLUMNS.map((c) => (
                            <option key={c.key} value={c.key}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleDeleteTracker(item.id)}
                          aria-label="Delete application"
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Withdraw Confirmation Modal */}
      <Modal
        open={Boolean(withdrawTarget)}
        onClose={() => setWithdrawTarget(null)}
        title="Withdraw Application"
        subtitle={withdrawTarget?.jobs?.title || 'PM Vacancy'}
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-slate-600">
            Withdrawing stops the employer from reviewing your application and immediately ends their access to your CV download link.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setWithdrawTarget(null)}
              className="rounded-md border border-blue-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-blue-50"
            >
              Keep active
            </button>
            <button
              type="button"
              disabled={withdrawing}
              onClick={handleConfirmWithdraw}
              className="rounded-md bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
            >
              {withdrawing ? 'Withdrawing...' : 'Confirm withdraw'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Add External Application Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add External Application"
        subtitle="Track roles applied to on Reed, Adzuna, or company sites"
      >
        <form onSubmit={handleAddTracker} className="space-y-4">
          <FormField label="Job title" htmlFor="add-app-title" required>
            <input
              id="add-app-title"
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
          <FormField label="Company" htmlFor="add-app-company" required>
            <input
              id="add-app-company"
              type="text"
              required
              value={newCompany}
              onChange={(e) => setNewCompany(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="UK Location" htmlFor="add-app-loc">
              <input
                id="add-app-loc"
                type="text"
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
              />
            </FormField>
            <FormField label="Salary / Day rate" htmlFor="add-app-sal">
              <input
                id="add-app-sal"
                type="text"
                placeholder="£65,000 or £550/day"
                value={newSalary}
                onChange={(e) => setNewSalary(e.target.value)}
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
              />
            </FormField>
          </div>
          <FormField label="Stage" htmlFor="add-app-stage">
            <select
              id="add-app-stage"
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as ApplicationStatus)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            >
              {KANBAN_COLUMNS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Notes" htmlFor="add-app-notes">
            <textarea
              id="add-app-notes"
              rows={2}
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="rounded-md border border-blue-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-blue-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingNew}
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
            >
              {savingNew ? 'Saving...' : 'Save to tracker'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
