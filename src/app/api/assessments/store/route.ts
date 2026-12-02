import { z } from 'zod';
import { deleteAssessmentRecord, readAssessmentRecords, writeAssessmentRecord } from '@/lib/server/assessment-store';
import type { AssessmentRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

const RecordSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).max(200),
  config: z.object({ subject: z.string().max(120) }).passthrough(),
  questions: z.array(z.object({ id: z.string(), question: z.string() }).passthrough()).min(1).max(30),
  answerKey: z.string().max(30000),
  answers: z.record(z.string(), z.string().max(5000)),
  startedAt: z.number(),
}).passthrough();

export async function GET() {
  try {
    return Response.json({ records: await readAssessmentRecords() });
  } catch {
    return Response.json({ message: 'Could not read data/assessments.json.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const parsed = RecordSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: 'Assessment record is invalid.' }, { status: 400 });
  try {
    await writeAssessmentRecord(parsed.data as unknown as AssessmentRecord);
    return Response.json({ saved: true });
  } catch {
    return Response.json({ message: 'Could not write data/assessments.json.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get('id');
  if (!id || !z.string().uuid().safeParse(id).success) return Response.json({ message: 'A valid assessment id is required.' }, { status: 400 });
  try {
    await deleteAssessmentRecord(id);
    return Response.json({ deleted: true });
  } catch {
    return Response.json({ message: 'Could not update data/assessments.json.' }, { status: 500 });
  }
}
