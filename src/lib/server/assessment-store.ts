import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AssessmentRecord } from '@/lib/types';

const dataDirectory = path.join(process.cwd(), 'data');
const dataFile = path.join(dataDirectory, 'assessments.json');
let writeQueue: Promise<void> = Promise.resolve();

export async function readAssessmentRecords(): Promise<AssessmentRecord[]> {
  try {
    const contents = (await readFile(dataFile, 'utf8')).replace(/^\uFEFF/, '');
    const parsed: unknown = JSON.parse(contents);
    return Array.isArray(parsed) ? parsed as AssessmentRecord[] : [];
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return [];
    throw error;
  }
}

export function writeAssessmentRecord(record: AssessmentRecord): Promise<void> {
  const operation = writeQueue.then(async () => {
    const records = (await readAssessmentRecords()).filter((item) => item.id !== record.id);
    records.unshift(record);
    await mkdir(dataDirectory, { recursive: true });
    const temporaryFile = `${dataFile}.tmp`;
    await writeFile(temporaryFile, `${JSON.stringify(records.slice(0, 50), null, 2)}\n`, 'utf8');
    await rename(temporaryFile, dataFile);
  });
  writeQueue = operation.catch(() => undefined);
  return operation;
}

export function deleteAssessmentRecord(id: string): Promise<void> {
  const operation = writeQueue.then(async () => {
    const records = (await readAssessmentRecords()).filter((item) => item.id !== id);
    await mkdir(dataDirectory, { recursive: true });
    const temporaryFile = `${dataFile}.tmp`;
    await writeFile(temporaryFile, `${JSON.stringify(records, null, 2)}\n`, 'utf8');
    await rename(temporaryFile, dataFile);
  });
  writeQueue = operation.catch(() => undefined);
  return operation;
}
