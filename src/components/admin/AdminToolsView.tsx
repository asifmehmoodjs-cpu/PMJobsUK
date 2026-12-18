import { useEffect, useState } from 'react';
import { Pencil, Wrench } from 'lucide-react';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { EmptyState } from '../ui/EmptyState';
import { FormField } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { useToast } from '../ui/Toast';
import { getSupabaseBrowserClient } from '../../../lib/supabase/client';
import type { ToolRegistryItem } from '../../../lib/supabase/types';

export function AdminToolsView() {
  const { showToast } = useToast();
  const [tools, setTools] = useState<ToolRegistryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<ToolRegistryItem | null>(null);
  const [saving, setSaving] = useState(false);

  async function loadTools() {
    setLoading(true);
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: { action: 'list_tools' },
    });
    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to load tools registry.', 'error');
    } else {
      setTools((data?.tools as ToolRegistryItem[]) || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadTools();
  }, []);

  async function saveTool(tool: ToolRegistryItem) {
    setSaving(true);
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.functions.invoke('admin-cms', {
      body: {
        action: 'save_tool',
        tool: {
          id: tool.id,
          name: tool.name,
          description: tool.description,
          audience: tool.audience,
          is_enabled: tool.is_enabled,
          sort_order: Number(tool.sort_order) || 10,
          requires_login: tool.requires_login,
        },
      },
    });
    setSaving(false);

    if (error || data?.error) {
      showToast(data?.error || error?.message || 'Failed to update tool.', 'error');
    } else {
      showToast(`Updated "${tool.name}".`, 'success');
      setEditing(null);
      void loadTools();
    }
  }

  const columns: DataTableColumn<ToolRegistryItem>[] = [
    {
      key: 'name',
      header: 'Tool & Shortcode',
      render: (t) => (
        <div>
          <p className="font-semibold text-blue-950">{t.name}</p>
          <p className="font-mono text-[11px] text-teal-700">{`{{tool:${t.slug}}}`}</p>
          <p className="text-[11px] text-slate-500">{t.route_path}</p>
        </div>
      ),
    },
    {
      key: 'audience',
      header: 'Audience',
      render: (t) => <span className="capitalize text-slate-700">{t.audience}</span>,
    },
    {
      key: 'auth',
      header: 'Access',
      render: (t) => (
        <span className="text-slate-600">{t.requires_login ? 'Login required' : 'Public access'}</span>
      ),
    },
    {
      key: 'order',
      header: 'Order',
      render: (t) => <span className="text-slate-600">{t.sort_order}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (t) => (
        <StatusBadge label={t.is_enabled ? 'Enabled' : 'Disabled'} tone={t.is_enabled ? 'success' : 'neutral'} />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (t) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void saveTool({ ...t, is_enabled: !t.is_enabled })}
            className="rounded border border-blue-200 px-2.5 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-50"
          >
            {t.is_enabled ? 'Disable' : 'Enable'}
          </button>
          <button
            type="button"
            onClick={() => setEditing({ ...t })}
            className="inline-flex items-center gap-1 rounded border border-blue-200 px-2.5 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-50"
          >
            <Pencil className="h-3 w-3" />
            Configure
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-blue-950">Career Tools Registry</h1>
        <p className="mt-0.5 text-xs text-slate-600">
          Control visibility, audience, descriptions, and sort order for public and candidate tools. Disabled tools automatically hide from menus, /tools, and article shortcodes.
        </p>
      </div>

      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <DataTable
          columns={columns}
          rows={tools}
          rowKey={(t) => t.id}
          loading={loading}
          emptyState={
            <EmptyState
              icon={Wrench}
              title="No tools registered"
              description="Seed the tools table using supabase/schema_additions.sql."
            />
          }
        />
      </div>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Configure ${editing.name}` : 'Configure Tool'}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-md border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-blue-900"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || !editing}
              onClick={() => editing && void saveTool(editing)}
              className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Tool'}
            </button>
          </>
        }
      >
        {editing && (
          <div className="space-y-4">
            <FormField label="Display Name">
              <input
                type="text"
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
              />
            </FormField>

            <FormField label="Description">
              <textarea
                rows={3}
                value={editing.description}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
              />
            </FormField>

            <div className="grid grid-cols-2 gap-3">
              <FormField label="Audience">
                <select
                  value={editing.audience}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      audience: e.target.value as 'public' | 'candidate' | 'both',
                    })
                  }
                  className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs"
                >
                  <option value="public">Public</option>
                  <option value="candidate">Candidate only</option>
                  <option value="both">Both (Public & Candidate)</option>
                </select>
              </FormField>
              <FormField label="Sort Order">
                <input
                  type="number"
                  value={editing.sort_order}
                  onChange={(e) =>
                    setEditing({ ...editing, sort_order: Number(e.target.value) || 10 })
                  }
                  className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
                />
              </FormField>
            </div>

            <div className="flex flex-wrap gap-6 text-xs text-slate-700">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editing.is_enabled}
                  onChange={(e) => setEditing({ ...editing, is_enabled: e.target.checked })}
                />
                Tool enabled
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editing.requires_login}
                  onChange={(e) => setEditing({ ...editing, requires_login: e.target.checked })}
                />
                Requires candidate sign-in
              </label>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
