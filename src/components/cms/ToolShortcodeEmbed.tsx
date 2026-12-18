import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Lock, Wrench } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { ToolRenderer } from '../tools/ToolRenderer';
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
  const needsAuth = (tool.requires_login || tool.audience === 'candidate') && !user;

  return (
    <div className="my-6 overflow-hidden rounded-lg border border-blue-200 bg-blue-50/30">
      <div className="flex flex-col justify-between gap-3 border-b border-blue-200 bg-white px-5 py-4 sm:flex-row sm:items-center">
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
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{tool.description}</p>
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
              to={`/tools/${tool.slug}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-white px-3.5 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
            >
              Open full-page view
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </div>

      {!needsAuth && (
        <div className="p-4 sm:p-5">
          <ToolRenderer slug={tool.slug} />
        </div>
      )}
    </div>
  );
}
