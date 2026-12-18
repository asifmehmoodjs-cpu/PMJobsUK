import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Lock, Wrench } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { getSupabaseBrowserClient, isSupabaseClientConfigured } from '../../../lib/supabase/client';
import type { ToolRegistryItem } from '../../../lib/supabase/types';

interface ToolShortcodeEmbedProps {
  slug: string;
  toolsMap?: Record<string, ToolRegistryItem>;
}

export function ToolShortcodeEmbed({ slug, toolsMap }: ToolShortcodeEmbedProps) {
  const { user } = useAuth();
  const [tool, setTool] = useState<ToolRegistryItem | null>(toolsMap?.[slug] || null);
  const [loaded, setLoaded] = useState(Boolean(toolsMap));

  useEffect(() => {
    if (toolsMap) {
      setTool(toolsMap[slug] || null);
      setLoaded(true);
      return;
    }
    if (!isSupabaseClientConfigured()) {
      setLoaded(true);
      return;
    }
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('tools')
      .select('*')
      .eq('slug', slug)
      .eq('is_enabled', true)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) {
          setTool((data as ToolRegistryItem | null) || null);
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [slug, toolsMap]);

  if (!loaded || !tool || !tool.is_enabled) {
    return null;
  }

  const targetRoute = tool.route_path || `/tools/${tool.slug}`;
  const needsAuth = tool.requires_login && !user;

  return (
    <div className="my-5 rounded-lg border border-blue-200 bg-blue-50/50 p-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-700">
            <Wrench className="h-3.5 w-3.5 shrink-0" />
            <span>Interactive UK PM Tool</span>
            {needsAuth && (
              <span className="inline-flex items-center gap-1 rounded bg-blue-100 px-2 py-0.5 text-[11px] font-medium text-blue-900">
                <Lock className="h-3 w-3" />
                Candidate account required
              </span>
            )}
          </div>
          <h4 className="mt-1 text-base font-bold text-blue-950">{tool.name}</h4>
          {tool.description && (
            <p className="mt-1 text-xs leading-relaxed text-slate-600">{tool.description}</p>
          )}
        </div>
        <div className="shrink-0">
          {needsAuth ? (
            <Link
              to={`/login?next=${encodeURIComponent(targetRoute)}`}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              Sign in to open
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <Link
              to={targetRoute}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Open tool
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
