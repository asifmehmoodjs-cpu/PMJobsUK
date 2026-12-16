import { useCallback, useEffect, useState } from 'react';
import { Database, FileText, Play, Settings2 } from 'lucide-react';
import { PageMeta } from '../components/PageMeta';
import { DataTable, type DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { FormField } from '../components/ui/FormField';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useToast } from '../components/ui/Toast';
import { callEdgeFunction } from '../../lib/supabase/client';
import type { JobSource } from '../../lib/supabase/types';

interface AdminJobSource extends JobSource {
  requiredCredentials: string[];
  credentialsPreview: Array<{
    key_name: string;
    masked_preview: string;
    updated_at: string;
  }>;
}

interface FetchRunRow {
  id: string;
  status: string;
  fetched_count: number;
  new_count: number;
  duplicate_count: number;
  rejected_count: number;
  error_count: number;
  duration_ms: number;
  http_status: number | null;
  started_at: string;
}

interface FetchLogRow {
  id: string;
  level: string;
  message: string;
  created_at: string;
}

const CUSTOM_ADAPTERS = ['generic_json', 'generic_xml', 'generic_rss', 'joblookup'];
const MAP_FIELDS = ['title', 'company', 'location', 'description', 'apply_url', 'external_id', 'salary_min', 'salary_max', 'posted_at'];

