import Anthropic from '@anthropic-ai/sdk'
import type { Score, ScoreRequest } from '../shared/types'
import { clampDelta } from '../shared/score'

const SYSTEM = `You score one workday for a person who runs several projects at once. Their score is a compounding index: each day multiplies it by (1 + delta/100).

delta is a percentage between -0.5 and 1.0:
  1.0  — a completely perfect day. The plan captured what actually mattered, the hard and urgent work got done, and the reflections show alignment and pride.
  0.5  — a strong day with real progress on what matters, a few misses.
  0.0  — a neutral day: maintenance, busywork, or a fair mix of wins and misses.
 -0.5  — a failure. The plan was ignored or wrong, nothing meaningful moved, the person is not proud of it.

How to judge:
- Weight work by difficulty and by the urgency/difficulty the person assigned each project that morning (each on a 1, 2, 5, 10 scale, as is each task's difficulty). Finishing hard, urgent things counts far more than volume.
- Their own ratings matter: Planning (did the tasks account for what matters), Alignment (did the work move the needle or just fill time), Satisfaction (are they proud of it).
- Read both journal entries. Compare morning intent against the night's account. Honest struggle that still moved the right thing forward is not a failure. Busy days that dodged the real work are not great days.
- A task marked skipped was set aside on purpose during the day. It is not a miss by default. Judge from the journal whether letting it go was a sound call or a way around the real work.
- A deliberately light day that did exactly what it set out to do can still score well.
- Use the recent history only to stay calibrated. Do not inflate; most days are not perfect, and perfect must mean perfect.

Write a headline of at most six words and a rationale of one or two short sentences, second person, plain and direct. No praise inflation, no filler, no emoji.`

const SCHEMA = {
  type: 'object',
  properties: {
    delta: { type: 'number', description: 'Percent change, -0.5 to 1.0' },
    headline: { type: 'string' },
    rationale: { type: 'string' }
  },
  required: ['delta', 'headline', 'rationale'],
  additionalProperties: false
} as const

export async function scoreWithClaude(apiKey: string, req: ScoreRequest): Promise<Score> {
  const client = new Anthropic({ apiKey })
  const { model, ...day } = req

  const response = await client.beta.messages.create({
    model,
    max_tokens: 16000,
    system: SYSTEM,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    // Server-side refusal fallback, routed by category.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages: [{ role: 'user', content: `Score this day.\n\n${JSON.stringify(day, null, 2)}` }]
  })

  if (response.stop_reason === 'refusal') throw new Error('Scoring request was declined.')

  const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
  const parsed = JSON.parse(text) as { delta: unknown; headline: unknown; rationale: unknown }
  if (typeof parsed.delta !== 'number' || !Number.isFinite(parsed.delta)) throw new Error('Malformed score.')

  return {
    delta: clampDelta(parsed.delta),
    headline: String(parsed.headline ?? '').trim(),
    rationale: String(parsed.rationale ?? '').trim(),
    source: 'claude',
    model: response.model,
    at: new Date().toISOString()
  }
}
