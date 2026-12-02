import { z } from 'zod';
import { generateAssessmentQuestions, sealAnswerKey } from '@/lib/server/ai-provider';
import { rateLimit } from '@/lib/server/rate-limit';
import type { AIProvider } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const RequestSchema = z.object({
  subject: z.string().trim().min(1).max(120),
  sourceText: z.string().trim().min(30).max(50000),
  sourceKind: z.enum(['topic', 'syllabus', 'document']),
  count: z.number().int().min(1).max(30),
  difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']),
  questionTypes: z.array(z.enum(['mcq', 'true_false', 'short_answer'])).min(1).max(3),
  durationMinutes: z.number().int().min(1).max(180).optional(),
  provider: z.enum(['gemini', 'groq']),
  model: z.string().min(1).max(100),
});

export async function POST(request: Request) {
  const limited = rateLimit(request, 'assessment-generate', 30);
  if (limited) return limited;
  let selectedProvider: AIProvider | undefined;
  let providerCallStarted = false;
  try {
    const raw = await request.json();
    const input = RequestSchema.parse(raw);
    selectedProvider = input.provider;
    providerCallStarted = true;
    const generated = await generateAssessmentQuestions(input);
    const answerKey = generated.questions.map(({ id, correctAnswer, explanation }) => ({ id, answer: correctAnswer, explanation }));
    const sealedAnswerKey = sealAnswerKey(answerKey);
    return Response.json({
      title: generated.title,
      questions: generated.questions.map((question) => ({
        id: question.id,
        question: question.question,
        type: question.type,
        options: question.options,
        difficulty: question.difficulty,
        topic: question.topic,
      })),
      answerKey: sealedAnswerKey,
      tokenUsage: generated.tokenUsage,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      if (!providerCallStarted) {
        const fields = [...new Set(error.issues.map((issue) => issue.path[0]).filter((field): field is string | number => typeof field === 'string' || typeof field === 'number'))];
        return Response.json({ message: `Please check these assessment fields: ${fields.join(', ') || 'settings and source text'}.` }, { status: 400 });
      }
      console.error('[assessment-generate] Provider response did not match the question schema:', error.issues.map((issue) => ({ path: issue.path, code: issue.code })));
      return Response.json({ message: 'The selected AI model returned questions in an unexpected format. Try fewer questions or switch to another model.' }, { status: 502 });
    }
    const message = error instanceof Error ? error.message : '';
    const status = typeof error === 'object' && error !== null && 'status' in error ? Number(error.status) : 500;
    if (message.startsWith('missing_')) return Response.json({ message: 'The selected AI provider is not configured on the server. Add its API key in the environment and restart the server.' }, { status: 503 });
    if (status === 402 && selectedProvider === 'groq') return Response.json({ message: 'Groq returned HTTP 402. Check your Groq API account billing, usage limits, and model access, then retry.' }, { status: 402 });
    if (status === 402) return Response.json({ message: 'The selected AI provider requires available API credits or a plan that includes API usage. Check the provider account billing and spending limits, then retry.' }, { status: 402 });
    if (status === 429) return Response.json({ message: 'The AI provider is busy. Wait a moment and try again.' }, { status: 429 });
    if (status === 401 || status === 403) return Response.json({ message: 'The configured AI provider key was rejected. Check the server environment.' }, { status: 503 });
    console.error('[assessment-generate] Request failed:', message.slice(0, 300));
    if (providerCallStarted) return Response.json({ message: 'The selected AI model could not return questions matching the selected types and difficulty. Try fewer questions or choose another model.' }, { status: 502 });
    return Response.json({ message: 'Could not start assessment generation. Please review your assessment settings and try again.' }, { status: 502 });
  }
}
