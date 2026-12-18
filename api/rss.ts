import { createClient } from '@supabase/supabase-js';

interface RssRequest {
  headers?: Record<string, string | string[] | undefined>;
}

interface RssResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { send: (body: string) => void };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function buildRssXml(siteUrl: string): Promise<string> {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || '';
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || '';
  const base = siteUrl.replace(/\/+$/, '');

  let itemsXml = '';

  if (supabaseUrl && anonKey) {
    const supabase = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const nowIso = new Date().toISOString();
    const { data } = await supabase
      .from('posts')
      .select('slug, title, excerpt, category, author_name, published_at, created_at')
      .eq('is_published', true)
      .or(`published_at.is.null,published_at.lte.${nowIso}`)
      .order('published_at', { ascending: false })
      .limit(40);

    const posts = (data || []).filter(
      (p) => !p.published_at || new Date(p.published_at).getTime() <= Date.now()
    );

    itemsXml = posts
      .map((p) => {
        const link = `${base}/blog/${encodeURIComponent(p.slug)}`;
        const pubDate = new Date(p.published_at || p.created_at).toUTCString();
        return `    <item>
      <title>${escapeXml(p.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${pubDate}</pubDate>
      <category>${escapeXml(p.category || 'Career Advice')}</category>
      <description>${escapeXml(p.excerpt || '')}</description>
    </item>`;
      })
      .join('\n');
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>PMJobsUK Career Blog</title>
    <link>${escapeXml(base)}/blog</link>
    <description>UK Project Management, Programme Management, PMO, and IR35 contracting guides.</description>
    <language>en-gb</language>
    <atom:link href="${escapeXml(base)}/rss.xml" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>`;
}

export default async function handler(req: RssRequest, res: RssResponse) {
  const hostHeader = req.headers?.['x-forwarded-host'] || req.headers?.host;
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
  const siteUrl = process.env.VITE_SITE_URL || (host ? `https://${host}` : 'https://pmjobs.uk');
  const xml = await buildRssXml(siteUrl);

  res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
  res.status(200).send(xml);
}
