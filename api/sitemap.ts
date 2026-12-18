import { createClient } from '@supabase/supabase-js';

interface SitemapRequest {
  headers?: Record<string, string | string[] | undefined>;
}

interface SitemapResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { send: (body: string) => void };
}

interface UrlEntry {
  loc: string;
  lastmod?: string;
  changefreq?: 'hourly' | 'daily' | 'weekly' | 'monthly';
  priority?: string;
}

const RESERVED_PAGE_SLUGS = new Set([
  'admin',
  'dashboard',
  'employer',
  'employers',
  'jobs',
  'blog',
  'tools',
  'login',
  'register',
  'api',
  'onboarding',
  'forgot-password',
  'reset-password',
  'alert-unsubscribe',
]);

const PROGRAMMATIC_ROLE_CITY_HUBS = [
  ['project-manager', 'london'],
  ['project-manager', 'manchester'],
  ['project-manager', 'birmingham'],
  ['project-manager', 'edinburgh'],
  ['project-manager', 'bristol'],
  ['programme-manager', 'london'],
  ['programme-manager', 'manchester'],
  ['delivery-manager', 'london'],
  ['delivery-manager', 'uk-remote'],
  ['pmo-analyst', 'london'],
  ['scrum-master', 'london'],
];

const PROGRAMMATIC_SALARY_CITIES = [
  'london',
  'manchester',
  'birmingham',
  'edinburgh',
  'bristol',
  'leeds',
  'glasgow',
  'cardiff',
  'belfast',
  'uk-remote',
];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function buildSitemapXml(siteUrl: string): Promise<string> {
  const base = siteUrl.replace(/\/+$/, '');
  const supabaseUrl = process.env.VITE_SUPABASE_URL || '';
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || '';

  const entries: UrlEntry[] = [
    { loc: `${base}/`, changefreq: 'hourly', priority: '1.0' },
    { loc: `${base}/jobs`, changefreq: 'hourly', priority: '0.9' },
    { loc: `${base}/tools`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${base}/blog`, changefreq: 'daily', priority: '0.8' },
  ];

  for (const [role, city] of PROGRAMMATIC_ROLE_CITY_HUBS) {
    entries.push({
      loc: `${base}/jobs/${encodeURIComponent(role)}/${encodeURIComponent(city)}`,
      changefreq: 'daily',
      priority: '0.7',
    });
  }

  for (const city of PROGRAMMATIC_SALARY_CITIES) {
    entries.push({
      loc: `${base}/project-manager-salary/${encodeURIComponent(city)}`,
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  if (supabaseUrl && anonKey) {
    const supabase = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const nowIso = new Date().toISOString();

    const [jobsRes, pagesRes, postsRes, toolsRes, certsRes] = await Promise.all([
      supabase
        .from('jobs')
        .select('slug, updated_at, posted_at')
        .eq('is_active', true)
        .eq('posting_status', 'published')
        .gt('expires_at', nowIso)
        .order('posted_at', { ascending: false })
        .limit(1000),
      supabase
        .from('pages')
        .select('slug, updated_at')
        .eq('is_published', true)
        .eq('noindex', false)
        .limit(200),
      supabase
        .from('posts')
        .select('slug, updated_at, published_at')
        .eq('is_published', true)
        .or(`published_at.is.null,published_at.lte.${nowIso}`)
        .order('published_at', { ascending: false })
        .limit(500),
      supabase
        .from('tools')
        .select('slug')
        .eq('is_enabled', true)
        .in('audience', ['public', 'both']),
      supabase
        .from('certifications')
        .select('slug')
        .eq('is_active', true)
        .limit(100),
    ]);

    for (const j of jobsRes.data || []) {
      entries.push({
        loc: `${base}/jobs/${encodeURIComponent(j.slug)}`,
        lastmod: new Date(j.updated_at || j.posted_at).toISOString(),
        changefreq: 'daily',
        priority: '0.8',
      });
    }

    for (const p of pagesRes.data || []) {
      const slug = String(p.slug || '').toLowerCase();
      if (!slug || RESERVED_PAGE_SLUGS.has(slug)) continue;
      entries.push({
        loc: `${base}/p/${encodeURIComponent(slug)}`,
        lastmod: p.updated_at ? new Date(p.updated_at).toISOString() : undefined,
        changefreq: 'weekly',
        priority: '0.7',
      });
    }

    for (const post of postsRes.data || []) {
      if (post.published_at && new Date(post.published_at).getTime() > Date.now()) continue;
      entries.push({
        loc: `${base}/blog/${encodeURIComponent(post.slug)}`,
        lastmod: post.updated_at ? new Date(post.updated_at).toISOString() : undefined,
        changefreq: 'weekly',
        priority: '0.7',
      });
    }

    for (const t of toolsRes.data || []) {
      entries.push({
        loc: `${base}/tools/${encodeURIComponent(t.slug)}`,
        changefreq: 'weekly',
        priority: '0.7',
      });
    }

    for (const c of certsRes.data || []) {
      entries.push({
        loc: `${base}/pm-certifications/${encodeURIComponent(c.slug)}`,
        changefreq: 'monthly',
        priority: '0.7',
      });
    }
  }

  const urlsXml = entries
    .map((item) => {
      const lines = [`  <url>`, `    <loc>${escapeXml(item.loc)}</loc>`];
      if (item.lastmod) lines.push(`    <lastmod>${escapeXml(item.lastmod)}</lastmod>`);
      if (item.changefreq) lines.push(`    <changefreq>${item.changefreq}</changefreq>`);
      if (item.priority) lines.push(`    <priority>${item.priority}</priority>`);
      lines.push(`  </url>`);
      return lines.join('\n');
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlsXml}
</urlset>`;
}

export default async function handler(req: SitemapRequest, res: SitemapResponse) {
  const hostHeader = req.headers?.['x-forwarded-host'] || req.headers?.host;
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
  const siteUrl = process.env.VITE_SITE_URL || (host ? `https://${host}` : 'https://pmjobs.uk');
  const xml = await buildSitemapXml(siteUrl);

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=900');
  res.status(200).send(xml);
}
