import { providerModelsFor } from '@/lib/server/ai-provider';

export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ providers: {
    gemini: providerModelsFor('gemini'),
    groq: providerModelsFor('groq'),
  } });
}
