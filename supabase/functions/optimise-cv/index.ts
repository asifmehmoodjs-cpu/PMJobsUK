import { z } from 'https://esm.sh/zod@3.24.2';
import {
  buildCorsHeaders,
  handleCorsPreflight,
  HttpError,
  jsonResponse,
  requireAuthenticatedCaller,
} from '../_shared/auth.ts';
import {
  callOpenAiJson,
  checkAndIncrementMonthlyAiUsage,
  loadAiToolkitConfig,
} from '../_shared/ai-service.ts';

const ScorecardSchema = z.object({
  overall_score: z.number().int().min(0).max(100),
  sub_scores: z.object({
    keywords: z.number().int().min(0).max(100),
    formatting: z.number().int().min(0).max(100),
    pm_impact: z.number().int().min(0).max(100),
    structure: z.number().int().min(0).max(100),
  }),
  missing_keywords: z.array(z.string().max(80)).max(25),
  missing_certifications: z.array(z.string().max(120)).max(15),
  quantified_check: z.object({
    quantified_bullets: z.number().int().min(0).max(200),
    total_bullets: z.number().int().min(0).max(200),
    assessment: z.string().max(400),
  }),
  rewritten_summary: z.string().max(1500),
  improved_bullets: z
    .array(
      z.object({
        original: z.string().max(500),
        rewritten: z.string().max(600),
        rationale: z.string().max(300),
      })
    )
    .max(8),
  formatting_warnings: z.array(z.string().max(240)).max(12),
  verification_flags: z.array(z.string().max(240)).max(12),
});

const CoverLetterSchema = z.object({
  subject_line: z.string().max(180),
  letter_markdown: z.string().max(6000),
  verification_flags: z.array(z.string().max(240)).max(10),
});

const StarSchema = z.object({
  situation: z.string().max(1200),
  task: z.string().max(1000),
  action: z.string().max(1800),
  result: z.string().max(1200),
  coaching_notes: z.array(z.string().max(240)).max(6),
  verification_flags: z.array(z.string().max(240)).max(8),
});

const ActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('optimise'),
    cvId: z.string().uuid().optional(),
    cvText: z.string().max(35000).optional(),
    jobId: z.string().uuid().optional(),
    jobTitleTarget: z.string().trim().max(160).optional().default(''),
    jobDescriptionTarget: z.string().trim().max(8000).optional().default(''),
  }),
  z.object({
    action: z.literal('cover_letter'),
    cvId: z.string().uuid().optional(),
    jobId: z.string().uuid().optional(),
    targetTitle: z.string().trim().min(2).max(160),
    companyName: z.string().trim().min(2).max(160),
    jobDescription: z.string().trim().max(8000).default(''),
    tone: z.enum(['formal', 'consultative', 'concise']).default('consultative'),
  }),
  z.object({
    action: z.literal('star_answer'),
    cvId: z.string().uuid().optional(),
    question: z.string().trim().min(5).max(500),
    competency: z.string().trim().max(100).default('Stakeholder & Delivery'),
    contextNotes: z.string().trim().max(3000).default(''),
  }),
]);

const UK_PM_KEYWORDS = [
  'RAID',
  'Stakeholder Management',
  'Governance',
  'Benefits Realisation',
  'Business Case',
  'Budgeting',
  'Forecasting',
  'Risk Management',
  'Change Control',
  'Critical Path',
  'Cutover',
  'UAT',
  'PMO',
  'Procurement',
  'Vendor Management',
  'Agile',
  'Scrum',
  'Delivery',
  'Roadmap',
];

const UK_PM_CERTS = [
  'PRINCE2 Practitioner',
  'APM PMQ',
  'MSP Practitioner',
  'AgilePM',
  'PMP',
  'PSM I',
];

