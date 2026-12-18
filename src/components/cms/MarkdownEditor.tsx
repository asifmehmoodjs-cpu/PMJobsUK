import { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Eye,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Table,
  Wrench,
} from 'lucide-react';
import { getSupabaseBrowserClient, isSupabaseClientConfigured } from '../../../lib/supabase/client';
import type { ToolRegistryItem } from '../../../lib/supabase/types';
import { MediaPickerModal } from './MediaPickerModal';
import { SafeMarkdown } from './SafeMarkdown';

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
}

export function MarkdownEditor({
  value,
  onChange,
  rows = 14,
  placeholder = 'Write Markdown here... Use {{tool:salary-checker}} to embed an interactive career tool.',
}: MarkdownEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [mode, setMode] = useState<'write' | 'split' | 'preview'>('write');
  const [mediaOpen, setMediaOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [tools, setTools] = useState<ToolRegistryItem[]>([]);

  useEffect(() => {
    if (!isSupabaseClientConfigured()) return;
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('tools')
      .select('*')
      .eq('is_enabled', true)
      .order('sort_order', { ascending: true })
      .then(({ data }) => {
        setTools((data as ToolRegistryItem[]) || []);
      });
  }, []);

  const toolsMap = tools.reduce<Record<string, ToolRegistryItem>>((acc, t) => {
    acc[t.slug] = t;
    return acc;
  }, {});

  function insertSnippet(before: string, after = '', fallbackText = '') {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${before}${fallbackText}${after}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallbackText;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + before.length + selected.length;
      el.setSelectionRange(cursor, cursor);
    });
  }

  return (
    <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200 bg-blue-50/60 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            title="Heading 2"
            onClick={() => insertSnippet('\n## ', '', 'Section heading')}
            className="rounded p-1.5 text-blue-900 hover:bg-blue-100"
          >
            <Heading2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Heading 3"
            onClick={() => insertSnippet('\n### ', '', 'Subheading')}
            className="rounded p-1.5 text-blue-900 hover:bg-blue-100"
          >
            <Heading3 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Bold"
            onClick={() => insertSnippet('**', '**', 'bold text')}
            className="rounded p-1.5 text-blue-900 hover:bg-blue-100"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Italic"
            onClick={() => insertSnippet('*', '*', 'italic text')}
            className="rounded p-1.5 text-blue-900 hover:bg-blue-100"
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Bullet list"
            onClick={() => insertSnippet('\n- ', '', 'List item')}
            className="rounded p-1.5 text-blue-900 hover:bg-blue-100"
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Numbered list"
            onClick={() => insertSnippet('\n1. ', '', 'Step one')}
            className="rounded p-1.5 text-blue-900 hover:bg-blue-100"
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Quote"
            onClick={() => insertSnippet('\n> ', '', 'Key takeaway')}
            className="rounded p-1.5 text-blue-900 hover:bg-blue-100"
          >
            <Quote className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Link"
            onClick={() => insertSnippet('[', '](/jobs)', 'Browse UK PM Jobs')}
            className="rounded p-1.5 text-blue-900 hover:bg-blue-100"
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Table"
            onClick={() =>
              insertSnippet(
                '\n| Role | Typical UK Range |\n| --- | --- |\n| Project Manager | £55,000 – £72,000 |\n',
                '',
                ''
              )
            }
            className="rounded p-1.5 text-blue-900 hover:bg-blue-100"
          >
            <Table className="h-3.5 w-3.5" />
          </button>

          <span className="mx-1 h-4 w-px bg-blue-200" />

          <button
            type="button"
            onClick={() => setMediaOpen(true)}
            className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-2 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-50"
          >
            <ImageIcon className="h-3 w-3 text-teal-700" />
            Insert Image
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setToolsOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-2 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-50"
            >
              <Wrench className="h-3 w-3 text-teal-700" />
              Insert Tool
            </button>
            {toolsOpen && (
              <div className="absolute left-0 z-20 mt-1 w-64 rounded-md border border-blue-200 bg-white p-1.5 shadow-lg">
                <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Embed enabled tool
                </p>
                {tools.length === 0 ? (
                  <p className="px-2 py-2 text-xs text-slate-500">No enabled tools found.</p>
                ) : (
                  <div className="max-h-48 overflow-y-auto">
                    {tools.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          insertSnippet(`\n{{tool:${t.slug}}}\n`);
                          setToolsOpen(false);
                        }}
                        className="flex w-full flex-col rounded px-2 py-1.5 text-left hover:bg-blue-50"
                      >
                        <span className="text-xs font-semibold text-blue-950">{t.name}</span>
                        <span className="font-mono text-[10px] text-teal-700">{`{{tool:${t.slug}}}`}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Mode toggle */}
        <div className="inline-flex overflow-hidden rounded-md border border-blue-200 bg-white text-[11px] font-semibold">
          {(['write', 'split', 'preview'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`px-2.5 py-1 capitalize ${
                mode === m ? 'bg-blue-900 text-white' : 'text-blue-900 hover:bg-blue-50'
              }`}
            >
              {m === 'preview' ? (
                <span className="inline-flex items-center gap-1">
                  <Eye className="h-3 w-3" />
                  Preview
                </span>
              ) : (
                m
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className={mode === 'split' ? 'grid grid-cols-1 divide-y divide-blue-100 lg:grid-cols-2 lg:divide-x lg:divide-y-0' : ''}>
        {mode !== 'preview' && (
          <textarea
            ref={textareaRef}
            rows={rows}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="w-full resize-y border-0 bg-white p-4 font-mono text-xs leading-relaxed text-slate-900 focus:outline-none"
          />
        )}
        {mode !== 'write' && (
          <div className="max-h-[420px] overflow-y-auto bg-blue-50/15 p-4">
            {value.trim() ? (
              <SafeMarkdown markdown={value} toolsMap={toolsMap} />
            ) : (
              <p className="text-xs italic text-slate-400">Preview appears here as you type...</p>
            )}
          </div>
        )}
      </div>

      <MediaPickerModal
        open={mediaOpen}
        onClose={() => setMediaOpen(false)}
        onSelect={(asset) => {
          const alt = asset.alt_text || asset.file_name.replace(/\.[^.]+$/, '');
          insertSnippet(`\n![${alt}](${asset.public_url})\n`);
        }}
      />
    </div>
  );
}
