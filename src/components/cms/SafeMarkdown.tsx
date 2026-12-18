import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { ToolRegistryItem } from '../../../lib/supabase/types';
import { ToolShortcodeEmbed } from './ToolShortcodeEmbed';

interface SafeMarkdownProps {
  markdown: string;
  toolsMap?: Record<string, ToolRegistryItem>;
  className?: string;
}

export function sanitizeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  if (trimmed.startsWith('#')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function sanitizeImageSrc(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  // Matches: ![alt](url), [text](url), `code`, **bold**, *italic*
  const pattern = /(!\[([^\]]*)\]\(([^)]+)\)|\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(<Fragment key={`${keyPrefix}-t-${idx++}`}>{text.slice(lastIndex, match.index)}</Fragment>);
    }

    if (match[2] !== undefined && match[3] !== undefined) {
      const safeSrc = sanitizeImageSrc(match[3]);
      if (safeSrc) {
        tokens.push(
          <img
            key={`${keyPrefix}-img-${idx++}`}
            src={safeSrc}
            alt={match[2] || 'Article illustration'}
            loading="lazy"
            className="my-4 max-h-[460px] w-full rounded-lg border border-blue-100 object-cover"
          />
        );
      }
    } else if (match[4] !== undefined && match[5] !== undefined) {
      const safeHref = sanitizeHref(match[5]);
      if (safeHref) {
        if (safeHref.startsWith('/')) {
          tokens.push(
            <Link
              key={`${keyPrefix}-lnk-${idx++}`}
              to={safeHref}
              className="font-medium text-teal-700 underline underline-offset-2 hover:text-teal-800"
            >
              {match[4]}
            </Link>
          );
        } else {
          tokens.push(
            <a
              key={`${keyPrefix}-ext-${idx++}`}
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-teal-700 underline underline-offset-2 hover:text-teal-800"
            >
              {match[4]}
            </a>
          );
        }
      } else {
        tokens.push(<Fragment key={`${keyPrefix}-bad-${idx++}`}>{match[4]}</Fragment>);
      }
    } else if (match[6] !== undefined) {
      tokens.push(
        <code
          key={`${keyPrefix}-c-${idx++}`}
          className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-xs text-blue-950"
        >
          {match[6]}
        </code>
      );
    } else if (match[7] !== undefined) {
      tokens.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="font-semibold text-blue-950">
          {match[7]}
        </strong>
      );
    } else if (match[8] !== undefined) {
      tokens.push(
        <em key={`${keyPrefix}-i-${idx++}`} className="italic">
          {match[8]}
        </em>
      );
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(<Fragment key={`${keyPrefix}-end-${idx++}`}>{text.slice(lastIndex)}</Fragment>);
  }

  return tokens;
}

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.includes('|');
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|')) return false;
  const cells = trimmed
    .slice(1, trimmed.endsWith('|') ? -1 : undefined)
    .split('|')
    .map((c) => c.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function splitTableCells(line: string): string[] {
  const trimmed = line.trim();
  return trimmed
    .slice(1, trimmed.endsWith('|') ? -1 : undefined)
    .split('|')
    .map((c) => c.trim());
}

export function SafeMarkdown({ markdown, toolsMap, className = '' }: SafeMarkdownProps) {
  const lines = (markdown || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Tool shortcode {{tool:slug}}
    const shortcodeMatch = trimmed.match(/^\{\{tool:([a-z0-9-]+)\}\}$/i);
    if (shortcodeMatch) {
      blocks.push(
        <ToolShortcodeEmbed
          key={`tool-${i}-${shortcodeMatch[1]}`}
          slug={shortcodeMatch[1].toLowerCase()}
          toolsMap={toolsMap}
        />
      );
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre
          key={`pre-${i}`}
          className="my-4 overflow-x-auto rounded-lg border border-blue-200 bg-blue-950 p-4 font-mono text-xs leading-relaxed text-blue-50"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="my-6 border-blue-100" />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2], `h-${i}`);
      if (level === 1) {
        blocks.push(
          <h1 key={`h1-${i}`} className="mt-6 mb-3 text-2xl font-bold text-blue-950 sm:text-3xl">
            {content}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2 key={`h2-${i}`} className="mt-7 mb-2.5 text-xl font-bold text-blue-950">
            {content}
          </h2>
        );
      } else if (level === 3) {
        blocks.push(
          <h3 key={`h3-${i}`} className="mt-5 mb-2 text-base font-bold text-blue-900">
            {content}
          </h3>
        );
      } else {
        blocks.push(
          <h4 key={`h4-${i}`} className="mt-4 mb-1.5 text-sm font-bold text-blue-900">
            {content}
          </h4>
        );
      }
      i++;
      continue;
    }

    // Markdown table
    if (isTableRow(trimmed) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableCells(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(splitTableCells(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-5 overflow-x-auto rounded-lg border border-blue-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-blue-50/70 text-blue-950">
              <tr>
                {headers.map((h, ci) => (
                  <th key={ci} className="border-b border-blue-200 px-3.5 py-2.5 font-semibold">
                    {renderInline(h, `th-${i}-${ci}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-blue-100 bg-white">
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-3.5 py-2.5 text-slate-700">
                      {renderInline(row[ci] || '', `td-${i}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="my-4 rounded-r-md border border-blue-200 bg-blue-50/40 px-4 py-3 text-sm italic text-slate-700"
        >
          {renderInline(quoteLines.join(' '), `bq-${i}`)}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-3 list-disc space-y-1.5 pl-6 text-sm leading-relaxed text-slate-700">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ul-${i}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-3 list-decimal space-y-1.5 pl-6 text-sm leading-relaxed text-slate-700">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ol-${i}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (stop on special blocks)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        cur.startsWith('#') ||
        cur.startsWith('```') ||
        cur.startsWith('>') ||
        /^[-*]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        /^(-{3,}|\*{3,})$/.test(cur) ||
        /^\{\{tool:[a-z0-9-]+\}\}$/i.test(cur) ||
        (isTableRow(cur) && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }

    const joined = paraLines.join(' ');
    // Support inline image on its own paragraph without awkward <p> wrapping if it's purely an image
    const standaloneImg = joined.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (standaloneImg) {
      const safeSrc = sanitizeImageSrc(standaloneImg[2]);
      if (safeSrc) {
        blocks.push(
          <figure key={`fig-${i}`} className="my-5">
            <img
              src={safeSrc}
              alt={standaloneImg[1] || 'Illustration'}
              loading="lazy"
              className="max-h-[480px] w-full rounded-lg border border-blue-100 object-cover"
            />
            {standaloneImg[1] && (
              <figcaption className="mt-1.5 text-center text-xs text-slate-500">{standaloneImg[1]}</figcaption>
            )}
          </figure>
        );
      }
    } else {
      blocks.push(
        <p key={`p-${i}`} className="my-3 text-sm leading-relaxed text-slate-700">
          {renderInline(joined, `p-${i}`)}
        </p>
      );
    }
  }

  return <div className={`space-y-1 ${className}`}>{blocks}</div>;
}
