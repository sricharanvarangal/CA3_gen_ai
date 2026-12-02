import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { generateObject } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { z } from 'zod';
import type { AIProvider, AssessmentDifficulty, AssessmentQuestionType } from '@/lib/types';
import type { TokenUsage } from '@/lib/types';

export const providerModels: Record<AIProvider, { id: string; label: string }[]> = {
  gemini: [
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
  ],
  groq: [
    { id: 'openai/gpt-oss-20b', label: 'GPT OSS 20B' },
    { id: 'openai/gpt-oss-120b', label: 'GPT OSS 120B' },
  ],
};

function createGradingSchema(questionIds: [string, ...string[]]) {
  return z.object({
    answers: z.array(z.object({
      questionId: z.enum(questionIds),
      correct: z.boolean(),
      correctAnswer: z.string(),
      explanation: z.string(),
      feedback: z.string(),
    })),
    feedback: z.string(),
  });
}

function createGradingResponseFormat(questionIds: string[]): Record<string, unknown> {
  return {
    type: 'json_schema',
    json_schema: {
      name: 'assessment_grading',
      strict: true,
      schema: {
        type: 'object',
        properties: {
          answers: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                questionId: { type: 'string', enum: questionIds },
                correct: { type: 'boolean' },
                correctAnswer: { type: 'string' },
                explanation: { type: 'string' },
                feedback: { type: 'string' },
              },
              required: ['questionId', 'correct', 'correctAnswer', 'explanation', 'feedback'],
              additionalProperties: false,
            },
          },
          feedback: { type: 'string' },
        },
        required: ['answers', 'feedback'],
        additionalProperties: false,
      },
    },
  };
}

function apiKey(provider: AIProvider): string | undefined {
  if (provider === 'gemini') return process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  return process.env.GROQ_API_KEY;
}

export function providerKeyConfigured(provider: AIProvider): boolean {
  return Boolean(apiKey(provider)?.trim());
}

export function providerModelsFor(provider: AIProvider) {
  const models = providerModels[provider];
  return models.map(({ id, label }) => ({ id, label, configured: providerKeyConfigured(provider) }));
}

function validateProviderModel(provider: AIProvider, model: string): void {
  const registered = providerModels[provider]?.some((item) => item.id === model);
  if (!registered) {
    throw new Error('The selected model is not available for this provider.');
  }
  if (!apiKey(provider)?.trim()) {
    throw new Error(`missing_${provider}_key`);
  }
}

async function requestJSON<T>(
  provider: AIProvider,
  model: string,
  prompt: string,
  schema: z.ZodType<T>,
  maxCompletionTokens = 8192,
  responseFormat: Record<string, unknown> = { type: 'json_object' },
): Promise<{ value: T; usage: TokenUsage }> {
  validateProviderModel(provider, model);
  if (provider === 'gemini') {
    const google = createGoogleGenerativeAI({ apiKey: apiKey('gemini') });
    const { object, usage } = await generateObject({ model: google(model), schema, prompt, abortSignal: AbortSignal.timeout(45000) });
    return { value: schema.parse(object), usage: { inputTokens: usage.inputTokens ?? null, outputTokens: usage.outputTokens ?? null, totalTokens: usage.totalTokens ?? null } };
  }

  const key = apiKey(provider)!;
  const endpoint = 'https://api.groq.com/openai/v1/chat/completions';
  const response = await fetch(endpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(45000),
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      max_completion_tokens: maxCompletionTokens,
      response_format: responseFormat,
      reasoning_format: 'hidden',
      messages: [{
        role: 'user',
        content: `Return only one valid JSON object matching the requested fields. Do not include markdown or reasoning text. Follow the supplied source closely.\n\n${prompt}`,
      }],
    }),
  });
  if (!response.ok) {
    const error = new Error(`provider_http_${response.status}`);
    Object.assign(error, { status: response.status });
    throw error;
  }
  const body = await response.json() as { choices?: { message?: { content?: string | null } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } };
  const content = body.choices?.[0]?.message?.content;
  if (!content) throw new Error('The AI provider returned an empty response.');
  let parsed: unknown;
  try { parsed = JSON.parse(content); } catch { throw new Error('The AI provider returned malformed JSON.'); }
  return { value: schema.parse(parsed), usage: { inputTokens: body.usage?.prompt_tokens ?? null, outputTokens: body.usage?.completion_tokens ?? null, totalTokens: body.usage?.total_tokens ?? null } };
}

