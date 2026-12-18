import { useCallback, useEffect, useState } from 'react';
import { Filter, Plus, Trash2 } from 'lucide-react';
import { PageMeta } from '../PageMeta';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { EmptyState } from '../ui/EmptyState';
import { FormField } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { useToast } from '../ui/Toast';
import { callEdgeFunction } from '../../../lib/supabase/client';
import type { KeywordRule, KeywordRuleType } from '../../../lib/supabase/types';

export function AdminKeywordRulesView() {
  const { showToast } = useToast();
  const [rules, setRules] = useState<KeywordRule[]>([]);
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    id: '',
    rule_type: 'whitelist' as KeywordRuleType,
    pattern: '',
    is_regex: false,
    category: 'PM Filter',
    is_active: true,
    notes: '',
  });

  const loadRules = useCallback(async () => {
    setLoading(true);
    const res = await callEdgeFunction<{ rules: KeywordRule[] }>('admin-api', {
      method: 'POST',
      body: { action: 'list_keyword_rules' },
    });
    setLoading(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setRules(res.data?.rules ?? []);
  }, [showToast]);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  function openNew() {
    setForm({
      id: '',
      rule_type: 'whitelist',
      pattern: '',
      is_regex: false,
      category: 'PM Filter',
      is_active: true,
      notes: '',
    });
    setModalOpen(true);
  }

  function openEdit(r: KeywordRule) {
    setForm({
      id: r.id,
      rule_type: r.rule_type,
      pattern: r.pattern,
      is_regex: r.is_regex,
      category: r.category,
      is_active: r.is_active,
      notes: r.notes,
    });
    setModalOpen(true);
  }

  async function saveRule() {
    setSaving(true);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: {
        action: 'save_keyword_rule',
        rule: {
          ...(form.id ? { id: form.id } : {}),
          rule_type: form.rule_type,
          pattern: form.pattern,
          is_regex: form.is_regex,
          category: form.category,
          is_active: form.is_active,
          notes: form.notes,
        },
      },
    });
    setSaving(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Keyword rule saved.', 'success');
    setModalOpen(false);
    await loadRules();
  }

  async function deleteRule(ruleId: string) {
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: { action: 'delete_keyword_rule', ruleId },
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Keyword rule deleted.', 'success');
    await loadRules();
  }

  const visibleRules =
    typeFilter === 'all' ? rules : rules.filter((r) => r.rule_type === typeFilter);

  const columns: DataTableColumn<KeywordRule>[] = [
    {
      key: 'type',
      header: 'Rule Type',
      render: (r) => (
        <StatusBadge
          label={r.rule_type}
          tone={
            r.rule_type === 'whitelist' || r.rule_type === 'uk_location_include'
              ? 'success'
              : 'danger'
          }
        />
      ),
    },
    {
      key: 'pattern',
      header: 'Pattern',
      render: (r) => (
        <div>
          <p className="font-mono font-semibold text-blue-950">{r.pattern}</p>
          {r.notes && <p className="text-slate-500">{r.notes}</p>}
        </div>
      ),
    },
    {
      key: 'regex',
      header: 'Match Mode',
      render: (r) => <span className="text-slate-600">{r.is_regex ? 'Regex' : 'Whole-word / Text'}</span>,
    },
    {
      key: 'active',
      header: 'Active',
      render: (r) => <StatusBadge label={r.is_active ? 'Active' : 'Paused'} tone={r.is_active ? 'info' : 'neutral'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-2">
          <button
            type="button"
            onClick={() => openEdit(r)}
            className="rounded border border-blue-200 px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-50"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => deleteRule(r.id)}
            aria-label={`Delete ${r.pattern}`}
            className="rounded border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageMeta title="Keyword Rules — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-blue-200">Feed Filtering & UK Compliance</p>
            <h1 className="mt-1 text-xl font-bold text-white">Keyword & UK Location Rules</h1>
          </div>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-md bg-white px-3.5 py-2 text-xs font-semibold text-blue-950 hover:bg-blue-50"
          >
            <Plus className="h-3.5 w-3.5" /> Add Rule
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {['all', 'whitelist', 'blacklist', 'uk_location_include', 'uk_location_exclude'].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTypeFilter(t)}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
              typeFilter === t ? 'bg-blue-900 text-white' : 'border border-blue-200 bg-white text-blue-900'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <DataTable
          columns={columns}
          rows={visibleRules}
          rowKey={(r) => r.id}
          loading={loading}
          emptyState={
            <EmptyState
              icon={Filter}
              title="No keyword rules configured"
              description="Add title whitelist/blacklist or UK location include/exclude rules for feed ingestion."
            />
          }
        />
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit Keyword Rule' : 'Add Keyword Rule'}
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="rounded border border-blue-200 px-3 py-1.5 text-xs">Cancel</button>
            <button type="button" disabled={saving} onClick={saveRule} className="rounded bg-blue-900 px-4 py-1.5 text-xs font-semibold text-white">
              {saving ? 'Saving...' : 'Save Rule'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <FormField label="Rule Type" required>
            <select value={form.rule_type} onChange={(e) => setForm({ ...form, rule_type: e.target.value as KeywordRuleType })} className="w-full rounded border border-blue-200 px-3 py-1.5">
              <option value="whitelist">Title Whitelist</option>
              <option value="blacklist">Title Blacklist</option>
              <option value="uk_location_include">UK Location Include</option>
              <option value="uk_location_exclude">UK Location Exclude</option>
            </select>
          </FormField>
          <FormField label="Pattern" required>
            <input type="text" value={form.pattern} onChange={(e) => setForm({ ...form, pattern: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
          </FormField>
          <FormField label="Category">
            <input type="text" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
          </FormField>
          <FormField label="Notes">
            <input type="text" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
          </FormField>
          <div className="flex items-center gap-4 pt-1">
            <label className="inline-flex items-center gap-2 font-medium text-slate-800">
              <input type="checkbox" checked={form.is_regex} onChange={(e) => setForm({ ...form, is_regex: e.target.checked })} />
              Regular expression
            </label>
            <label className="inline-flex items-center gap-2 font-medium text-slate-800">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
              Active
            </label>
          </div>
        </div>
      </Modal>
    </div>
  );
}
