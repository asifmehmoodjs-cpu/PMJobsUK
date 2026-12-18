import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { PageMeta } from '../components/PageMeta';
import { callEdgeFunction } from '../../lib/supabase/client';

export function AlertUnsubscribePage() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();

  const [state, setState] = useState<'loading' | 'success' | 'error'>(token ? 'loading' : 'error');
  const [alertName, setAlertName] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>(
    token ? '' : 'This unsubscribe link is missing its security token.'
  );

  useEffect(() => {
    if (!token) {
      setState('error');
      setErrorMsg('This unsubscribe link is missing its security token.');
      return;
    }

    let cancelled = false;
    setState('loading');

    callEdgeFunction<{ ok: boolean; alertName?: string; unsubscribed?: boolean }>('alert-unsubscribe', {
      method: 'POST',
      skipAuth: true,
      body: { token },
    }).then((res) => {
      if (cancelled) return;
      if (res.error || !res.data?.ok) {
        setState('error');
        setErrorMsg(res.error || 'We could not find an active job alert for this unsubscribe link.');
        return;
      }
      setAlertName(res.data.alertName || '');
      setState('success');
    });

    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 items-center px-6 py-12">
      <PageMeta title="Unsubscribe from Job Alert — PMJobsUK" noindex />

      <div className="w-full overflow-hidden rounded-lg border border-blue-200 bg-white">
        <div className="bg-blue-900 px-6 py-5 text-white">
          <p className="text-xs font-medium text-blue-200">PMJobsUK Job Alerts</p>
          <h1 className="mt-1 text-xl font-bold text-white">
            {state === 'loading'
              ? 'Updating Alert Preferences'
              : state === 'success'
              ? 'Unsubscribed Successfully'
              : 'Unable to Unsubscribe'}
          </h1>
        </div>

        <div className="p-6 text-sm text-slate-700">
          {state === 'loading' && (
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <Loader2 className="h-5 w-5 animate-spin text-blue-900" />
              <span>Deactivating your email alert subscription...</span>
            </div>
          )}

          {state === 'success' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
                <p className="text-xs leading-relaxed text-slate-700">
                  {alertName
                    ? `You have been unsubscribed from "${alertName}". `
                    : 'Your job alert subscription has been deactivated. '}
                  You can resume, edit, or create new alerts anytime in your Candidate Dashboard.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  to="/jobs"
                  className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
                >
                  Browse UK PM Jobs
                </Link>
                <Link
                  to="/dashboard/alerts"
                  className="rounded-md border border-blue-200 px-4 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
                >
                  Manage my alerts
                </Link>
              </div>
            </div>
          )}

          {state === 'error' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
                <p className="text-xs leading-relaxed text-red-800">{errorMsg}</p>
              </div>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  to="/dashboard/alerts"
                  className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
                >
                  Sign in to manage alerts
                </Link>
                <Link
                  to="/jobs"
                  className="rounded-md border border-blue-200 px-4 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
                >
                  Back to UK Job Board
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