export type GeneratedQuestion = {
  id: string;
  question: string;
  type: AssessmentQuestionType;
  options: string[];
  correctAnswer: string;
  explanation: string;
  difficulty: Exclude<AssessmentDifficulty, 'mixed'>;
  topic: string;
};

function createQuestionSchema(
  types: [AssessmentQuestionType, ...AssessmentQuestionType[]],
  difficulties: ['easy' | 'medium' | 'hard', ...('easy' | 'medium' | 'hard')[]],
) {
  return z.object({
    title: z.string().min(1),
    questions: z.array(z.object({
      id: z.string().min(1),
      question: z.string().min(5),
      type: z.enum(types),
      options: z.array(z.string()),
      correctAnswer: z.string().min(1),
      explanation: z.string().min(1),
      difficulty: z.enum(difficulties),
      topic: z.string().min(1),
    })),
  });
}

function createQuestionResponseFormat(types: AssessmentQuestionType[], difficulties: string[]): Record<string, unknown> {
  return {
    type: 'json_schema',
    json_schema: {
      name: 'assessment_questions',
      strict: true,
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                question: { type: 'string' },
                type: { type: 'string', enum: types },
                options: { type: 'array', items: { type: 'string' } },
                correctAnswer: { type: 'string' },
                explanation: { type: 'string' },
                difficulty: { type: 'string', enum: difficulties },
                topic: { type: 'string' },
              },
              required: ['id', 'question', 'type', 'options', 'correctAnswer', 'explanation', 'difficulty', 'topic'],
              additionalProperties: false,
            },
          },
        },
        required: ['title', 'questions'],
        additionalProperties: false,
      },
    },
  };
}

