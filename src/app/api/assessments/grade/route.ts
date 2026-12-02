import { z } from 'zod';
import { gradeAssessment, providerKeyConfigured, providerModels, unsealAnswerKey } from '@/lib/server/ai-provider';
import { rateLimit } from '@/lib/server/rate-limit';
import type { AIProvider } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const RequestSchema = z.object({
  sourceText: z.string().min(30).max(50000),
  questions: z.array(z.object({ id: z.string(), question: z.string(), type: z.enum(['mcq', 'true_false', 'short_answer']), topic: z.string() })).min(1).max(30),
  answerKey: z.string().min(20).max(30000),
  userAnswers: z.record(z.string(), z.string().max(5000)),
  provider: z.enum(['gemini', 'groq', 'mistral', 'openrouter']),
  model: z.string().min(1).max(100),
});

const KeySchema = z.array(z.object({ id: z.string(), answer: z.string(), explanation: z.string() })).min(1).max(30);

export async function POST(request: Request) {
  const limited = rateLimit(request, 'assessment-grade', 30);
  if (limited) return limited;
  let selectedProvider: AIProvider | undefined;
  try {
    const parsedInput = RequestSchema.safeParse(await request.json());
    if (!parsedInput.success) {
      const fields = [...new Set(parsedInput.error.issues.map((issue) => issue.path.map(String).join('.')))].filter(Boolean);
      return Response.json({ message: `The submitted assessment has invalid fields: ${fields.join(', ') || 'unknown field'}.` }, { status: 400 });
    }
    const input = parsedInput.data;
    const isLegacyProvider = input.provider === 'mistral' || input.provider === 'openrouter';
    const gradingProvider: AIProvider = isLegacyProvider
      ? (providerKeyConfigured('groq') ? 'groq' : 'gemini')
      : input.provider as AIProvider;
    selectedProvider = gradingProvider;
    const selectedModel = isLegacyProvider ? providerModels[gradingProvider][0].id : input.model;
    const parsedAnswerKey = KeySchema.safeParse(unsealAnswerKey(input.answerKey));
    if (!parsedAnswerKey.success) return Response.json({ message: 'This assessment answer key is invalid. Please start a new assessment.' }, { status: 400 });
    const answerKey = parsedAnswerKey.data;
    if (answerKey.length !== input.questions.length || input.questions.some((q) => !answerKey.some((a) => a.id === q.id))) {
      return Response.json({ message: 'Assessment answer key did not match the questions.' }, { status: 400 });
    }
    const result = await gradeAssessment({ ...input, provider: gradingProvider, model: selectedModel, answerKey });
    return Response.json({ ...result, tokenUsage: result.tokenUsage });
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error('[assessment-grade] Provider response did not match the grading schema:', error.issues.map((issue) => ({ path: issue.path, code: issue.code })));
      return Response.json({ message: 'The AI model returned grading data in an unexpected format. Please retry submission or choose another model.' }, { status: 502 });
    }
    const message = error instanceof Error ? error.message : '';
    const status = typeof error === 'object' && error !== null && 'status' in error ? Number(error.status) : 500;
    if (message.startsWith('missing_')) return Response.json({ message: 'The selected AI provider is not configured on the server.' }, { status: 503 });
    if (status === 402 && selectedProvider === 'groq') return Response.json({ message: 'Groq returned HTTP 402. Check your Groq API account billing, usage limits, and model access, then retry.' }, { status: 402 });
    if (status === 402) return Response.json({ message: 'The selected AI provider requires available API credits or a plan that includes API usage. Check the provider account billing and spending limits, then retry.' }, { status: 402 });
    if (status === 429) return Response.json({ message: 'The AI provider is busy. Wait a moment and try again.' }, { status: 429 });
    if (status === 401 || status === 403) return Response.json({ message: 'The configured AI provider key was rejected. Check the server environment.' }, { status: 503 });
    console.error('[assessment-grade] Request failed:', message.slice(0, 300));
    return Response.json({ message: 'Could not grade this assessment. Please try submitting again.' }, { status: 502 });
  }
}
