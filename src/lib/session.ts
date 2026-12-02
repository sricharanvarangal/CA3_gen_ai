import type { InterviewSession, FullReport, AssessmentRecord } from './types';

const SESSION_KEY = 'ai_interview_session';
const REPORT_KEY = 'ai_interview_report';
const ASSESSMENTS_KEY = 'edumentor_assessments';

export function saveSession(session: InterviewSession): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function loadSession(): InterviewSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as InterviewSession) : null;
  } catch {
    return null;
  }
}

export function saveReport(report: FullReport): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(REPORT_KEY, JSON.stringify(report));
}

export function loadReport(): FullReport | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(REPORT_KEY);
    return raw ? (JSON.parse(raw) as FullReport) : null;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(REPORT_KEY);
}

export function loadAssessments(): AssessmentRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ASSESSMENTS_KEY);
    return raw ? (JSON.parse(raw) as AssessmentRecord[]) : [];
  } catch {
    return [];
  }
}

export async function loadAssessmentsFromFile(): Promise<AssessmentRecord[]> {
  try {
    const response = await fetch('/api/assessments/store', { cache: 'no-store' });
    if (!response.ok) throw new Error('Assessment file could not be read.');
    const data = await response.json() as { records: AssessmentRecord[] };
    const cached = loadAssessments();
    if (!data.records.length && cached.length) {
      for (const record of cached) {
        await fetch('/api/assessments/store', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(record) });
      }
      return cached;
    }
    if (typeof window !== 'undefined') localStorage.setItem(ASSESSMENTS_KEY, JSON.stringify(data.records));
    return data.records;
  } catch {
    return loadAssessments();
  }
}

export async function saveAssessment(record: AssessmentRecord): Promise<void> {
  if (typeof window === 'undefined') return;
  const records = loadAssessments().filter((item) => item.id !== record.id);
  localStorage.setItem(ASSESSMENTS_KEY, JSON.stringify([record, ...records].slice(0, 50)));
  const response = await fetch('/api/assessments/store', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(record) });
  if (!response.ok) {
    const data = await response.json().catch(() => null) as { message?: string } | null;
    throw new Error(data?.message || 'Could not save assessment to data/assessments.json.');
  }
}

export async function deleteAssessment(id: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const records = loadAssessments().filter((item) => item.id !== id);
  localStorage.setItem(ASSESSMENTS_KEY, JSON.stringify(records));
  const response = await fetch(`/api/assessments/store?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!response.ok) throw new Error('Could not delete assessment from data/assessments.json.');
}