export async function generateAssessmentQuestions(input: {
  subject: string; sourceText: string; count: number; difficulty: AssessmentDifficulty;
  questionTypes: AssessmentQuestionType[]; provider: AIProvider; model: string;
}) {
  const selectedTypes = input.questionTypes as [AssessmentQuestionType, ...AssessmentQuestionType[]];
  const selectedDifficulties = (input.difficulty === 'mixed' ? ['easy', 'medium', 'hard'] : [input.difficulty]) as ['easy' | 'medium' | 'hard', ...('easy' | 'medium' | 'hard')[]];
  const schema = createQuestionSchema(selectedTypes, selectedDifficulties);
  const responseFormat = createQuestionResponseFormat(input.questionTypes, selectedDifficulties);
  let prompt = `Create a focused assessment titled for "${input.subject}" from ONLY the prepared source below. Test understanding and application; do not merely copy sentences and do not introduce unrelated facts. Return exactly ${input.count} questions. Use only these question types: ${input.questionTypes.join(', ')}. Every question type must be exactly one of [${input.questionTypes.join(', ')}]. Difficulty: ${input.difficulty}; every difficulty value must be exactly one of [${selectedDifficulties.join(', ')}]. For MCQ use exactly four options and set correctAnswer to the exact correct option. For true_false use options ["True", "False"] and correctAnswer exactly one of those values. For short_answer use options []. Include a concise explanation, difficulty, and source topic for every question. Use unique ids q1 onward. Keep correctAnswer and explanation in this private response; the caller must not show them before submission. Use this exact structure: {"title":"...","questions":[{"id":"q1","question":"...","type":"${input.questionTypes.join('|')}","options":["..."],"correctAnswer":"...","explanation":"...","difficulty":"${selectedDifficulties.join('|')}","topic":"..."}]}. Include every field in every question.\n\nSUBJECT: ${input.subject}\nSOURCE:\n${input.sourceText.slice(0, 50000)}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await requestJSON(input.provider, input.model, prompt, schema, Math.min(16000, input.count * 500 + 1024), responseFormat);
      const result = response.value;
      if (result.questions.length !== input.count) throw new Error('Return exactly the requested number of questions.');
      if (new Set(result.questions.map((question) => question.id)).size !== result.questions.length) throw new Error('Every question must have a unique id.');
      for (const q of result.questions) {
        if (!input.questionTypes.includes(q.type)) throw new Error('Use only the selected question types.');
        if (input.difficulty !== 'mixed' && q.difficulty !== input.difficulty) throw new Error('Use only the selected difficulty.');
        if (q.type === 'mcq' && (q.options.length !== 4 || !q.options.includes(q.correctAnswer))) throw new Error('Each MCQ needs four options and one correct option.');
        if (q.type === 'true_false' && (!['True', 'False'].includes(q.correctAnswer) || q.options.length !== 2 || !q.options.includes('True') || !q.options.includes('False'))) throw new Error('Each true/false question must use True and False options.');
        if (q.type === 'short_answer' && q.options.length) throw new Error('Short-answer questions must not have options.');
      }
      if (input.difficulty === 'mixed' && input.count > 1 && new Set(result.questions.map((question) => question.difficulty)).size < 2) throw new Error('Mixed difficulty must include at least two difficulty levels.');
      return { ...result, tokenUsage: response.usage };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The response was invalid.';
      const isProviderFailure = message.startsWith('missing_') || (typeof error === 'object' && error !== null && 'status' in error);
      if (attempt === 1 || isProviderFailure) throw error;
      prompt += `\n\nRETRY REQUIREMENT: The previous response failed validation: ${message}. Correct that issue and return the complete valid JSON object.`;
    }
  }
  throw new Error('Could not generate valid questions. Please try again.');
}

export async function gradeAssessment(input: {
  provider: AIProvider; model: string; sourceText: string;
  questions: { id: string; question: string; type: AssessmentQuestionType; topic: string }[];
  answerKey: { id: string; answer: string; explanation: string }[];
  userAnswers: Record<string, string>;
}) {
  const questionIds = input.questions.map((question) => question.id) as [string, ...string[]];
  const schema = createGradingSchema(questionIds);
  const responseFormat = createGradingResponseFormat(questionIds);
  const prompt = `Grade this assessment strictly against the provided answer key and syllabus. Short answers may be semantically equivalent. Treat blank answers as incorrect and give constructive topic-aware feedback. Return one result for every question id exactly once, with the correctAnswer and explanation from the key, plus an overall useful learning summary. Do not invent answer keys. Return this exact JSON structure: {"answers":[{"questionId":"${questionIds.join('|')}","correct":true,"correctAnswer":"...","explanation":"...","feedback":"..."}],"feedback":"..."}.\nSOURCE:\n${input.sourceText.slice(0, 40000)}\nQUESTIONS AND KEY:\n${JSON.stringify(input.questions.map((q) => ({ ...q, key: input.answerKey.find((a) => a.id === q.id) })))}\nSTUDENT ANSWERS:\n${JSON.stringify(input.userAnswers)}`;
  const response = await requestJSON(input.provider, input.model, prompt, schema, Math.min(12000, input.questions.length * 300 + 1024), responseFormat);
  const result = response.value;
  if (result.answers.length !== input.questions.length || input.questions.some((q) => !result.answers.some((a) => a.questionId === q.id))) {
    throw new Error('The AI returned an incomplete grading response. Please try again.');
  }
  return {
    ...result,
    tokenUsage: response.usage,
    answers: result.answers.map((answer) => {
      const question = input.questions.find((item) => item.id === answer.questionId)!;
      const key = input.answerKey.find((item) => item.id === answer.questionId)!;
      if (question.type === 'short_answer') return { ...answer, correctAnswer: key.answer, explanation: key.explanation };
      const userAnswer = input.userAnswers[question.id]?.trim().toLocaleLowerCase() ?? '';
      const correct = userAnswer === key.answer.trim().toLocaleLowerCase();
      return {
        ...answer,
        correct,
        correctAnswer: key.answer,
        explanation: key.explanation,
        feedback: correct ? 'Correct.' : userAnswer ? 'Review this answer and compare it with the explanation.' : 'No answer was submitted for this question.',
      };
    }),
  };
}

export function sealAnswerKey(value: unknown): string {
  const secret = process.env.ASSESSMENT_SECRET || process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GROQ_API_KEY;
  if (!secret) throw new Error('missing_assessment_secret');
  const key = createHash('sha256').update(secret).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}

export function unsealAnswerKey(token: string): unknown {
  const secret = process.env.ASSESSMENT_SECRET || process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GROQ_API_KEY;
  if (!secret) throw new Error('missing_assessment_secret');
  const [iv, tag, data] = token.split('.');
  if (!iv || !tag || !data || token.length > 30000) throw new Error('invalid_answer_key');
  const decipher = createDecipheriv('aes-256-gcm', createHash('sha256').update(secret).digest(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8')) as unknown;
}
