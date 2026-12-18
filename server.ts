import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { getSupabaseAdminClient, isSupabaseAdminConfigured } from './lib/supabase/admin';
import { buildRssXml } from './api/rss';
import { buildSitemapXml } from './api/sitemap';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'PMJobsUK',
      supabaseConfigured: isSupabaseAdminConfigured(),
      encryptionKeyConfigured: Boolean(process.env.ENCRYPTION_KEY),
    });
  });

  app.get('/rss.xml', async (req, res) => {
    try {
      const host = req.get('host');
      const siteUrl = process.env.VITE_SITE_URL || (host ? `${req.protocol}://${host}` : 'https://pmjobs.uk');
      const xml = await buildRssXml(siteUrl);
      res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
      res.status(200).send(xml);
    } catch {
      res.status(500).send('Unable to generate RSS feed.');
    }
  });

  app.get('/sitemap.xml', async (req, res) => {
    try {
      const host = req.get('host');
      const siteUrl = process.env.VITE_SITE_URL || (host ? `${req.protocol}://${host}` : 'https://pmjobs.uk');
      const xml = await buildSitemapXml(siteUrl);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.status(200).send(xml);
    } catch {
      res.status(500).send('Unable to generate sitemap.');
    }
  });

  app.get('/api/jobs', async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const region = String(req.query.region || 'all').trim();
    const jobType = String(req.query.jobType || 'all').trim();
    const remoteType = String(req.query.remoteType || 'all').trim();

    if (!isSupabaseAdminConfigured()) {
      res.json({ source: 'database', jobs: [] });
      return;
    }

    try {
      const supabase = getSupabaseAdminClient();
      let query = supabase
        .from('jobs')
        .select('*')
        .eq('is_active', true)
        .gt('expires_at', new Date().toISOString())
        .order('is_featured', { ascending: false })
        .order('posted_at', { ascending: false })
        .limit(50);

      if (region !== 'all') query = query.eq('region', region);
      if (jobType !== 'all') query = query.eq('job_type', jobType);
      if (remoteType !== 'all') query = query.eq('remote_type', remoteType);
      if (q) query = query.or(`title.ilike.%${q}%,company.ilike.%${q}%,description.ilike.%${q}%`);

      const { data, error } = await query;
      if (error) {
        res.status(500).json({ error: 'Unable to load jobs.' });
        return;
      }

      res.json({ source: 'database', jobs: data || [] });
    } catch {
      res.status(500).json({ error: 'Unable to load jobs.' });
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PMJobsUK server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start PMJobsUK server:', err);
  process.exit(1);
});
