import { describe, it, expect, vi, afterEach } from 'vitest';
import { z } from 'zod';
import { resolveLlmConfig, callStructuredLlm } from '../src/lib/llm';
import { classifyCommentsBatch } from '../src/lib/sentiment';
import { discoverThemesWithLlm } from '../src/lib/themes';
import { generateInsightsWithLlm } from '../src/lib/insights';
import { calculateNps, calculateCsat } from '../src/lib/metrics';
import { computeMonthlyTrends, computeSegmentMetrics } from '../src/lib/analytics';

const MOCK_GROQ_CONFIG = {
  provider: 'groq' as const,
  apiKey: 'gsk_test_mock_key',
  model: 'llama-3.3-70b-versatile',
  baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
  timeoutMs: 5000,
  maxRetries: 1,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Groq LLM Service Client', () => {
  it('auto-selects Groq when GROQ_API_KEY is present', () => {
    const cfg = resolveLlmConfig({ GROQ_API_KEY: 'gsk_example' } as NodeJS.ProcessEnv);
    expect(cfg.provider).toBe('groq');
    expect(cfg.model).toBe('llama-3.3-70b-versatile');
    expect(cfg.baseUrl).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(cfg.apiKey).toBe('gsk_example');
  });

  it('defaults to mock local deterministic engine when no key is set', () => {
    const cfg = resolveLlmConfig({} as NodeJS.ProcessEnv);
    expect(cfg.provider).toBe('mock');
    expect(cfg.apiKey).toBe('');
  });

  it('calls Groq OpenAI-compatible JSON endpoint and validates schema', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ label: 'OK', score: 1 }) } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await callStructuredLlm(
      {
        systemPrompt: 'Return JSON.',
        userPrompt: 'Hello',
        schema: z.object({ label: z.string(), score: z.number() }),
      },
      MOCK_GROQ_CONFIG
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.provider).toBe('groq');
      expect(res.data.label).toBe('OK');
    }

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer gsk_test_mock_key');
    expect(JSON.parse(init?.body as string).response_format).toEqual({ type: 'json_object' });
  });

  it('retries HTTP 429 rate-limit and succeeds on next attempt', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ok: true }) } }] }),
          { status: 200 }
        )
      );

    const res = await callStructuredLlm(
      {
        systemPrompt: 'Return JSON',
        userPrompt: 'Test',
        schema: z.object({ ok: z.boolean() }),
      },
      MOCK_GROQ_CONFIG
    );

    expect(res.ok).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('rejects malformed JSON cleanly without crashing', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { content: 'not json at all' } }] }), { status: 200 })
    );

    const res = await callStructuredLlm(
      {
        systemPrompt: 'Return JSON',
        userPrompt: 'Test',
        schema: z.object({ ok: z.boolean() }),
      },
      MOCK_GROQ_CONFIG
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe('invalid_json');
    }
  });
});

