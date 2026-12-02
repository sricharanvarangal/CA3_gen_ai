import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';
import { rateLimit } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_TEXT = 50000;

export async function POST(request: Request) {
  const limited = rateLimit(request, 'assessment-extract', 30);
  if (limited) return limited;
  try {
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) return Response.json({ message: 'Choose a PDF, DOCX, or TXT file.' }, { status: 400 });
    if (file.size === 0 || file.size > MAX_BYTES) return Response.json({ message: 'File must be under 10 MB and contain data.' }, { status: 400 });
    const extension = file.name.split('.').pop()?.toLowerCase();
    const allowed = ['pdf', 'docx', 'txt'];
    if (!extension || !allowed.includes(extension)) return Response.json({ message: 'Supported formats are PDF, DOCX, and TXT.' }, { status: 415 });
    const buffer = Buffer.from(await file.arrayBuffer());
    let text: string;
    if (extension === 'pdf') text = (await pdfParse(buffer)).text;
    else if (extension === 'docx') text = (await mammoth.extractRawText({ buffer })).value;
    else text = buffer.toString('utf8');
    text = text.replace(/\u0000/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    if (text.length < 30) return Response.json({ message: 'No usable text was found. Try another file or paste the syllabus manually.' }, { status: 422 });
    return Response.json({ text: text.slice(0, MAX_TEXT), truncated: text.length > MAX_TEXT, fileName: file.name });
  } catch (error) {
    console.error('[assessment-extract] Document extraction failed:', error instanceof Error ? error.message.slice(0, 200) : 'unknown error');
    return Response.json({ message: 'We could not read that file. Try another document or paste the syllabus text.' }, { status: 422 });
  }
}
