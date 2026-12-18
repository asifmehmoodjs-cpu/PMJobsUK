import { useCallback, useEffect, useState } from 'react';
import { Bot, PlugZap, Save } from 'lucide-react';
import { PageMeta } from '../PageMeta';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { EmptyState } from '../ui/EmptyState';
import { FormField } from '../ui/FormField';
import { useToast } from '../ui/Toast';
import { callEdgeFunction } from '../../../lib/supabase/client';

interface AiUsageRow {
  id: string;
  user_id: string;
  target_role: string;
  overall_score: number;
  model_used: string;
  created_at: string;
}

export function AdminAiSettingsView() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [usage, setUsage] = useState<AiUsageRow[]>([]);
  const [keyMasked, setKeyMasked] = useState('');

  const [form, setForm] = useState({
    ai_endpoint: 'https://api.openai.com/v1',
    ai_model: 'gpt-4o-mini',
    ai_api_key: '',
    ai_cv_parsing_enabled: true,
    ai_monthly_cap_per_user: '10',
    ai_cv_parser_prompt: '',
    ai_cv_optimiser_prompt: '',
    ai_cover_letter_prompt: '',
    ai_star_builder_prompt: '',
  });

  const loadAi = useCallback(async () => {
    setLoading(true);
    const res = await callEdgeFunction<{
      settings: {
        ai_endpoint: string;
        ai_model: string;
        ai_api_key_masked: string;
        ai_cv_parsing_enabled: boolean;
        ai_monthly_cap_per_user: number;
        ai_cv_parser_prompt: string;
        ai_cv_optimiser_prompt: string;
        ai_cover_letter_prompt: string;
        ai_star_builder_prompt: string;
      };
      usage: AiUsageRow[];
    }>('admin-api', {
      method: 'POST',
      body: { action: 'get_ai_settings' },
    });
    setLoading(false);
    if (res.error || !res.data) {
      showToast(res.error || 'Failed to load AI settings.', 'error');
      return;
    }
    const s = res.data.settings;
    setKeyMasked(s.ai_api_key_masked || '');
    setForm({
      ai_endpoint: s.ai_endpoint || 'https://api.openai.com/v1',
      ai_model: s.ai_model || 'gpt-4o-mini',
      ai_api_key: '',
      ai_cv_parsing_enabled: Boolean(s.ai_cv_parsing_enabled),
      ai_monthly_cap_per_user: String(s.ai_monthly_cap_per_user || 10),
      ai_cv_parser_prompt: s.ai_cv_parser_prompt || '',
      ai_cv_optimiser_prompt: s.ai_cv_optimiser_prompt || '',
      ai_cover_letter_prompt: s.ai_cover_letter_prompt || '',
      ai_star_builder_prompt: s.ai_star_builder_prompt || '',
    });
    setUsage(res.data.usage ?? []);
  }, [showToast]);

  useEffect(() => {
    loadAi();
  }, [loadAi]);

  async function saveAi() {
    setBusy(true);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: {
        action: 'save_ai_settings',
        ...form,
        ai_monthly_cap_per_user: Number(form.ai_monthly_cap_per_user || 10),
      },
    });
    setBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('AI provider settings saved.', 'success');
    await loadAi();
  }

  async function testAi() {
    setTesting(true);
    const res = await callEdgeFunction<{ ok: boolean; message: string }>('admin-api', {
      method: 'POST',
      body: {
        action: 'test_ai_connection',
        ai_endpoint: form.ai_endpoint,
        ai_model: form.ai_model,
        ai_api_key: form.ai_api_key,
      },
    });
    setTesting(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(res.data?.message || 'AI connection verified.', 'success');
  }

  const usageColumns: DataTableColumn<AiUsageRow>[] = [
    { key: 'role', header: 'Target Role', render: (u) => <span className="font-semibold text-blue-950">{u.target_role}</span> },
    { key: 'model', header: 'Model', render: (u) => <span className="font-mono text-slate-700">{u.model_used}</span> },
    { key: 'score', header: 'Score', align: 'right', render: (u) => <span className="font-mono font-bold text-teal-700">{u.overall_score}/100</span> },
    { key: 'date', header: 'Timestamp', align: 'right', render: (u) => <span className="text-slate-600">{new Date(u.created_at).toLocaleString('en-GB')}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageMeta title="AI Settings — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <p className="text-xs font-medium text-blue-200">AI CV Parsing & Career Toolkit Configuration</p>
        <h1 className="mt-1 text-xl font-bold text-white">AI Provider, Prompts & Usage</h1>
      </div>

      {loading ? (
        <div className="h-48 animate-pulse rounded-lg border border-blue-200 bg-white" />
      ) : (
        <>
          <div className="rounded-lg border border-blue-200 bg-white p-6 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 text-xs">
              <FormField label="OpenAI-Compatible Base Endpoint (HTTPS)" required>
                <input type="url" value={form.ai_endpoint} onChange={(e) => setForm({ ...form, ai_endpoint: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
              </FormField>
              <FormField label="Model ID" required>
                <input type="text" value={form.ai_model} onChange={(e) => setForm({ ...form, ai_model: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
              </FormField>
              <FormField label={`API Key ${keyMasked ? `(Saved: ${keyMasked})` : ''}`}>
                <input type="password" value={form.ai_api_key} onChange={(e) => setForm({ ...form, ai_api_key: e.target.value })} placeholder={keyMasked || 'sk-...'} className="w-full rounded border border-blue-200 px-3 py-1.5" />
              </FormField>
              <FormField label="Monthly AI Run Cap per Candidate">
                <input type="number" min={1} max={500} value={form.ai_monthly_cap_per_user} onChange={(e) => setForm({ ...form, ai_monthly_cap_per_user: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
              </FormField>
            </div>

            <label className="flex items-center gap-2.5 rounded border border-blue-100 bg-blue-50/40 p-3 text-xs font-medium text-blue-950">
              <input
                type="checkbox"
                checked={form.ai_cv_parsing_enabled}
                onChange={(e) => setForm({ ...form, ai_cv_parsing_enabled: e.target.checked })}
              />
              Enable AI CV structuring (when unchecked, CV parsing strictly uses the local UK deterministic regex parser and never sends CV text externally)
            </label>

            <div className="grid gap-4 sm:grid-cols-2 text-xs">
              <FormField label="CV Parser Prompt Override (optional)">
                <textarea rows={4} value={form.ai_cv_parser_prompt} onChange={(e) => setForm({ ...form, ai_cv_parser_prompt: e.target.value })} placeholder="Uses strict JSON UK CV extraction prompt by default..." className="w-full rounded border border-blue-200 px-3 py-2" />
              </FormField>
              <FormField label="CV Optimiser Prompt Override (optional)">
                <textarea rows={4} value={form.ai_cv_optimiser_prompt} onChange={(e) => setForm({ ...form, ai_cv_optimiser_prompt: e.target.value })} placeholder="Custom system prompt for ATS scoring & bullet rewrites..." className="w-full rounded border border-blue-200 px-3 py-2" />
              </FormField>
              <FormField label="Cover Letter Prompt Override (optional)">
                <textarea rows={4} value={form.ai_cover_letter_prompt} onChange={(e) => setForm({ ...form, ai_cover_letter_prompt: e.target.value })} placeholder="Custom system prompt for UK PM cover letters..." className="w-full rounded border border-blue-200 px-3 py-2" />
              </FormField>
              <FormField label="Interview STAR Builder Prompt Override (optional)">
                <textarea rows={4} value={form.ai_star_builder_prompt} onChange={(e) => setForm({ ...form, ai_star_builder_prompt: e.target.value })} placeholder="Custom system prompt for STAR interview outline generation..." className="w-full rounded border border-blue-200 px-3 py-2" />
              </FormField>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={testing}
                onClick={testAi}
                className="inline-flex items-center gap-1.5 rounded border border-blue-900 px-4 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50 disabled:opacity-50"
              >
                <PlugZap className="h-3.5 w-3.5" /> {testing ? 'Testing...' : 'Test AI Connection'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={saveAi}
                className="inline-flex items-center gap-1.5 rounded bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" /> {busy ? 'Saving...' : 'Save AI Settings'}
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
            <div className="border-b border-blue-100 bg-blue-50/50 px-6 py-3 text-xs font-semibold text-blue-950">
              Recent AI Analysis Usage Log
            </div>
            <DataTable
              columns={usageColumns}
              rows={usage}
              rowKey={(u) => u.id}
              emptyState={
                <EmptyState
                  icon={Bot}
                  title="No AI usage logged yet"
                  description="CV Optimiser and AI tool runs will appear here."
                />
              }
            />
          </div>
        </>
      )}
    </div>
  );
}