export function AdminSourcesPage() {
  const { showToast } = useToast();
  const [sources, setSources] = useState<AdminJobSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AdminJobSource | null>(null);
  const [logsSource, setLogsSource] = useState<AdminJobSource | null>(null);
  const [runs, setRuns] = useState<FetchRunRow[]>([]);
  const [logs, setLogs] = useState<FetchLogRow[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  // Form state for selected source
  const [credInputs, setCredInputs] = useState<Record<string, string>>({});
  const [isEnabled, setIsEnabled] = useState(false);
  const [schedule, setSchedule] = useState<JobSource['schedule']>('daily');
  const [searchTermsText, setSearchTermsText] = useState('');
  const [locationsText, setLocationsText] = useState('');
  const [maxPages, setMaxPages] = useState(3);
  const [endpointUrl, setEndpointUrl] = useState('');
  const [itemsPath, setItemsPath] = useState('');
  const [itemTag, setItemTag] = useState('');
  const [fieldMap, setFieldMap] = useState<Record<string, string>>({});
  const [detectedKeys, setDetectedKeys] = useState<string[]>([]);
  const [previewSample, setPreviewSample] = useState<unknown[]>([]);
  const [busy, setBusy] = useState(false);

  const loadSources = useCallback(async () => {
    setLoading(true);
    const res = await callEdgeFunction<{ sources: AdminJobSource[] }>('admin-sources', {
      method: 'POST',
      body: { action: 'list' },
    });
    setLoading(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setSources(res.data?.sources || []);
  }, [showToast]);

  useEffect(() => {
    loadSources();
  }, [loadSources]);

  function openConfig(src: AdminJobSource) {
    setSelected(src);
    setCredInputs({});
    setIsEnabled(src.is_enabled);
    setSchedule(src.schedule);
    setSearchTermsText((src.search_terms || []).join(', '));
    setLocationsText((src.locations || []).join(', '));
    setMaxPages(src.max_pages_per_run || 3);
    setEndpointUrl(String(src.config?.endpoint_url || ''));
    setItemsPath(String(src.config?.items_path || ''));
    setItemTag(String(src.config?.item_tag || ''));
    setFieldMap(src.field_mapping || {});
    setDetectedKeys([]);
    setPreviewSample([]);
  }

  async function openLogs(src: AdminJobSource) {
    setLogsSource(src);
    setLogsLoading(true);
    const res = await callEdgeFunction<{ runs: FetchRunRow[]; logs: FetchLogRow[] }>('admin-sources', {
      method: 'POST',
      body: { action: 'logs', sourceId: src.id },
    });
    setLogsLoading(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setRuns(res.data?.runs || []);
    setLogs(res.data?.logs || []);
  }

  async function handleSaveAndTest() {
    if (!selected) return;
    setBusy(true);
    const searchTerms = searchTermsText.split(',').map((s) => s.trim()).filter(Boolean);
    const locations = locationsText.split(',').map((s) => s.trim()).filter(Boolean);

    const res = await callEdgeFunction<{ ok: boolean; message: string; sampleCount?: number }>('admin-sources', {
      method: 'POST',
      body: {
        action: 'save_and_test',
        sourceId: selected.id,
        credentials: credInputs,
        is_enabled: isEnabled,
        schedule,
        search_terms: searchTerms.length ? searchTerms : ['Project Manager'],
        locations: locations.length ? locations : ['United Kingdom'],
        max_pages_per_run: maxPages,
        config: {
          ...selected.config,
          endpoint_url: endpointUrl.trim(),
          items_path: itemsPath.trim(),
          item_tag: itemTag.trim(),
        },
        field_mapping: fieldMap,
      },
    });
    setBusy(false);

    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    if (res.data?.ok) {
      showToast(`${res.data.message} (sample: ${res.data.sampleCount ?? 0})`, 'success');
    } else {
      showToast(res.data?.message || 'Connection test failed.', 'error');
    }
    await loadSources();
  }

  async function handlePreviewCustom() {
    if (!selected || !endpointUrl.trim()) {
      showToast('Enter an https:// feed endpoint URL first.', 'error');
      return;
    }
    setBusy(true);
    const adapterType = CUSTOM_ADAPTERS.includes(selected.adapter_type)
      ? (selected.adapter_type as 'generic_json' | 'generic_xml' | 'generic_rss' | 'joblookup')
      : 'generic_json';
    const res = await callEdgeFunction<{ totalFound: number; detectedKeys: string[]; sampleItems: unknown[] }>(
      'admin-sources',
      {
        method: 'POST',
        body: {
          action: 'test_preview',
          sourceId: selected.id,
          endpointUrl: endpointUrl.trim(),
          adapterType,
          itemsPath: itemsPath.trim(),
          itemTag: itemTag.trim(),
          apiKey: credInputs.api_key,
        },
      }
    );
    setBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setDetectedKeys(res.data?.detectedKeys || []);
    setPreviewSample(res.data?.sampleItems || []);
    showToast(`Fetched ${res.data?.totalFound ?? 0} raw items for field mapping.`, 'success');
  }

  async function handleRunNow(src: AdminJobSource) {
    setBusy(true);
    const res = await callEdgeFunction<{ inserted: number; duplicates: number; rejected: number; errors: number }>(
      'admin-sources',
      {
        method: 'POST',
        body: { action: 'run_now', sourceId: src.id },
      }
    );
    setBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(
      `Run complete: ${res.data?.inserted ?? 0} new, ${res.data?.duplicates ?? 0} duplicates, ${res.data?.rejected ?? 0} filtered.`,
      'success'
    );
    await loadSources();
  }

  const columns: DataTableColumn<AdminJobSource>[] = [
    {
      key: 'name',
      header: 'Provider',
      render: (s) => (
        <div>
          <p className="font-semibold text-slate-900">{s.name}</p>
          <p className="font-mono text-slate-500">{s.adapter_type}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <StatusBadge
          label={s.is_enabled ? s.status : 'disabled'}
          tone={
            !s.is_enabled
              ? 'neutral'
              : s.status === 'connected'
              ? 'success'
              : s.status === 'error'
              ? 'danger'
              : 'warning'
          }
        />
      ),
    },
    {
      key: 'creds',
      header: 'Credentials',
      render: (s) =>
        s.credentialsPreview.length > 0 ? (
          <span className="font-mono text-slate-700">
            {s.credentialsPreview.map((c) => `${c.key_name}: ${c.masked_preview}`).join(' · ')}
          </span>
        ) : s.requiredCredentials.length === 0 ? (
          <span className="text-slate-500">No key required</span>
        ) : (
          <span className="text-amber-800">Missing ({s.requiredCredentials.join(', ')})</span>
        ),
    },
    {
      key: 'schedule',
      header: 'Schedule',
      render: (s) => <span className="capitalize text-slate-700">{s.schedule}</span>,
    },
    {
      key: 'added',
      header: 'Today',
      align: 'right',
      render: (s) => <span className="font-mono tabular-nums">{s.jobs_added_today}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (s) => (
        <div className="flex justify-end gap-1.5">
          <button
            type="button"
            onClick={() => openConfig(s)}
            className="inline-flex items-center gap-1 rounded border border-blue-200 px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-50"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Configure
          </button>
          <button
            type="button"
            onClick={() => openLogs(s)}
            className="inline-flex items-center gap-1 rounded border border-blue-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-blue-50"
          >
            <FileText className="h-3.5 w-3.5" />
            Logs
          </button>
          {s.adapter_type !== 'manual' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleRunNow(s)}
              className="inline-flex items-center gap-1 rounded bg-blue-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-950 disabled:opacity-50"
            >
              <Play className="h-3 w-3" />
              Run
            </button>
          )}
        </div>
      ),
    },
  ];

  const isCustom = selected && CUSTOM_ADAPTERS.includes(selected.adapter_type);

  return (
    <div className="space-y-6">
      <PageMeta title="Job Sources — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <p className="text-xs font-medium text-blue-200">UK Feed Ingestion</p>
        <h1 className="mt-1 text-xl font-bold text-white">Job Sources & API Keys</h1>
        <p className="mt-1 text-xs text-blue-100">
          Credentials are encrypted with AES-256-GCM server-side. Only masked previews are ever displayed.
        </p>
      </div>

      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <DataTable
          columns={columns}
          rows={sources}
          rowKey={(s) => s.id}
          loading={loading}
          emptyState={
            <EmptyState
              icon={Database}
              title="No job sources found"
              description="Seed job_sources rows in Supabase to configure Reed, Adzuna, Careerjet, Jooble, Remotive, RemoteOK, and custom feeds."
            />
          }
        />
      </div>

      {/* Configure Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Configure ${selected?.name || ''}`}
        subtitle={`Adapter: ${selected?.adapter_type || ''}`}
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="rounded-md border border-blue-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-blue-50"
            >
              Close
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveAndTest}
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-60"
            >
              {busy ? 'Testing...' : 'Save & Test Connection'}
            </button>
          </>
        }
      >
        {selected && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label="Status">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={isEnabled}
                    onChange={(e) => setIsEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-blue-300"
                  />
                  <span>Enable source for scheduled ingestion</span>
                </label>
              </FormField>

              <FormField label="Schedule" htmlFor="src-schedule">
                <select
                  id="src-schedule"
                  value={schedule}
                  onChange={(e) => setSchedule(e.target.value as JobSource['schedule'])}
                  className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
                >
                  <option value="hourly">Hourly</option>
                  <option value="3-hourly">Every 3 hours</option>
                  <option value="daily">Daily</option>
                  <option value="manual">Manual only</option>
                </select>
              </FormField>
            </div>

            {(selected.requiredCredentials.length > 0 || isCustom) && (
              <div className="space-y-3 rounded-lg border border-blue-100 bg-blue-50/40 p-4">
                <p className="text-xs font-semibold text-blue-950">Encrypted API Credentials</p>
                {(selected.requiredCredentials.length > 0 ? selected.requiredCredentials : ['api_key']).map((keyName) => {
                  const preview = selected.credentialsPreview.find((c) => c.key_name === keyName)?.masked_preview;
                  return (
                    <FormField
                      key={keyName}
                      label={keyName}
                      hint={preview ? `Stored: ${preview} (leave blank to keep existing)` : 'Enter secret key'}
                    >
                      <input
                        type="password"
                        value={credInputs[keyName] || ''}
                        onChange={(e) => setCredInputs((prev) => ({ ...prev, [keyName]: e.target.value }))}
                        placeholder={preview || `Enter ${keyName}`}
                        className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 font-mono text-xs"
                      />
                    </FormField>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label="Search terms (comma-separated)">
                <input
                  type="text"
                  value={searchTermsText}
                  onChange={(e) => setSearchTermsText(e.target.value)}
                  className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
                />
              </FormField>

              <FormField label="UK locations (comma-separated)">
                <input
                  type="text"
                  value={locationsText}
                  onChange={(e) => setLocationsText(e.target.value)}
                  className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
                />
              </FormField>
            </div>

            <FormField label="Max pages per run">
              <input
                type="number"
                min={1}
                max={20}
                value={maxPages}
                onChange={(e) => setMaxPages(Number(e.target.value) || 1)}
                className="w-28 rounded-md border border-blue-200 px-3 py-2 font-mono text-xs"
              />
            </FormField>

            {isCustom && (
              <div className="space-y-4 rounded-lg border border-blue-200 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-blue-950">Custom Feed & Field Mapper</p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePreviewCustom}
                    className="rounded bg-blue-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-950"
                  >
                    Fetch Sample & Inspect
                  </button>
                </div>

                <FormField label="Feed Endpoint URL (https://)" hint="Supports {{term}}, {{location}}, {{page}} placeholders.">
                  <input
                    type="url"
                    value={endpointUrl}
                    onChange={(e) => setEndpointUrl(e.target.value)}
                    placeholder="https://example.co.uk/jobs.json?q={{term}}"
                    className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs"
                  />
                </FormField>

                <div className="grid grid-cols-2 gap-3">
                  <FormField label="JSON items path (e.g. data.jobs)">
                    <input
                      type="text"
                      value={itemsPath}
                      onChange={(e) => setItemsPath(e.target.value)}
                      className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs"
                    />
                  </FormField>
                  <FormField label="XML/RSS item tag (e.g. item, job)">
                    <input
                      type="text"
                      value={itemTag}
                      onChange={(e) => setItemTag(e.target.value)}
                      className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs"
                    />
                  </FormField>
                </div>

                {detectedKeys.length > 0 && (
                  <p className="text-xs text-slate-600">
                    Detected fields: <span className="font-mono text-blue-900">{detectedKeys.join(', ')}</span>
                  </p>
                )}

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {MAP_FIELDS.map((target) => (
                    <FormField key={target} label={`Map: ${target}`}>
                      <input
                        type="text"
                        value={fieldMap[target] || ''}
                        onChange={(e) => setFieldMap((prev) => ({ ...prev, [target]: e.target.value }))}
                        placeholder={detectedKeys[0] || target}
                        className="w-full rounded-md border border-blue-200 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </FormField>
                  ))}
                </div>

                {previewSample.length > 0 && (
                  <pre className="max-h-40 overflow-auto rounded bg-blue-950 p-3 font-mono text-[11px] text-blue-100">
                    {JSON.stringify(previewSample[0], null, 2)}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Fetch History & Logs Modal */}
      <Modal
        open={Boolean(logsSource)}
        onClose={() => setLogsSource(null)}
        title={`Fetch History — ${logsSource?.name || ''}`}
        maxWidthClass="max-w-2xl"
      >
        {logsLoading ? (
          <div className="h-32 rounded bg-blue-50 animate-pulse" />
        ) : (
          <div className="space-y-5">
            <div>
              <h3 className="mb-2 text-xs font-semibold text-blue-950">Recent Runs</h3>
              {runs.length === 0 ? (
                <p className="text-xs text-slate-500">No fetch runs recorded yet.</p>
              ) : (
                <div className="divide-y divide-blue-100 rounded border border-blue-200 text-xs">
                  {runs.map((r) => (
                    <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <span className="font-medium capitalize text-slate-900">{r.status}</span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        fetched {r.fetched_count} · new {r.new_count} · dup {r.duplicate_count} · rej {r.rejected_count} · err {r.error_count} ({r.duration_ms}ms)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold text-blue-950">Run Logs</h3>
              {logs.length === 0 ? (
                <p className="text-xs text-slate-500">No detailed log messages yet.</p>
              ) : (
                <div className="max-h-60 divide-y divide-blue-100 overflow-y-auto rounded border border-blue-200 text-xs">
                  {logs.map((l) => (
                    <div key={l.id} className="px-3 py-2">
                      <span className="font-mono font-semibold uppercase text-blue-900">{l.level}: </span>
                      <span className="text-slate-700">{l.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
