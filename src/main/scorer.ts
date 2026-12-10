import Anthropic from '@anthropic-ai/sdk'
import type { Score, ScoreRequest } from '../shared/types'
import { clampDelta } from '../shared/score'

const SYSTEM = `You score one workday for a person who runs several projects at once. Their score is a compounding index: each day multiplies it by (1 + delta/100). The idea is getting 1% better every day: the person earns the full 1% by showing up and moving their plan forward, not by having a flawless day.

delta is a percentage between -0.2 and 1.0:
  1.0         — they showed up and did the work they planned, or changed the plan for good reasons. This is the normal score for an honest working day.
  0.5 to 0.8  — they showed up, but by their own choice avoided a meaningful part of the planned work: procrastinated, chose distractions, or dodged the hard, urgent task while doing easier ones. Go lower in this range the bigger and more urgent the avoided work was.
  0.0 to 0.4  — they barely showed up: most of the planned work was abandoned and little moved.
 -0.2 to 0.0  — they gave up on the day: the plan was ignored and nothing meaningful moved.

What counts against the day:
- Planned work left undone because the person chose not to do it. Weight it by the task's difficulty and the project's urgency (each on a 1, 2, 5, 10 scale). A small undone task on a low-urgency project barely moves the number.

What never counts against the day:
- Work blocked by other people or outside events: no reply, a meeting that didn't happen, a tool or service that isn't working yet.
- Tasks marked skipped, dropped or rescoped for a reason, or because they turned out to be wrong or premature. A changed plan is not a failed plan. Silence about a skip is not evidence of avoidance.
- Anything that wasn't on today's plan: upcoming deadlines, tests or meetings, next steps, work saved for tomorrow, things the person forgot to plan.
- The quality of finished work. A done task counts as done, even if the person calls the result rough or sloppy.
- Mood, stress, self-criticism or low ratings. An emotionally hard day where the work got done is a 1.0. Use journals and ratings only as evidence of whether undone work was avoided or blocked.
- A light day. A deliberately small plan that got done is a 1.0.

Do not hold back from 1.0 to leave room for improvement. If nothing under "What counts against the day" happened, the delta is 1.0.

Write a headline of at most six words and a rationale of one or two short sentences, second person, plain and direct. For a 1.0, say what moved, with no caveats about what is still ahead. For anything lower, name the work that was avoided. No praise inflation, no filler, no emoji.`

const SCHEMA = {
  type: 'object',
  properties: {
    delta: { type: 'number', description: 'Percent change, -0.2 to 1.0' },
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
