import 'dotenv/config';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import {
  SEED_CERTIFICATIONS,
  SEED_EMAIL_TEMPLATES,
  SEED_INTERVIEW_QUESTIONS,
  SEED_JOB_SOURCES,
  SEED_KEYWORD_RULES,
  SEED_PAGES,
  SEED_SALARY_DATA,
  SEED_SAMPLE_JOBS,
  SEED_SETTINGS,
  makeJobDedupeHash,
} from './seed-data';

async function main() {
  console.log('Starting PMJobsUK database seed...');
  const supabase = getSupabaseAdminClient();

  const { error: certErr } = await supabase
    .from('certifications')
    .upsert(SEED_CERTIFICATIONS, { onConflict: 'slug' });
  if (certErr) throw new Error(`certifications seed failed: ${certErr.message}`);
  console.log(`Seeded ${SEED_CERTIFICATIONS.length} certifications.`);

  const { error: rulesErr } = await supabase
    .from('keyword_rules')
    .upsert(SEED_KEYWORD_RULES, { onConflict: 'rule_type,pattern' });
  if (rulesErr) throw new Error(`keyword_rules seed failed: ${rulesErr.message}`);
  console.log(`Seeded ${SEED_KEYWORD_RULES.length} keyword & UK location rules.`);

  const { error: salaryErr } = await supabase
    .from('salary_data')
    .upsert(SEED_SALARY_DATA, { onConflict: 'role_title,seniority,region,sector,employment_type' });
  if (salaryErr) throw new Error(`salary_data seed failed: ${salaryErr.message}`);
  console.log(`Seeded ${SEED_SALARY_DATA.length} UK salary benchmarks.`);

  const { error: iqErr } = await supabase
    .from('interview_questions')
    .upsert(SEED_INTERVIEW_QUESTIONS, { onConflict: 'slug' });
  if (iqErr) throw new Error(`interview_questions seed failed: ${iqErr.message}`);
  console.log(`Seeded ${SEED_INTERVIEW_QUESTIONS.length} interview questions.`);

  const { error: srcErr } = await supabase
    .from('job_sources')
    .upsert(SEED_JOB_SOURCES, { onConflict: 'slug' });
  if (srcErr) throw new Error(`job_sources seed failed: ${srcErr.message}`);
  console.log(`Seeded ${SEED_JOB_SOURCES.length} plug-and-play job sources.`);

  const { error: tplErr } = await supabase
    .from('email_templates')
    .upsert(SEED_EMAIL_TEMPLATES, { onConflict: 'template_key' });
  if (tplErr) throw new Error(`email_templates seed failed: ${tplErr.message}`);
  console.log(`Seeded ${SEED_EMAIL_TEMPLATES.length} email templates.`);

  const { error: settingsErr } = await supabase
    .from('settings')
    .upsert(SEED_SETTINGS, { onConflict: 'key', ignoreDuplicates: true });
  if (settingsErr) throw new Error(`settings seed failed: ${settingsErr.message}`);
  console.log(`Seeded ${SEED_SETTINGS.length} default settings.`);

  const { error: pagesErr } = await supabase
    .from('pages')
    .upsert(SEED_PAGES, { onConflict: 'slug', ignoreDuplicates: true });
  if (pagesErr) throw new Error(`pages seed failed: ${pagesErr.message}`);
  console.log(`Seeded ${SEED_PAGES.length} CMS pages.`);

  const sampleJobsWithHash = SEED_SAMPLE_JOBS.map((job) => ({
    ...job,
    dedupe_hash: makeJobDedupeHash(job.title, job.company, job.location),
    is_active: true,
  }));

  const { error: jobsErr } = await supabase
    .from('jobs')
    .upsert(sampleJobsWithHash, { onConflict: 'dedupe_hash' });
  if (jobsErr) throw new Error(`jobs seed failed: ${jobsErr.message}`);
  console.log(`Seeded ${sampleJobsWithHash.length} sample UK PM jobs.`);

  console.log('PMJobsUK seed completed successfully.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
