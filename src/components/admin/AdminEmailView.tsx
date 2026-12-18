import { useCallback, useEffect, useState } from 'react';
import { Info, Mail, Save, Send } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { PageMeta } from '../PageMeta';
import { FormField } from '../ui/FormField';
import { StatusBadge } from '../ui/StatusBadge';
import { useToast } from '../ui/Toast';
import { callEdgeFunction } from '../../../lib/supabase/client';

interface EmailTemplateRow {
  id: string;
  template_key: string;
  subject: string;
  html_body: string;
  text_body: string;
  variables: string[];
  is_active: boolean;
}

interface SmtpSettingsPayload {
  host: string;
  port: number;
  user: string;
  from_name: string;
  from_email: string;
  password_masked: string;
  has_password: boolean;
  daily_email_limit: number;
}

function previewRender(html: string, vars: string[]): string {
  let out = html;
  for (const v of vars) {
    const sample =
      v === 'site_url'
        ? 'https://pmjobsuk.co.uk'
        : v === 'job_url' || v === 'register_url'
        ? 'https://pmjobsuk.co.uk/jobs/senior-pm-london'
        : `[${v}]`;
    out = out.replaceAll(`{{${v}}}`, sample);
  }
  return out;
}

export function AdminEmailView() {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin';

  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState<EmailTemplateRow[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [editTpl, setEditTpl] = useState<EmailTemplateRow | null>(null);

  const [smtpForm, setSmtpForm] = useState({
    host: '',
    port: '587',
    user: '',
    password: '',
    from_name: 'PMJobsUK',
    from_email: '',
    daily_email_limit: '250',
  });
  const [passwordMasked, setPasswordMasked] = useState('');
  const [testTo, setTestTo] = useState(profile?.email || '');
  const [busy, setBusy] = useState(false);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    const res = await callEdgeFunction<{
      templates: EmailTemplateRow[];
      smtp: SmtpSettingsPayload | null;
      daily_email_limit: number;
    }>('admin-api', {
      method: 'POST',
      body: { action: 'get_email_config' },
    });
    setLoading(false);
    if (res.error || !res.data) {
      showToast(res.error || 'Failed to load email settings.', 'error');
      return;
    }
    const list = res.data.templates ?? [];
    setTemplates(list);
    if (list.length > 0 && !selectedKey) {
      setSelectedKey(list[0].template_key);
      setEditTpl(list[0]);
    }
    if (res.data.smtp) {
      const s = res.data.smtp;
      setSmtpForm({
        host: s.host || '',
        port: String(s.port || 587),
        user: s.user || '',
        password: '',
        from_name: s.from_name || 'PMJobsUK',
        from_email: s.from_email || '',
        daily_email_limit: String(s.daily_email_limit || 250),
      });
      setPasswordMasked(s.password_masked || '');
    }
  }, [selectedKey, showToast]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  async function saveSmtp() {
    setBusy(true);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: {
        action: 'save_smtp_settings',
        host: smtpForm.host,
        port: Number(smtpForm.port || 587),
        user: smtpForm.user,
        password: smtpForm.password,
        from_name: smtpForm.from_name,
        from_email: smtpForm.from_email,
        daily_email_limit: Number(smtpForm.daily_email_limit || 250),
      },
    });
    setBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('SMTP settings encrypted and saved.', 'success');
    await loadConfig();
  }

  async function sendTest() {
    setBusy(true);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: { action: 'send_test_email', to: testTo },
    });
    setBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(`Test email dispatched to ${testTo}.`, 'success');
  }

  async function saveTemplate() {
    if (!editTpl) return;
    setBusy(true);
    const res = await callEdgeFunction<{ template: EmailTemplateRow }>('admin-api', {
      method: 'POST',
      body: {
        action: 'save_email_template',
        id: editTpl.id,
        subject: editTpl.subject,
        html_body: editTpl.html_body,
        text_body: editTpl.text_body,
        is_active: editTpl.is_active,
      },
    });
    setBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(`Saved template "${editTpl.template_key}".`, 'success');
    if (res.data?.template) {
      setTemplates((prev) =>
        prev.map((t) => (t.id === res.data!.template.id ? res.data!.template : t))
      );
    }
  }

  return (
    <div className="space-y-6">
      <PageMeta title="Email & Templates — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <p className="text-xs font-medium text-blue-200">Outbound Mail & Notification Templates</p>
        <h1 className="mt-1 text-xl font-bold text-white">Email, SMTP & Templates</h1>
      </div>

      <div className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50/50 p-4 text-xs text-blue-950">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
        <p>
          <strong>Auth Email Notice:</strong> Sign-up verification and password-reset emails are sent by{' '}
          <strong>Supabase Auth</strong> using its own SMTP server and Auth templates configured in the Supabase dashboard.
          The SMTP settings below power PMJobsUK application notifications (applications, moderation, alerts, and privacy notices).
        </p>
      </div>

      {loading ? (
        <div className="h-48 animate-pulse rounded-lg border border-blue-200 bg-white" />
      ) : (
        <>
          {isAdmin && (
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="rounded-lg border border-blue-200 bg-white p-6 space-y-4 lg:col-span-2">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-bold text-blue-950">
                    <Mail className="h-4 w-4 text-teal-700" /> SMTP Relay & Daily Cap
                  </h2>
                  {passwordMasked && (
                    <span className="font-mono text-xs text-slate-500">Saved secret: {passwordMasked}</span>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 text-xs">
                  <FormField label="SMTP Host" required>
                    <input type="text" value={smtpForm.host} onChange={(e) => setSmtpForm({ ...smtpForm, host: e.target.value })} placeholder="smtp.eu.mailgun.org" className="w-full rounded border border-blue-200 px-3 py-1.5" />
                  </FormField>
                  <FormField label="SMTP Port" required>
                    <input type="number" value={smtpForm.port} onChange={(e) => setSmtpForm({ ...smtpForm, port: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
                  </FormField>
                  <FormField label="SMTP Username" required>
                    <input type="text" value={smtpForm.user} onChange={(e) => setSmtpForm({ ...smtpForm, user: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
                  </FormField>
                  <FormField label="SMTP Password (leave blank to keep existing)">
                    <input type="password" value={smtpForm.password} onChange={(e) => setSmtpForm({ ...smtpForm, password: e.target.value })} placeholder={passwordMasked || '••••••••'} className="w-full rounded border border-blue-200 px-3 py-1.5" />
                  </FormField>
                  <FormField label="From Name" required>
                    <input type="text" value={smtpForm.from_name} onChange={(e) => setSmtpForm({ ...smtpForm, from_name: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
                  </FormField>
                  <FormField label="From Address" required>
                    <input type="email" value={smtpForm.from_email} onChange={(e) => setSmtpForm({ ...smtpForm, from_email: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
                  </FormField>
                  <FormField label="Daily Outbound Email Limit">
                    <input type="number" min={1} value={smtpForm.daily_email_limit} onChange={(e) => setSmtpForm({ ...smtpForm, daily_email_limit: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
                  </FormField>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={saveSmtp}
                  className="inline-flex items-center gap-1.5 rounded bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" /> Save SMTP Settings
                </button>
              </div>

              <div className="rounded-lg border border-blue-200 bg-white p-6 space-y-4">
                <h2 className="text-sm font-bold text-blue-950">Send Test Email</h2>
                <p className="text-xs text-slate-600">
                  Save your SMTP credentials first, then send a verification email to confirm delivery.
                </p>
                <FormField label="Recipient Email">
                  <input type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} className="w-full rounded border border-blue-200 px-3 py-1.5 text-xs" />
                </FormField>
                <button
                  type="button"
                  disabled={busy || !testTo}
                  onClick={sendTest}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" /> Send Test Email
                </button>
              </div>
            </div>
          )}

          {/* Templates Editor */}
          <div className="grid gap-6 lg:grid-cols-4">
            <div className="rounded-lg border border-blue-200 bg-white p-3 space-y-1">
              <p className="px-2 py-1 text-xs font-bold text-blue-950">Application Templates</p>
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setSelectedKey(tpl.template_key);
                    setEditTpl(tpl);
                  }}
                  className={`flex w-full items-center justify-between rounded px-2.5 py-2 text-left text-xs ${
                    editTpl?.id === tpl.id
                      ? 'bg-blue-900 text-white font-semibold'
                      : 'text-slate-700 hover:bg-blue-50'
                  }`}
                >
                  <span className="truncate font-mono">{tpl.template_key}</span>
                  {!tpl.is_active && <StatusBadge label="Off" tone="neutral" />}
                </button>
              ))}
            </div>

            {editTpl && (
              <div className="rounded-lg border border-blue-200 bg-white p-6 space-y-4 lg:col-span-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-mono text-sm font-bold text-blue-950">{editTpl.template_key}</h2>
                    <p className="text-xs text-slate-500">
                      Available variables:{' '}
                      {(editTpl.variables || []).map((v) => `{{${v}}}`).join(', ') || 'None'}
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800">
                    <input
                      type="checkbox"
                      checked={editTpl.is_active}
                      onChange={(e) => setEditTpl({ ...editTpl, is_active: e.target.checked })}
                    />
                    Template active
                  </label>
                </div>

                <FormField label="Email Subject" required>
                  <input
                    type="text"
                    value={editTpl.subject}
                    onChange={(e) => setEditTpl({ ...editTpl, subject: e.target.value })}
                    className="w-full rounded border border-blue-200 px-3 py-1.5 text-xs"
                  />
                </FormField>

                <div className="grid gap-4 lg:grid-cols-2">
                  <FormField label="HTML Body">
                    <textarea
                      rows={10}
                      value={editTpl.html_body}
                      onChange={(e) => setEditTpl({ ...editTpl, html_body: e.target.value })}
                      className="w-full rounded border border-blue-200 px-3 py-2 font-mono text-[11px]"
                    />
                  </FormField>
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-slate-700">Sandboxed Live Preview</p>
                    <iframe
                      title="Email HTML preview"
                      sandbox=""
                      srcDoc={previewRender(editTpl.html_body, editTpl.variables || [])}
                      className="h-[228px] w-full rounded border border-blue-200 bg-white"
                    />
                  </div>
                </div>

                <FormField label="Plain-Text Fallback Body">
                  <textarea
                    rows={3}
                    value={editTpl.text_body}
                    onChange={(e) => setEditTpl({ ...editTpl, text_body: e.target.value })}
                    className="w-full rounded border border-blue-200 px-3 py-2 font-mono text-[11px]"
                  />
                </FormField>

                <button
                  type="button"
                  disabled={busy}
                  onClick={saveTemplate}
                  className="inline-flex items-center gap-1.5 rounded bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  <Save className="h-3.5 w-3.5" /> Save Template
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
