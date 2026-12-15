import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { decryptSecret, encryptSecret, maskSecret } from './lib/crypto';
import { getSupabaseAdminClient, isSupabaseAdminConfigured } from './lib/supabase/admin';
import {
  SEED_CERTIFICATIONS,
  SEED_INTERVIEW_QUESTIONS,
  SEED_JOB_SOURCES,
  SEED_KEYWORD_RULES,
  SEED_SALARY_DATA,
  SEED_SAMPLE_JOBS,
} from './scripts/seed-data';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const SCHEMA_TABLES = [
  { name: 'profiles', category: 'Identity & RBAC', rls: 'Own row R/W; role escalation blocked by trigger; admin staff read' },
  { name: 'cvs', category: 'CV Optimiser', rls: 'Own user_id R/W; binaries stored in private Storage bucket' },
  { name: 'cv_analyses', category: 'CV Optimiser', rls: 'Own user_id R/W; monthly usage tracked on profiles' },
  { name: 'jobs', category: 'Job Board', rls: 'Public read when is_active = true; admin/editor write' },
  { name: 'job_sources', category: 'Ingestion APIs', rls: 'Admin staff read; full admin write' },
  { name: 'api_credentials', category: 'Secrets', rls: 'RLS enabled, ZERO browser policies (service_role only)' },
  { name: 'fetch_runs', category: 'Ingestion APIs', rls: 'Admin staff read; cron/service_role write' },
  { name: 'fetch_logs', category: 'Ingestion APIs', rls: 'Admin staff read; cron/service_role write' },
  { name: 'keyword_rules', category: 'Filtering', rls: 'Admin staff read; content/full admin write' },
  { name: 'saved_jobs', category: 'Candidate Tracker', rls: 'Own user_id R/W only' },
  { name: 'applications', category: 'Candidate Tracker', rls: 'Own user_id R/W only' },
  { name: 'job_alerts', category: 'Alerts', rls: 'Own user_id R/W; unique unsubscribe token' },
  { name: 'alert_logs', category: 'Alerts', rls: 'Own user_id read; service_role write' },
  { name: 'certifications', category: 'Toolkit', rls: 'Public read when active; content admin write' },
  { name: 'user_certifications', category: 'Toolkit', rls: 'Own user_id R/W only' },
  { name: 'salary_data', category: 'Toolkit', rls: 'Public read; content admin write' },
  { name: 'interview_questions', category: 'Toolkit', rls: 'Public read when active; content admin write' },
  { name: 'email_templates', category: 'Communications', rls: 'Admin staff read; content admin write' },
  { name: 'settings', category: 'Secrets & Config', rls: 'RLS enabled, ZERO browser policies (service_role only)' },
  { name: 'pages', category: 'CMS', rls: 'Public read when published; content admin write' },
  { name: 'posts', category: 'CMS', rls: 'Public read when published; content admin write' },
  { name: 'admin_logs', category: 'Audit', rls: 'Admin staff read; server-side immutable insert' },
  { name: 'reported_jobs', category: 'Moderation', rls: 'Authenticated insert; admin staff read/update' },
];

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Baseline security headers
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
      step: 1,
      supabaseConfigured: isSupabaseAdminConfigured(),
      encryptionKeyConfigured: Boolean(process.env.ENCRYPTION_KEY),
    });
  });

  app.get('/api/foundation/summary', async (_req, res) => {
    const envChecks = [
      {
        name: 'NEXT_PUBLIC_SUPABASE_URL / VITE_SUPABASE_URL',
        present: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL),
        scope: 'Public',
      },
      {
        name: 'NEXT_PUBLIC_SUPABASE_ANON_KEY / VITE_SUPABASE_ANON_KEY',
        present: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY),
        scope: 'Public (RLS-bound)',
      },
      {
        name: 'SUPABASE_SERVICE_ROLE_KEY',
        present: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
        scope: 'Server-only',
      },
      {
        name: 'ENCRYPTION_KEY',
        present: Boolean(process.env.ENCRYPTION_KEY),
        scope: 'Server-only (AES-256-GCM)',
      },
      {
        name: 'CRON_SECRET',
        present: Boolean(process.env.CRON_SECRET),
        scope: 'Server-only (GitHub Actions)',
      },
      {
        name: 'NEXT_PUBLIC_SITE_URL / APP_URL',
        present: Boolean(process.env.NEXT_PUBLIC_SITE_URL || process.env.VITE_SITE_URL || process.env.APP_URL),
        scope: 'Public URL',
      },
    ];

    let dbHealth: Record<string, unknown> | null = null;
    if (isSupabaseAdminConfigured()) {
      try {
        const supabase = getSupabaseAdminClient();
        const { data } = await supabase.rpc('get_database_health');
        if (data) dbHealth = data as Record<string, unknown>;
      } catch {
        dbHealth = null;
      }
    }

    res.json({
      tables: SCHEMA_TABLES,
      envChecks,
      supabaseConnected: isSupabaseAdminConfigured(),
      dbHealth,
      seedCounts: {
        certifications: SEED_CERTIFICATIONS.length,
        interviewQuestions: SEED_INTERVIEW_QUESTIONS.length,
        keywordRules: SEED_KEYWORD_RULES.length,
        salaryBenchmarks: SEED_SALARY_DATA.length,
        jobSources: SEED_JOB_SOURCES.length,
        sampleJobs: SEED_SAMPLE_JOBS.length,
      },
    });
  });

  app.post('/api/foundation/crypto-test', (req, res) => {
    const schema = z.object({
      sampleSecret: z.string().min(4).max(256),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a sample key between 4 and 256 characters.' });
      return;
    }

    const configuredKey = process.env.ENCRYPTION_KEY?.trim();
    const keyToUse = configuredKey || crypto.randomBytes(32).toString('hex');

    try {
      const encrypted = encryptSecret(parsed.data.sampleSecret, keyToUse);
      const decrypted = decryptSecret(encrypted, keyToUse);
      const masked = maskSecret(parsed.data.sampleSecret);

      res.json({
        masked,
        encryptedPreview: `${encrypted.slice(0, 26)}...`,
        roundTripVerified: decrypted === parsed.data.sampleSecret,
        algorithm: 'AES-256-GCM',
        keySource: configuredKey ? 'ENCRYPTION_KEY env var' : 'ephemeral 256-bit verification key',
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Encryption verification failed.',
      });
    }
  });

  app.get('/api/jobs', async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const region = String(req.query.region || 'all').trim();
    const jobType = String(req.query.jobType || 'all').trim();
    const remoteType = String(req.query.remoteType || 'all').trim();

    if (isSupabaseAdminConfigured()) {
      try {
        const supabase = getSupabaseAdminClient();
        let query = supabase
          .from('jobs')
          .select('*')
          .eq('is_active', true)
          .order('is_featured', { ascending: false })
          .order('posted_at', { ascending: false })
          .limit(50);

        if (region !== 'all') query = query.eq('region', region);
        if (jobType !== 'all') query = query.eq('job_type', jobType);
        if (remoteType !== 'all') query = query.eq('remote_type', remoteType);
        if (q) query = query.or(`title.ilike.%${q}%,company.ilike.%${q}%,description.ilike.%${q}%`);

        const { data, error } = await query;
        if (!error && data && data.length > 0) {
          res.json({ source: 'supabase', jobs: data });
          return;
        }
      } catch {
        // Fall back to local seeded dataset if migrations have not been run yet
      }
    }

    const filtered = SEED_SAMPLE_JOBS.filter((job) => {
      if (region !== 'all' && job.region !== region) return false;
      if (jobType !== 'all' && job.job_type !== jobType) return false;
      if (remoteType !== 'all' && job.remote_type !== remoteType) return false;
      if (q) {
        const hay = `${job.title} ${job.company} ${job.location} ${job.sector} ${job.methodology_tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    res.json({ source: 'seed_preview', jobs: filtered });
  });

  app.get('/api/toolkit/seed', (_req, res) => {
    res.json({
      salaryData: SEED_SALARY_DATA,
      certifications: SEED_CERTIFICATIONS,
      interviewQuestions: SEED_INTERVIEW_QUESTIONS,
      keywordRules: SEED_KEYWORD_RULES,
      jobSources: SEED_JOB_SOURCES,
    });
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
