"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, BookOpen, Bot, CheckCircle2, ClipboardList, Clock3, FileUp, GraduationCap, Sparkles, Trash2 } from 'lucide-react';
import { deleteAssessment, loadAssessmentsFromFile } from '@/lib/session';
import type { AssessmentRecord } from '@/lib/types';

const steps = [
  { icon: FileUp, title: 'Add your syllabus', description: 'Paste a topic or upload a PDF, DOCX, or TXT syllabus.' },
  { icon: Sparkles, title: 'Build a mock test', description: 'Choose question count, difficulty, format, and AI model.' },
  { icon: ClipboardList, title: 'Take the assessment', description: 'Work through questions at your pace, with an optional timer.' },
  { icon: CheckCircle2, title: 'Learn from results', description: 'Review answers, explanations, and topic performance.' },
];

export default function HomePage() {
  const [records, setRecords] = useState<AssessmentRecord[]>([]);
  useEffect(() => {
    let mounted = true;
    void loadAssessmentsFromFile().then((items) => { if (mounted) setRecords(items); });
    return () => { mounted = false; };
  }, []);
  const completed = records.filter((record) => record.result);
  const average = completed.length ? Math.round(completed.reduce((total, record) => total + (record.result?.scorePercentage ?? 0), 0) / completed.length) : null;
  const removeAssessment = async (id: string) => {
    if (!window.confirm('Delete this assessment and its saved answers and results?')) return;
    try { await deleteAssessment(id); setRecords(await loadAssessmentsFromFile()); }
    catch { window.alert('Could not update data/assessments.json.'); }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="fixed inset-0 pointer-events-none overflow-hidden"><div className="absolute -top-32 left-1/3 w-[600px] h-[500px] rounded-full bg-indigo-600/10 blur-[130px]" /><div className="absolute bottom-0 right-0 w-[360px] h-[360px] rounded-full bg-cyan-500/5 blur-[110px]" /></div>
      <div className="relative mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="flex items-center justify-between border-b border-white/10 pb-5">
          <Link href="/" className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl border border-indigo-400/20 bg-indigo-500/10"><GraduationCap className="h-5 w-5 text-indigo-300" /></span><span className="text-lg font-bold tracking-tight">EduMentor <span className="text-indigo-300">AI</span></span></Link>
          <Link href="/interview-practice" className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-slate-300 transition hover:bg-white/[0.08]">Interview practice</Link>
        </header>

        <section className="grid gap-10 py-14 md:grid-cols-[1.2fr_0.8fr] md:items-center md:py-20">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-indigo-400/20 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-200"><Sparkles className="h-3.5 w-3.5" /> Your AI-powered study partner</div>
            <h1 className="max-w-2xl text-4xl font-bold leading-tight tracking-tight sm:text-5xl">Learn with focus.<br /><span className="bg-gradient-to-r from-indigo-300 to-cyan-300 bg-clip-text text-transparent">Practice with purpose.</span></h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-400">Turn class notes and subject syllabi into thoughtful mock tests. Get clear feedback that helps you know what to study next.</p>
            <Link href="/assessment" className="mt-8 inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-3.5 font-semibold text-white shadow-lg shadow-indigo-950/60 transition hover:bg-indigo-400">Create an assessment <ArrowRight className="h-4 w-4" /></Link>
          </motion.div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5"><span className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-400/10"><BookOpen className="h-5 w-5 text-cyan-300" /></span><p className="mt-5 text-2xl font-bold">{records.length}</p><p className="mt-1 text-sm text-slate-400">Assessments created</p></div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5"><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-400/10"><CheckCircle2 className="h-5 w-5 text-emerald-300" /></span><p className="mt-5 text-2xl font-bold">{average === null ? '—' : `${average}%`}</p><p className="mt-1 text-sm text-slate-400">Average score</p></div>
          </div>
        </section>

        <section className="mb-12">
          <div className="mb-5 flex items-end justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">A simple study loop</p><h2 className="mt-2 text-2xl font-bold">From syllabus to confidence</h2></div><span className="hidden text-sm text-slate-500 sm:block">Your answers save automatically</span></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{steps.map(({ icon: Icon, title, description }, i) => <div key={title} className="rounded-2xl border border-white/10 bg-white/[0.035] p-5"><div className="flex items-center justify-between"><Icon className="h-5 w-5 text-indigo-300" /><span className="text-xs font-semibold text-slate-600">0{i + 1}</span></div><h3 className="mt-5 font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-400">{description}</p></div>)}</div>
        </section>

        <section className="mb-10 rounded-2xl border border-white/10 bg-white/[0.035] p-5 sm:p-6">
          <div className="mb-5 flex items-center justify-between"><div><h2 className="text-lg font-semibold">Recent assessments</h2><p className="mt-1 text-sm text-slate-400">Pick up where you left off or review a score.</p></div><Link href="/assessment" className="text-sm font-medium text-indigo-300 hover:text-indigo-200">New assessment <ArrowRight className="ml-1 inline h-4 w-4" /></Link></div>
          {!records.length ? <div className="rounded-xl border border-dashed border-white/10 px-5 py-10 text-center"><Bot className="mx-auto h-7 w-7 text-slate-600" /><p className="mt-3 font-medium text-slate-300">Your study history starts here</p><p className="mt-1 text-sm text-slate-500">Create a mock test to see your progress and feedback.</p></div> : <div className="space-y-2">{records.map((record) => <div key={record.id} className="flex flex-col justify-between gap-3 rounded-xl border border-white/5 bg-slate-900/70 p-4 transition hover:border-indigo-400/30 hover:bg-slate-900 sm:flex-row sm:items-center"><Link href={`/assessment?assessment=${encodeURIComponent(record.id)}`} className="min-w-0 flex-1"><p className="font-medium">{record.title}</p><p className="mt-1 flex items-center gap-2 text-xs text-slate-500"><Clock3 className="h-3 w-3" />{new Date(record.startedAt).toLocaleDateString()} · {record.questions.length} questions</p></Link><div className="flex items-center gap-3"><span className={`w-fit rounded-full px-3 py-1 text-xs font-medium ${record.result ? 'bg-emerald-500/10 text-emerald-300' : 'bg-amber-500/10 text-amber-300'}`}>{record.result ? `${record.result.scorePercentage}% · Complete` : 'In progress'}</span><button type="button" onClick={() => removeAssessment(record.id)} aria-label={`Delete ${record.title}`} title="Delete assessment" className="rounded-lg border border-white/10 p-2 text-slate-400 transition hover:border-rose-400/30 hover:bg-rose-500/10 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button></div></div>)}</div>}
        </section>
        <footer className="border-t border-white/10 py-6 text-center text-xs text-slate-600">EduMentor AI · Learn at your own pace</footer>
      </div>
    </main>
  );
}