describe('Groq-Wired Sentiment, Themes & Insights Guardrails', () => {
  it('masks PII before calling Groq and falls back deterministically for omitted IDs', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  results: [
                    {
                      id: 'c1',
                      sentiment: 'NEGATIVE',
                      confidence: 0.92,
                      explanation: 'User reported login failure.',
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200 }
      )
    );

    const out = await classifyCommentsBatch(
      [
        { id: 'c1', commentText: 'Login fails! Email alice@secret.org or 555-123-4567' },
        { id: 'c2', commentText: 'Amazing smooth fast dashboard!' },
      ],
      { overrideConfig: MOCK_GROQ_CONFIG }
    );

    const sentBody = fetchSpy.mock.calls[0][1]?.body as string;
    expect(sentBody).not.toContain('alice@secret.org');
    expect(sentBody).not.toContain('555-123-4567');
    expect(sentBody).toContain('[REDACTED_EMAIL]');
    expect(out.usedLlm).toBe(true);
    expect(out.results.find((r) => r.id === 'c1')?.modelName).toBe('groq:llama-3.3-70b-versatile');
    // c2 omitted by LLM -> deterministic fallback fills it cleanly
    expect(out.results.find((r) => r.id === 'c2')?.sentiment).toBe('POSITIVE');
    expect(out.results.find((r) => r.id === 'c2')?.modelName).toBe('cx-nlp-engine-v1');
  });

  it('discovers dynamic themes from Groq while filtering hallucinated responseIds', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  themes: [
                    {
                      name: 'Shipping Delays',
                      description: 'Late parcel deliveries reported by buyers.',
                      responseIds: ['r1', 'fake-id-999'],
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200 }
      )
    );

    const result = await discoverThemesWithLlm(
      [{ id: 'r1', commentText: 'My parcel arrived two weeks late.', npsScore: 2, csatScore: 1 }],
      MOCK_GROQ_CONFIG
    );

    expect(result.usedLlm).toBe(true);
    expect(result.themes).toHaveLength(1);
    expect(result.themes[0].name).toBe('Shipping Delays');
    expect(result.themes[0].assignedResponseIds).toEqual(['r1']);
    expect(result.themes[0].impactScore).toBe(1.0); // computed in code from r1 (NPS=2, CSAT=1)
  });

  it('drops hallucinated evidence citations in Groq-generated insights', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  insights: [
                    {
                      title: 'Delivery Delays Hurting Retention',
                      summary: 'Customers report delayed shipments tied to detractor ratings.',
                      category: 'SERVICE_ISSUE',
                      impactRank: 1,
                      evidenceStrength: 'STRONG',
                      segmentScope: 'Region: EMEA',
                      recommendation: 'Audit carrier SLAs.',
                      suggestedAction: 'Review late-delivery tickets with logistics.',
                      citedResponseIds: ['real-1', 'hallucinated-id'],
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200 }
      )
    );

    const result = await generateInsightsWithLlm(
      {
        datasetId: 'ds-1',
        overallNps: calculateNps([2, 10]),
        overallCsat: calculateCsat([1, 5]),
        productSegments: computeSegmentMetrics([{ npsScore: 2, csatScore: 1, segmentVal: 'Core' }]),
        regionSegments: [],
        tierSegments: [],
        trends: { buckets: [], overallChange: { npsDelta: null, csatSatisfiedPctDelta: null, csatAverageDelta: null, volumeDelta: 0 } },
        themes: [],
        sampleResponses: [
          {
            id: 'real-1',
            sourceId: 'R1',
            commentText: 'Order late again, contact me at bob@test.com',
            npsScore: 2,
            csatScore: 1,
            product: 'Core',
            region: 'EMEA',
          },
        ],
      },
      MOCK_GROQ_CONFIG
    );

    expect(result.usedLlm).toBe(true);
    expect(result.insights[0].supportingEvidences).toHaveLength(1);
    expect(result.insights[0].supportingEvidences[0].responseId).toBe('real-1');
    expect(result.insights[0].supportingEvidences[0].commentExcerpt).not.toContain('bob@test.com');
  });
});

describe('Monthly Trend Aggregation', () => {
  it('groups dated responses chronologically by YYYY-MM and computes deltas', () => {
    const res = computeMonthlyTrends([
      { responseDate: new Date('2026-09-10T00:00:00Z'), npsScore: 10, csatScore: 5 },
      { responseDate: new Date('2026-07-05T00:00:00Z'), npsScore: 2, csatScore: 1 },
      { responseDate: new Date('2026-08-12T00:00:00Z'), npsScore: 8, csatScore: 4 },
    ]);

    expect(res.buckets.map((b) => b.period)).toEqual(['2026-07', '2026-08', '2026-09']);
    expect(res.overallChange.npsDelta).toBe(200); // from -100 to +100
    expect(res.overallChange.csatSatisfiedPctDelta).toBe(100); // from 0% to 100%
  });
});
