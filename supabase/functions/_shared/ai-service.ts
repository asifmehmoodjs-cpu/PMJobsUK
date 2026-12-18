import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { decryptSecret } from './crypto.ts';

export interface LoadedAiConfig {
  configured: boolean;
  endpoint: string;
  model: string;
  apiKey: string;
  monthlyCap: number;
  cvOptimiserPrompt: string;
  coverLetterPrompt: string;
  starBuilderPrompt: string;
}

export async function loadAiToolkitConfig(supabaseAdmin: SupabaseClient): Promise<LoadedAiConfig> {
  const keys = [
    'ai_endpoint',
    'ai_model',
    'ai_api_key',
    'ai_monthly_cap_per_user',
    'ai_cv_optimiser_prompt',
    'ai_cover_letter_prompt',
    'ai_star_builder_prompt',
  ];

  const { data } = await supabaseAdmin
    .from('settings')
    .select('key, value, encrypted_value')
    .in('key', keys);

  const map = new Map((data ?? []).map((r) => [r.key, r]));
  const endpointRaw = typeof map.get('ai_endpoint')?.value === 'string' ? map.get('ai_endpoint')!.value : '';
  const model =
    (typeof map.get('ai_model')?.value === 'string' ? String(map.get('ai_model')!.value) : '') ||
    'gpt-4o-mini';
  const monthlyCap = Math.max(1, Number(map.get('ai_monthly_cap_per_user')?.value ?? 15) || 15);

  let apiKey = '';
  const keyRow = map.get('ai_api_key');
  if (keyRow?.encrypted_value) {
    try {
      apiKey = await decryptSecret(keyRow.encrypted_value);
    } catch {
      apiKey = '';
    }
  }

  const endpoint = endpointRaw.trim().replace(/\/+$/, '');
  const isHttps = endpoint.startsWith('https://');

  return {
    configured: Boolean(isHttps && apiKey.trim() && model.trim()),
    endpoint,
    model: model.trim(),
    apiKey: apiKey.trim(),
    monthlyCap,
    cvOptimiserPrompt: String(map.get('ai_cv_optimiser_prompt')?.value ?? ''),
    coverLetterPrompt: String(map.get('ai_cover_letter_prompt')?.value ?? ''),
    starBuilderPrompt: String(map.get('ai_star_builder_prompt')?.value ?? ''),
  };
}

export async function checkAndIncrementMonthlyAiUsage(
  supabaseAdmin: SupabaseClient,
  userId: string,
  cap: number
): Promise<{ allowed: boolean; used: number; cap: number }> {
  const currentMonth = new Date().toISOString().slice(0, 7); // YYYY-MM
  const { data: prof } = await supabaseAdmin
    .from('profiles')
    .select('ai_usage_month, cv_analyses_this_month')
    .eq('id', userId)
    .single();

  const existingMonth = prof?.ai_usage_month || '';
  const currentCount = existingMonth === currentMonth ? Number(prof?.cv_analyses_this_month || 0) : 0;

  if (currentCount >= cap) {
    return { allowed: false, used: currentCount, cap };
  }

  const nextCount = currentCount + 1;
  await supabaseAdmin
    .from('profiles')
    .update({
      ai_usage_month: currentMonth,
      cv_analyses_this_month: nextCount,
    })
    .eq('id', userId);

  return { allowed: true, used: nextCount, cap };
}

export async function callOpenAiJson<T>(
  config: LoadedAiConfig,
  systemPrompt: string,
  userPrompt: string,
  maxTokens = 1800
): Promise<{ data: T | null; tokensUsed: number; modelUsed: string }> {
  if (!config.configured) {
    return { data: null, tokensUsed: 0, modelUsed: 'uk-pm-heuristic' };
  }

  const url = config.endpoint.endsWith('/chat/completions')
    ? config.endpoint
    : `${config.endpoint}/chat/completions`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 28000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.2,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return { data: null, tokensUsed: 0, modelUsed: 'uk-pm-heuristic' };
    }

    const payload = await res.json();
    const content = payload?.choices?.[0]?.message?.content;
    const tokensUsed = Number(payload?.usage?.total_tokens || 0);
    if (typeof content !== 'string' || !content.trim()) {
      return { data: null, tokensUsed, modelUsed: 'uk-pm-heuristic' };
    }

    const jsonText = content.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(jsonText) as T;
    return { data: parsed, tokensUsed, modelUsed: config.model };
  } catch {
    return { data: null, tokensUsed: 0, modelUsed: 'uk-pm-heuristic' };
  } finally {
    clearTimeout(timer);
  }
}
