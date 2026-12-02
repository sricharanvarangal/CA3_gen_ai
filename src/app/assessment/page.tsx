"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, BookOpen, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Download, FileText, GraduationCap, Loader2, RotateCcw, Sparkles, Upload, XCircle } from 'lucide-react';
import { loadAssessmentsFromFile, saveAssessment } from '@/lib/session';
import type { AIProvider, AssessmentConfig, AssessmentQuestion, AssessmentQuestionType, AssessmentRecord, AssessmentResult, TokenUsage } from '@/lib/types';

type ProviderInfo = { id: string; label: string; configured: boolean };
type View = 'configure' | 'test' | 'result';
const TYPE_LABELS: Record<AssessmentQuestionType, string> = { mcq: 'Multiple choice', true_false: 'True / false', short_answer: 'Short answer' };

function prettyTime(seconds: number) { return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`; }
function addTokenUsage(first?: TokenUsage, second?: TokenUsage): TokenUsage {
  const sum = (a: number | null | undefined, b: number | null | undefined) => a == null || b == null ? null : a + b;
  return { inputTokens: sum(first?.inputTokens, second?.inputTokens), outputTokens: sum(first?.outputTokens, second?.outputTokens), totalTokens: sum(first?.totalTokens, second?.totalTokens) };
}

export default function AssessmentPage() {
  const router = useRouter();
  const [view, setView] = useState<View>('configure');
  const [subject, setSubject] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [sourceKind, setSourceKind] = useState<AssessmentConfig['sourceKind']>('topic');
  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState<AssessmentConfig['difficulty']>('medium');
  const [questionTypes, setQuestionTypes] = useState<AssessmentQuestionType[]>(['mcq']);
  const [duration, setDuration] = useState('');
  const [provider, setProvider] = useState<AIProvider>('gemini');
  const [model, setModel] = useState('gemini-2.5-flash');
  const [providers, setProviders] = useState<Record<AIProvider, ProviderInfo[]>>({ gemini: [], groq: [] });
  const [record, setRecord] = useState<AssessmentRecord | null>(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [fileName, setFileName] = useState('');
  const [truncated, setTruncated] = useState(false);
  const hasTimer = remaining !== null;
  const submitRef = useRef<() => Promise<void>>(async () => {});
  const submittingRef = useRef(false);

  useEffect(() => {
    fetch('/api/providers').then((res) => res.json()).then((data) => {
      setProviders(data.providers);
      const preferred = data.providers.gemini?.[0];
      if (preferred) setModel(preferred.id);
    }).catch(() => setError('Could not load AI provider settings.'));
    void loadAssessmentsFromFile().then((history) => {
      const requestedId = new URLSearchParams(window.location.search).get('assessment');
      const active = (requestedId ? history.find((item) => item.id === requestedId) : undefined) ?? history.find((item) => !item.result);
      if (active) {
        setRecord(active);
        if (active.result) setView('result');
        else {
          setQuestionIndex(0);
          setView('test');
          setRemaining(active.config.durationMinutes ? Math.max(0, active.config.durationMinutes * 60 - Math.floor((Date.now() - active.startedAt) / 1000)) : null);
        }
      }
    });
  }, []);

  useEffect(() => {
    if (view !== 'test' || !hasTimer) return;
    const timer = window.setInterval(() => setRemaining((value) => {
      if (value === null) return null;
      if (value <= 1) { window.setTimeout(() => void submitRef.current(), 0); return 0; }
      return value - 1;
    }), 1000);
    return () => window.clearInterval(timer);
  }, [view, hasTimer]);

  const toggleType = (type: AssessmentQuestionType) => setQuestionTypes((current) => current.includes(type) ? current.filter((item) => item !== type) : [...current, type]);

  const uploadFile = async (file?: File) => {
    if (!file) return;
    setBusy(true); setError(''); setNotice('');
    const form = new FormData(); form.set('file', file);
    try {
      const response = await fetch('/api/assessments/extract', { method: 'POST', body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not read the file.');
      setSourceText(data.text); setFileName(data.fileName); setSourceKind('document'); setTruncated(Boolean(data.truncated));
      setNotice(data.truncated ? 'We extracted the first 50,000 characters. Review the text before generating.' : 'Document text extracted. Review or edit it before generating.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not read the file.'); }
    finally { setBusy(false); }
  };

  const generate = async () => {
    if (!subject.trim() || sourceText.trim().length < 30 || !questionTypes.length) { setError('Add a subject, at least 30 characters of study material, and one question type.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const config: AssessmentConfig = { subject: subject.trim(), sourceText: sourceText.trim(), sourceKind, count: Math.min(30, Math.max(1, Math.trunc(count))), difficulty, questionTypes, durationMinutes: duration ? Math.min(180, Math.max(1, Math.trunc(Number(duration)))) : undefined, provider, model };
      const response = await fetch('/api/assessments/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config) });
      const data = await response.json();
      if (!response.ok) {
        const retryAfter = response.headers.get('Retry-After');
        const retryHint = response.status === 429 && retryAfter ? ` Try again in about ${retryAfter} seconds.` : '';
        throw new Error(`${data.message || 'Could not generate questions.'}${retryHint}`);
      }
      const next: AssessmentRecord = { id: crypto.randomUUID(), title: data.title, config, questions: data.questions, answerKey: data.answerKey, answers: {}, startedAt: Date.now(), tokenUsage: data.tokenUsage };
      await saveAssessment(next); setRecord(next); setQuestionIndex(0); setRemaining(config.durationMinutes ? config.durationMinutes * 60 : null); setView('test');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not generate questions.'); }
    finally { setBusy(false); }
  };

  const answerQuestion = (questionId: string, answer: string) => {
    if (!record) return;
    const next = { ...record, answers: { ...record.answers, [questionId]: answer } };
    setRecord(next); void saveAssessment(next).catch((cause) => setError(cause instanceof Error ? cause.message : 'Could not save your answer locally.'));
  };

  const submitAssessment = useCallback(async (fromTimer = false) => {
    if (!record || submittingRef.current) return;
    if (!fromTimer && !window.confirm('Submit your assessment now? You can’t change your answers after submission.')) return;
    submittingRef.current = true; setBusy(true); setError('');
    try {
      const response = await fetch('/api/assessments/grade', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sourceText: record.config.sourceText, questions: record.questions.map(({ id, question, type, topic }) => ({ id, question, type, topic })), answerKey: record.answerKey, userAnswers: record.answers, provider: record.config.provider, model: record.config.model }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not grade the assessment.');
      const answers: AssessmentResult['answers'] = data.answers;
      const correct = answers.filter((answer: AssessmentResult['answers'][number]) => answer.correct).length;
      const topicMap = new Map<string, { correct: number; total: number }>();
      record.questions.forEach((question) => { const item = topicMap.get(question.topic) || { correct: 0, total: 0 }; item.total += 1; if (answers.find((answer) => answer.questionId === question.id)?.correct) item.correct += 1; topicMap.set(question.topic, item); });
      const result: AssessmentResult = { totalQuestions: record.questions.length, correct, incorrect: record.questions.length - correct - Object.values(record.answers).filter((answer) => answer.trim()).length, unanswered: record.questions.length - Object.values(record.answers).filter((answer) => answer.trim()).length, totalMarks: record.questions.length, scorePercentage: Math.round(correct / record.questions.length * 100), timeTakenSeconds: Math.max(0, Math.floor((Date.now() - record.startedAt) / 1000)), topicPerformance: [...topicMap.entries()].map(([topic, values]) => ({ topic, ...values })), feedback: data.feedback, answers, tokenUsage: data.tokenUsage };
      const completed = { ...record, completedAt: Date.now(), result };
      await saveAssessment(completed); setRecord(completed); setView('result');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not grade the assessment.'); }
    finally { setBusy(false); submittingRef.current = false; }
  }, [record]);
  useEffect(() => { submitRef.current = () => submitAssessment(true); }, [submitAssessment]);

  const newAssessment = () => { setRecord(null); setView('configure'); setQuestionIndex(0); setRemaining(null); setError(''); setNotice(''); setSourceText(''); setSubject(''); };
  const exportResult = () => {
    if (!record?.result) return;
    const output = { assessment: { id: record.id, title: record.title, subject: record.config.subject, startedAt: new Date(record.startedAt).toISOString(), completedAt: record.completedAt ? new Date(record.completedAt).toISOString() : null, result: record.result }, tokenUsage: { generation: record.tokenUsage ?? null, grading: record.result.tokenUsage ?? null, total: addTokenUsage(record.tokenUsage, record.result.tokenUsage) }, questions: record.questions.map((question, index) => ({ number: index + 1, ...question, userAnswer: record.answers[question.id] ?? '', ...(record.result?.answers.find((answer) => answer.questionId === question.id) ?? {}) })) };
    const blob = new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${record.title.replace(/[^a-z0-9-_]+/gi, '-')}-results.json`; anchor.click(); URL.revokeObjectURL(url);
  };

  const shellHeader = <header className="mb-8 flex items-center justify-between border-b border-white/10 pb-5"><Link href="/" className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl border border-indigo-400/20 bg-indigo-500/10"><GraduationCap className="h-5 w-5 text-indigo-300" /></span><span className="font-bold">EduMentor <span className="text-indigo-300">AI</span></span></Link><Link href="/" className="flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> Dashboard</Link></header>;
  const current: AssessmentQuestion | undefined = record?.questions[questionIndex];

  return <main className="min-h-screen bg-slate-950 px-4 py-7 text-white sm:px-6"><div className="mx-auto max-w-4xl">{shellHeader}
    {view === 'configure' && <>
      <div className="mb-7"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">Learning Assessment</p><h1 className="mt-2 text-3xl font-bold">Build a mock test</h1><p className="mt-2 text-slate-400">Share what you’re studying, then tune the assessment to your needs.</p></div>
      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <section className="space-y-5 rounded-2xl border border-white/10 bg-white/[0.035] p-5 sm:p-6">
          <div><label htmlFor="subject" className="mb-2 block text-sm font-semibold">Subject or topic</label><input id="subject" value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="e.g. Operating Systems" className="w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-sm outline-none focus:border-indigo-400" /></div>
          <div><div className="mb-2 flex items-center justify-between gap-2"><label htmlFor="source" className="text-sm font-semibold">Study material</label><label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300 hover:bg-white/10"><Upload className="h-3.5 w-3.5" /> Upload document<input type="file" accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" onChange={(event) => uploadFile(event.target.files?.[0])} /></label></div><div className="mb-3 flex gap-2">{([{ value: 'topic', label: 'Topic notes' }, { value: 'syllabus', label: 'Subject syllabus' }] as const).map((item) => <button type="button" key={item.value} onClick={() => { setSourceKind(item.value); setFileName(''); }} className={`rounded-lg px-3 py-2 text-xs ${sourceKind === item.value ? 'bg-indigo-500/15 text-indigo-200' : 'bg-white/5 text-slate-400'}`}>{item.label}</button>)}</div>{fileName && <p className="mb-2 flex items-center gap-2 text-xs text-cyan-300"><FileText className="h-3.5 w-3.5" />{fileName} <button aria-label="Remove uploaded document name" onClick={() => { setFileName(''); setSourceKind('syllabus'); }}><XCircle className="h-3.5 w-3.5" /></button></p>}<textarea id="source" value={sourceText} onChange={(event) => { setSourceText(event.target.value); if (sourceKind === 'document' && fileName) setSourceKind('syllabus'); }} maxLength={50000} placeholder="Paste a topic outline, learning objectives, or syllabus content here. Questions will stay within this material." className="min-h-52 w-full resize-y rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-sm leading-6 outline-none placeholder:text-slate-600 focus:border-indigo-400" /><div className="mt-1 flex justify-between text-xs text-slate-500"><span>{sourceText.length} / 50,000 characters {truncated && '· extracted text was shortened'}</span><span>{sourceKind === 'document' ? 'Uploaded document' : sourceKind === 'syllabus' ? 'Subject syllabus' : 'Topic content'}</span></div></div>
          {notice && <p role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 px-4 py-3 text-sm text-emerald-300">{notice}</p>}{error && <p role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/5 px-4 py-3 text-sm text-rose-300">{error}</p>}
        </section>
        <section className="space-y-5 rounded-2xl border border-white/10 bg-white/[0.035] p-5 sm:p-6">
          <div><label className="mb-2 block text-sm font-semibold" htmlFor="count">Number of questions</label><input id="count" type="number" min={1} max={30} step={1} value={count} onChange={(event) => setCount(Math.min(30, Math.max(1, Math.trunc(Number(event.target.value) || 1))))} className="w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-sm" /></div>
          <div><label className="mb-2 block text-sm font-semibold" htmlFor="difficulty">Difficulty</label><select id="difficulty" value={difficulty} onChange={(event) => setDifficulty(event.target.value as AssessmentConfig['difficulty'])} className="w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-sm"><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option><option value="mixed">Mixed</option></select></div>
          <fieldset><legend className="mb-2 text-sm font-semibold">Question types</legend><div className="space-y-2">{(Object.keys(TYPE_LABELS) as AssessmentQuestionType[]).map((type) => <label key={type} className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/5 bg-slate-900/70 px-3 py-2.5 text-sm text-slate-300"><input type="checkbox" checked={questionTypes.includes(type)} onChange={() => toggleType(type)} className="accent-indigo-400" />{TYPE_LABELS[type]}</label>)}</div></fieldset>
          <div><label className="mb-2 block text-sm font-semibold" htmlFor="duration">Test duration <span className="font-normal text-slate-500">(optional minutes)</span></label><input id="duration" type="number" min={1} max={180} step={1} value={duration} onChange={(event) => setDuration(event.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="No time limit" className="w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3"><div><label className="mb-2 block text-sm font-semibold" htmlFor="provider">AI provider</label><select id="provider" value={provider} onChange={(event) => { const next = event.target.value as AIProvider; setProvider(next); if (providers[next][0]) setModel(providers[next][0].id); }} className="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-3 text-sm"><option value="gemini">Google Gemini</option><option value="groq">Groq</option></select></div><div><label className="mb-2 block text-sm font-semibold" htmlFor="model">Model</label><select id="model" value={model} onChange={(event) => setModel(event.target.value)} className="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-3 text-sm">{providers[provider].map((item) => <option key={item.id} value={item.id}>{item.label}{!item.configured ? ' · key needed' : ''}</option>)}</select></div></div>
          <button onClick={generate} disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-3.5 font-semibold transition hover:bg-indigo-400 disabled:cursor-wait disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{busy ? 'Preparing your questions…' : 'Generate mock test'}</button>
        </section>
      </div>
    </>}

    {view === 'test' && record && current && <section className="mx-auto max-w-3xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">{record.config.subject}</p><h1 className="mt-1 text-2xl font-bold">{record.title}</h1></div>{remaining !== null && <div className={`flex items-center gap-2 rounded-xl border px-4 py-2 font-mono text-lg ${remaining < 60 ? 'border-rose-400/30 text-rose-300' : 'border-white/10 text-slate-200'}`}><Clock3 className="h-4 w-4" />{prettyTime(remaining)}</div>}</div>
      <div className="mb-4 flex items-center justify-between text-sm text-slate-400"><span>Question {questionIndex + 1} of {record.questions.length}</span><span>{Object.values(record.answers).filter((answer) => answer.trim()).length} answered</span></div><div className="mb-6 h-1.5 overflow-hidden rounded-full bg-white/5"><div className="h-full rounded-full bg-indigo-400 transition-all" style={{ width: `${(questionIndex + 1) / record.questions.length * 100}%` }} /></div>
      <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5 sm:p-8"><div className="mb-5 flex flex-wrap gap-2"><span className="rounded-full bg-indigo-500/10 px-3 py-1 text-xs text-indigo-200">{TYPE_LABELS[current.type]}</span><span className="rounded-full bg-white/5 px-3 py-1 text-xs capitalize text-slate-300">{current.difficulty}</span><span className="rounded-full bg-white/5 px-3 py-1 text-xs text-slate-400">{current.topic}</span></div><h2 className="text-xl font-semibold leading-8">{current.question}</h2>
        {current.type === 'short_answer' ? <textarea aria-label="Your answer" value={record.answers[current.id] || ''} onChange={(event) => answerQuestion(current.id, event.target.value)} rows={5} placeholder="Write your answer…" className="mt-6 w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-sm leading-6 outline-none focus:border-indigo-400" /> : <div className="mt-6 space-y-3">{current.options.map((option) => <label key={option} className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3.5 text-sm transition ${record.answers[current.id] === option ? 'border-indigo-400/50 bg-indigo-500/10 text-white' : 'border-white/10 bg-slate-900/60 text-slate-300 hover:bg-slate-900'}`}><input type="radio" name={current.id} value={option} checked={record.answers[current.id] === option} onChange={() => answerQuestion(current.id, option)} className="accent-indigo-400" />{option}</label>)}</div>}
      </div>
      <div className="my-5 grid grid-cols-5 gap-2 sm:grid-cols-10">{record.questions.map((question, index) => <button key={question.id} onClick={() => setQuestionIndex(index)} aria-label={`Go to question ${index + 1}${record.answers[question.id] ? ', answered' : ', unanswered'}`} className={`relative h-10 rounded-lg text-sm ${index === questionIndex ? 'bg-indigo-500 text-white' : record.answers[question.id]?.trim() ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/5 text-slate-500'}`}>{index + 1}{!record.answers[question.id]?.trim() && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-400" />}</button>)}</div>
      {error && <p role="alert" className="mb-4 rounded-xl border border-rose-400/20 bg-rose-400/5 px-4 py-3 text-sm text-rose-300">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3"><button onClick={() => setQuestionIndex((index) => Math.max(0, index - 1))} disabled={questionIndex === 0} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-3 text-sm disabled:opacity-40"><ChevronLeft className="h-4 w-4" />Previous</button>{questionIndex < record.questions.length - 1 ? <button onClick={() => setQuestionIndex((index) => Math.min(record.questions.length - 1, index + 1))} className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold hover:bg-indigo-400">Next<ChevronRight className="h-4 w-4" /></button> : <button disabled={busy} onClick={() => void submitAssessment(false)} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold hover:bg-emerald-500 disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{busy ? 'Submitting…' : 'Submit assessment'}</button>}</div>
      {questionIndex < record.questions.length - 1 && <button disabled={busy} onClick={() => void submitAssessment(false)} className="mt-3 w-full rounded-xl border border-white/10 px-4 py-3 text-sm text-slate-300 hover:bg-white/5 disabled:opacity-50">Submit assessment</button>}
    </section>}

    {view === 'result' && record?.result && <section className="mx-auto max-w-3xl"><div className="mb-7 flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">Assessment complete</p><h1 className="mt-2 text-3xl font-bold">Here’s what you learned</h1><p className="mt-2 text-slate-400">{record.config.subject} · {record.result.timeTakenSeconds ? prettyTime(record.result.timeTakenSeconds) : 'Time not recorded'}</p></div><button onClick={newAssessment} className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold hover:bg-indigo-400"><RotateCcw className="h-4 w-4" />New assessment</button></div>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">{[{ label: 'Score', value: `${record.result.scorePercentage}%` }, { label: 'Correct', value: `${record.result.correct}/${record.result.totalQuestions}` }, { label: 'Incorrect', value: String(record.result.incorrect) }, { label: 'Unanswered', value: String(record.result.unanswered) }].map((metric) => <div key={metric.label} className="rounded-xl border border-white/10 bg-white/[0.035] p-4"><p className="text-2xl font-bold">{metric.value}</p><p className="mt-1 text-xs text-slate-400">{metric.label}</p></div>)}</div>
      {(() => { const usage = addTokenUsage(record.tokenUsage, record.result.tokenUsage); return <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.035] p-5"><div><h2 className="font-semibold">AI token usage</h2><p className="mt-1 text-sm text-slate-400">{usage.totalTokens === null ? 'Usage was not reported by the provider' : `${usage.totalTokens.toLocaleString()} tokens consumed`}{usage.inputTokens !== null && usage.outputTokens !== null ? ` · ${usage.inputTokens.toLocaleString()} input, ${usage.outputTokens.toLocaleString()} output` : ''}</p><p className="mt-1 text-xs text-slate-500">Includes question generation and grading.</p></div><button onClick={exportResult} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-white/5"><Download className="h-4 w-4" />Download JSON</button></div>; })()}
      <div className="mb-5 rounded-2xl border border-white/10 bg-white/[0.035] p-5"><h2 className="font-semibold">Learning feedback</h2><p className="mt-3 text-sm leading-7 text-slate-300">{record.result.feedback}</p></div>
      <div className="mb-6 rounded-2xl border border-white/10 bg-white/[0.035] p-5"><h2 className="font-semibold">Performance by topic</h2><div className="mt-4 space-y-4">{record.result.topicPerformance.map((topic) => <div key={topic.topic}><div className="mb-1.5 flex justify-between gap-3 text-sm"><span className="text-slate-300">{topic.topic}</span><span className="text-slate-400">{topic.correct}/{topic.total} correct</span></div><div className="h-1.5 rounded-full bg-white/5"><div className="h-full rounded-full bg-cyan-400" style={{ width: `${topic.correct / topic.total * 100}%` }} /></div></div>)}</div><p className="mt-5 text-sm text-slate-400"><BookOpen className="mr-1.5 inline h-4 w-4" />Review the explanations below to choose what to study next.</p></div>
      <h2 className="mb-3 text-lg font-semibold">Question review</h2><div className="space-y-3">{record.questions.map((question, index) => { const grade = record.result?.answers.find((answer) => answer.questionId === question.id); const questionJson = { number: index + 1, ...question, userAnswer: record.answers[question.id] ?? '', ...(grade ?? {}) }; return <article key={question.id} className="rounded-2xl border border-white/10 bg-white/[0.035] p-5"><div className="flex items-start gap-3"><span className="mt-0.5 text-xs font-semibold text-slate-500">{String(index + 1).padStart(2, '0')}</span><div className="min-w-0 flex-1"><div className="flex items-center gap-2">{grade?.correct ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : <XCircle className="h-4 w-4 shrink-0 text-rose-400" />}<p className="font-medium leading-6">{question.question}</p></div><p className="mt-3 text-xs uppercase tracking-wide text-slate-500">Your answer</p><p className="mt-1 text-sm text-slate-300">{record.answers[question.id] || 'No answer submitted'}</p><p className="mt-3 text-xs uppercase tracking-wide text-emerald-300">Correct answer</p><p className="mt-1 text-sm text-slate-200">{grade?.correctAnswer}</p><p className="mt-3 text-xs uppercase tracking-wide text-slate-500">Explanation</p><p className="mt-1 text-sm leading-6 text-slate-400">{grade?.explanation}</p>{grade?.feedback && <p className="mt-3 rounded-lg bg-indigo-500/5 px-3 py-2 text-sm leading-6 text-indigo-200">{grade.feedback}</p>}<details className="mt-4"><summary className="cursor-pointer text-xs font-medium text-indigo-300">Show question JSON</summary><pre className="mt-2 max-h-72 overflow-auto rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-300">{JSON.stringify(questionJson, null, 2)}</pre></details></div></div></article>; })}</div>
      <div className="mt-7 text-center"><button onClick={() => router.push('/')} className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">Return to dashboard <ArrowRight className="h-4 w-4" /></button></div>
    </section>}
  </div></main>;
}