function buildDeterministicScorecard(
  cvText: string,
  parsedSummary: string,
  jobTitle: string,
  jobDesc: string
): z.infer<typeof ScorecardSchema> {
  const lowerCv = cvText.toLowerCase();
  const targetPool = `${jobTitle} ${jobDesc}`.trim();
  const relevantKeywords = targetPool
    ? UK_PM_KEYWORDS.filter((k) => targetPool.toLowerCase().includes(k.toLowerCase()))
    : UK_PM_KEYWORDS.slice(0, 12);

  const keywordPool = relevantKeywords.length >= 4 ? relevantKeywords : UK_PM_KEYWORDS.slice(0, 12);
  const missingKeywords = keywordPool.filter((k) => !lowerCv.includes(k.toLowerCase())).slice(0, 10);
  const matchedKeywords = keywordPool.length - missingKeywords.length;
  const keywordScore = Math.min(96, Math.max(35, Math.round((matchedKeywords / keywordPool.length) * 95)));

  const missingCerts = UK_PM_CERTS.filter((c) => {
    const short = c.split(' ')[0].toLowerCase();
    return !lowerCv.includes(short) && (!targetPool || targetPool.toLowerCase().includes(short));
  }).slice(0, 5);

  const lines = cvText.split('\n').map((l) => l.trim()).filter(Boolean);
  const bulletLines = lines.filter((l) => /^[•\-*]/.test(l) || /\b(led|delivered|managed|reduced|saved|launched)\b/i.test(l));
  const totalBullets = Math.max(1, Math.min(bulletLines.length, 40));
  const quantifiedBullets = bulletLines.filter((l) => /(£|\$|%|\d+k|\d+m|\b\d+\s*(weeks?|months?|days?|people|stakeholders)\b)/i.test(l)).length;
  const impactScore = Math.min(95, Math.max(38, Math.round((quantifiedBullets / totalBullets) * 80) + 25));

  const hasSummary = /\b(summary|profile|overview)\b/i.test(cvText);
  const hasExp = /\b(experience|employment|career)\b/i.test(cvText);
  const hasEdu = /\b(education|qualifications|certifications)\b/i.test(cvText);
  const structureScore = 50 + (hasSummary ? 15 : 0) + (hasExp ? 20 : 0) + (hasEdu ? 15 : 0);

  const warnings: string[] = [];
  if (cvText.length < 900) warnings.push('CV extracted text is concise — expand delivery scope, budgets, and team sizes.');
  if (cvText.length > 18000) warnings.push('CV appears lengthy; UK employers typically prefer 2–3 pages.');
  if (!/\b(£|gbp)\b/i.test(cvText)) warnings.push('Include GBP (£) budget or commercial value figures to highlight seniority.');
  if (!hasSummary) warnings.push('Add a clear 3–4 line Professional Summary at the top.');
  const formattingScore = Math.max(55, 95 - warnings.length * 10);

  const overall = Math.round((keywordScore + formattingScore + impactScore + structureScore) / 4);

  const sampleOriginals = bulletLines.slice(0, 5);
  const improvedBullets = (sampleOriginals.length > 0
    ? sampleOriginals
    : ['Managed project delivery and stakeholder updates across cross-functional teams.']
  ).map((orig) => ({
    original: orig.replace(/^[•\-*\s]+/, '').slice(0, 450),
    rewritten: `Led end-to-end delivery of [insert programme/workstream name], managing a [£X] budget and [N] cross-functional stakeholders while maintaining RAID governance and on-time milestone delivery.`,
    rationale: 'Strengthen with a UK-style action verb, measurable £ budget/scale, and governance outcome.',
  }));

  const summaryBase =
    parsedSummary.trim() ||
    'Results-focused UK Project Delivery professional experienced in governance, stakeholder alignment, RAID management, and cross-functional delivery.';

  return {
    overall_score: overall,
    sub_scores: {
      keywords: keywordScore,
      formatting: formattingScore,
      pm_impact: impactScore,
      structure: structureScore,
    },
    missing_keywords: missingKeywords,
    missing_certifications: missingCerts,
    quantified_check: {
      quantified_bullets: quantifiedBullets,
      total_bullets: totalBullets,
      assessment:
        quantifiedBullets < 3
          ? 'Few bullets include quantified GBP values, percentages, or timescales. Add measurable outcomes to stand out to UK hiring managers.'
          : 'Good use of measurable delivery metrics; ensure every recent role highlights budget, team size, and business benefit.',
    },
    rewritten_summary: `${summaryBase.slice(0, 400)} Targeting ${jobTitle || 'UK Project & Programme Delivery'} roles with strong focus on governance, benefits realisation, and predictable milestone execution.`,
    improved_bullets: improvedBullets.slice(0, 5),
    formatting_warnings: warnings,
    verification_flags: [
      'Confirm any bracketed budget (£), headcount, or timeline placeholders accurately reflect your actual delivery record.',
      'Check UK spelling throughout (organisation, programme, realisation, stakeholder).',
    ],
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const { originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) return jsonResponse(req, { error: 'Origin not allowed.' }, 403);
  if (req.method !== 'POST') return jsonResponse(req, { error: 'Method not allowed. Use POST.' }, 405);

  try {
    const { user, profile, supabaseAdmin } = await requireAuthenticatedCaller(req);
    const raw = await req.json().catch(() => null);
    const parsed = ActionSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse(req, { error: `Invalid request: ${parsed.error.issues[0]?.message || 'check fields'}` }, 400);
    }

    const input = parsed.data;
    const aiConfig = await loadAiToolkitConfig(supabaseAdmin);

    // Load candidate CV text if cvId provided (ownership verified)
    let cvText = '';
    let parsedSummary = '';
    let candidateSkills: string[] = [];
    let resolvedCvId: string | null = null;

    if ('cvId' in input && input.cvId) {
      const { data: cvRow } = await supabaseAdmin
        .from('cvs')
        .select('id, user_id, parsed_text, parsed_json, is_deleted')
        .eq('id', input.cvId)
        .maybeSingle();

      if (!cvRow || cvRow.is_deleted || cvRow.user_id !== user.id) {
        throw new HttpError(404, 'Selected CV was not found in your account.');
      }
      resolvedCvId = cvRow.id;
      cvText = String(cvRow.parsed_text || '');
      const pj = (cvRow.parsed_json || {}) as Record<string, unknown>;
      parsedSummary = typeof pj.summary === 'string' ? pj.summary : '';
      if (Array.isArray(pj.skills)) candidateSkills = pj.skills.map(String);
    } else if (input.action === 'optimise' && input.cvText) {
      cvText = input.cvText.trim();
    }

    // Check monthly cap BEFORE calling AI provider
    const usage = await checkAndIncrementMonthlyAiUsage(supabaseAdmin, user.id, aiConfig.monthlyCap);
    if (!usage.allowed) {
      return jsonResponse(
        req,
        {
          error: `Monthly AI toolkit cap reached (${usage.used}/${usage.cap}). Resets on the 1st of next month.`,
          usage,
        },
        429
      );
    }

    // -------------------------------------------------------------------------
    // ACTION: OPTIMISE CV
    // -------------------------------------------------------------------------
    if (input.action === 'optimise') {
      if (cvText.trim().length < 100) {
        throw new HttpError(400, 'Selected CV has insufficient extracted text. Upload a text-based PDF/DOCX or paste CV text.');
      }

      let jobTitle = input.jobTitleTarget.trim();
      let jobDesc = input.jobDescriptionTarget.trim();
      if (input.jobId) {
        const { data: jobRow } = await supabaseAdmin
          .from('jobs')
          .select('title, description')
          .eq('id', input.jobId)
          .maybeSingle();
        if (jobRow) {
          jobTitle = jobTitle || jobRow.title;
          jobDesc = jobDesc || jobRow.description;
        }
      }

      const systemPrompt =
        aiConfig.cvOptimiserPrompt.trim() ||
        'You are a senior UK Project Management career coach. Analyse the candidate CV strictly in British English (GBP, UK terminology). NEVER invent employers, dates, or certifications not in the CV. Return ONLY valid JSON matching: { overall_score (0-100), sub_scores: { keywords, formatting, pm_impact, structure }, missing_keywords (string[]), missing_certifications (string[]), quantified_check: { quantified_bullets, total_bullets, assessment }, rewritten_summary, improved_bullets: [{ original, rewritten, rationale }] (5 items), formatting_warnings (string[]), verification_flags (string[]) }.';

      const userPrompt = JSON.stringify({
        target_role: jobTitle || 'UK Project / Programme Manager',
        target_job_description: jobDesc.slice(0, 6000),
        cv_text: cvText.slice(0, 22000),
      });

      const aiRes = await callOpenAiJson<unknown>(aiConfig, systemPrompt, userPrompt, 2000);
      const zodAi = ScorecardSchema.safeParse(aiRes.data);

      const finalScorecard = zodAi.success
        ? zodAi.data
        : buildDeterministicScorecard(cvText, parsedSummary, jobTitle, jobDesc);

      const modelUsed = zodAi.success ? aiRes.modelUsed : 'uk-pm-heuristic';

      const { data: savedRow, error: saveErr } = await supabaseAdmin
        .from('cv_analyses')
        .insert({
          user_id: user.id,
          cv_id: resolvedCvId,
          job_id: input.jobId ?? null,
          job_title_target: jobTitle || 'General UK PM',
          job_description_target: jobDesc.slice(0, 8000),
          overall_score: finalScorecard.overall_score,
          sub_scores: finalScorecard.sub_scores,
          missing_keywords: finalScorecard.missing_keywords,
          missing_certifications: finalScorecard.missing_certifications,
          quantified_check: finalScorecard.quantified_check,
          rewritten_summary: finalScorecard.rewritten_summary,
          improved_bullets: finalScorecard.improved_bullets,
          formatting_warnings: finalScorecard.formatting_warnings,
          verification_flags: finalScorecard.verification_flags,
          model_used: modelUsed,
          tokens_used: aiRes.tokensUsed,
        })
        .select('*')
        .single();

      if (saveErr || !savedRow) {
        throw new HttpError(500, 'Failed to save CV analysis.');
      }

      return jsonResponse(req, { analysis: savedRow, usage });
    }

    // -------------------------------------------------------------------------
    // ACTION: COVER LETTER GENERATOR
    // -------------------------------------------------------------------------
    if (input.action === 'cover_letter') {
      let jobDesc = input.jobDescription.trim();
      if (input.jobId && !jobDesc) {
        const { data: jobRow } = await supabaseAdmin
          .from('jobs')
          .select('description')
          .eq('id', input.jobId)
          .maybeSingle();
        if (jobRow) jobDesc = jobRow.description;
      }

      const systemPrompt =
        aiConfig.coverLetterPrompt.trim() ||
        'Write a tailored UK Project Management cover letter in British English (300-420 words). Ground claims strictly in the candidate CV provided; NEVER fabricate roles, budgets, or certifications. Flag anything the candidate must fill in or verify. Return JSON: { subject_line, letter_markdown, verification_flags: string[] }.';

      const userPrompt = JSON.stringify({
        candidate_name: profile.full_name || 'Candidate',
        target_role: input.targetTitle,
        company_name: input.companyName,
        tone: input.tone,
        job_description: jobDesc.slice(0, 5000),
        cv_excerpt: cvText.slice(0, 14000),
        skills: candidateSkills,
      });

      const aiRes = await callOpenAiJson<unknown>(aiConfig, systemPrompt, userPrompt, 1400);
      const zodAi = CoverLetterSchema.safeParse(aiRes.data);

      const fallbackLetter = {
        subject_line: `Application: ${input.targetTitle} — ${profile.full_name || 'UK Delivery Candidate'}`,
        letter_markdown: `Dear Hiring Team at ${input.companyName},\n\nI am writing to apply for the **${input.targetTitle}** opportunity at **${input.companyName}**.\n\nAcross my UK project delivery background${candidateSkills.length ? ` (including ${candidateSkills.slice(0, 6).join(', ')})` : ''}, I have focused on structured governance, RAID management, stakeholder alignment, and predictable milestone execution.\n\n${parsedSummary ? `${parsedSummary}\n\n` : ''}From your specification, I am particularly keen to contribute to [insert specific programme or business priority from the job advert], drawing on my experience delivering [insert measurable GBP/delivery outcome from your CV].\n\nThank you for your consideration. I would welcome the opportunity to discuss how my UK delivery track record aligns with ${input.companyName}'s objectives.\n\nYours sincerely,\n\n${profile.full_name || '[Your Name]'}`,
        verification_flags: [
          'Replace bracketed [insert ...] placeholders with a verified project outcome from your CV.',
          'Confirm contact details and notice period before sending.',
        ],
      };

      const result = zodAi.success ? zodAi.data : fallbackLetter;
      return jsonResponse(req, {
        coverLetter: result,
        modelUsed: zodAi.success ? aiRes.modelUsed : 'uk-pm-template',
        usage,
      });
    }

    // -------------------------------------------------------------------------
    // ACTION: STAR ANSWER OUTLINE BUILDER
    // -------------------------------------------------------------------------
    const systemPrompt =
      aiConfig.starBuilderPrompt.trim() ||
      'Create an EXAMPLE STAR (Situation, Task, Action, Result) interview outline in British English for a UK Project Management interview. Clearly keep any specific figures as prompts for the candidate to verify rather than inventing fake facts. Return JSON: { situation, task, action, result, coaching_notes: string[], verification_flags: string[] }.';

    const aiRes = await callOpenAiJson<unknown>(
      aiConfig,
      systemPrompt,
      JSON.stringify({
        question: input.question,
        competency: input.competency,
        candidate_notes: input.contextNotes,
        cv_excerpt: cvText.slice(0, 10000),
      }),
      1200
    );
    const zodAi = StarSchema.safeParse(aiRes.data);

    const fallbackStar = {
      situation:
        input.contextNotes.trim() ||
        `Example outline for "${input.competency}": Set the scene with the UK organisation/programme context, scope (£ budget, team size), and the delivery challenge or stakeholder conflict.`,
      task: 'Clarify your exact accountability (e.g. Programme/Project Manager owning baseline recovery, RAID resolution, or governance sign-off).',
      action:
        'Describe 3–4 concrete steps YOU took: (1) diagnosed root causes and updated the RAID log; (2) aligned sponsors and technical/commercial leads; (3) introduced weekly milestone checkpoints or re-baselined the critical path; (4) documented change control.',
      result:
        'State the measurable outcome (e.g. delivered within approved tolerance, recovered X weeks, protected £Y budget, passed gate review) and one lesson embedded in PMO governance.',
      coaching_notes: [
        'Spend ~60% of speaking time on the Action section using "I" rather than "we".',
        'Cite a specific UK governance artefact you used (e.g. Business Case, Highlight Report, Change Request).',
      ],
      verification_flags: [
        'Example outline only — substitute every project, figure, and timeline with your own real delivery experience.',
      ],
    };

    return jsonResponse(req, {
      starOutline: zodAi.success ? zodAi.data : fallbackStar,
      modelUsed: zodAi.success ? aiRes.modelUsed : 'uk-star-framework',
      usage,
    });
  } catch (err) {
    if (err instanceof HttpError) return jsonResponse(req, { error: err.message }, err.status);
    return jsonResponse(req, { error: err instanceof Error ? err.message : 'Internal server error.' }, 500);
  }
});
