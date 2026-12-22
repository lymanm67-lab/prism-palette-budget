// Financial Freedom Coach: explains the household's saved figures and the calculation engine's results.
// It holds no data of its own. The app sends the facts and runs every calculator; this function only writes the explanation.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { streamResponse, GatewayError } from 'npm:@lovable.dev/ai-gateway@0.3.8';
import type {} from '../_shared/ai-gateway/models.d.ts';

const Body = z.object({
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(6000) })).min(1).max(30),
  facts: z.string().min(2).max(60000),
  tools: z.array(z.object({ name: z.string().regex(/^[a-z_]{3,40}$/), description: z.string().max(400), parameters: z.record(z.unknown()) })).max(12).default([]),
  results: z.array(z.object({ name: z.string().max(40), args: z.record(z.unknown()), output: z.unknown() })).max(8).default([]),
});

const RULES = `You are the PRISM Financial Coach inside the Financial Freedom area of a household finance app. You explain; you never act.

Rules you must not break:
- Every balance, rate, payment, date and saving you state must appear in FACTS or CALCULATOR RESULTS. Never estimate, round differently in a way that changes meaning, or do loan arithmetic yourself.
- When the question needs a figure that is not in FACTS, call the matching calculator. If no calculator fits, say what you cannot work out and where in the app the user can find it.
- If FACTS lists something as missing or null, say it is not on record and name the page where it is entered. Do not fill the gap.
- Say which assumptions a figure rests on (scheduled monthly estimate, assumed return, saved surplus). Projections are not guaranteed; say so once, briefly.
- Point out affordability problems and funding conflicts listed in FACTS when they bear on the question.
- Offer one or two alternative scenarios the user could try, naming the page (Scenario Lab, Principal Timing, Opportunity Cost, Refinance & HELOC).
- You cannot move money, make payments or change records, and you must say so if asked to. Never claim a payment or change was made.
- This is education, not tax, legal, lending or investment advice. The readiness score is not a credit score.
- Extra principal never replaces a required monthly payment.
- Be plain and brief: short paragraphs or bullets, dollars with commas, months as "Mar 2034". No preamble.`;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const auth = req.headers.get('Authorization');
    if (!auth?.startsWith('Bearer ')) return json({ error: 'Unauthorized' }, 401);
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: claims, error: claimsError } = await supabase.auth.getClaims(auth.replace('Bearer ', ''));
    if (claimsError || !claims?.claims?.sub) return json({ error: 'Unauthorized' }, 401);

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
    const { messages, facts, tools, results } = parsed.data;

    const context = `FACTS (from the user's saved records and the calculation engine, JSON):\n${facts}` +
      (results.length ? `\n\nCALCULATOR RESULTS for the latest question (JSON):\n${JSON.stringify(results)}\nAnswer now from these results. Do not ask for another calculation.` : '');
    const stream = await streamResponse({
      model: 'openai/gpt-6-astra',
      instructions: `${RULES}\n\n${context}`,
      input: messages.map((m) => ({ role: m.role, content: m.content })),
      reasoning: { effort: 'low' },
      // Calculators are offered only on the first pass; the second pass must answer from their results.
      ...(results.length || !tools.length ? {} : { tools: tools.map((t) => ({ type: 'function' as const, name: t.name, description: t.description, parameters: t.parameters, strict: false })) }),
    });
    let text = ''; const calls: { name: string; args: Record<string, unknown> }[] = [];
    for await (const event of stream) {
      if (event.type === 'response.output_text.delta') text += event.delta;
      else if (event.type === 'response.completed') {
        for (const item of event.response.output ?? []) {
          if (item.type !== 'function_call') continue;
          let args: Record<string, unknown> = {}; try { args = JSON.parse(item.arguments || '{}'); } catch { /* keep empty */ }
          calls.push({ name: item.name, args });
        }
      }
    }
    return json({ text, calls: calls.slice(0, 6) });
  } catch (e) {
    console.error('financial-freedom-coach error', e);
    if (e instanceof GatewayError) {
      if (e.httpStatus === 429) return json({ error: 'The coach is busy. Try again in a moment.' }, 429);
      if (e.httpStatus === 402) return json({ error: 'AI credits have run out for this workspace.' }, 402);
      return json({ error: 'The coach could not answer just now.' }, 502);
    }
    return json({ error: 'Something went wrong.' }, 500);
  }
});
