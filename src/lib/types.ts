// Shared TypeScript types for EduMentor AI and the preserved interview experience.

export interface JDContext {
  roleTitle: string;
  experienceLevel: string;
  skills: string[];
  companyContext: string;
  interviewStyle: string;
  keyTopics: string[];
}

export interface Question {
  id: string;
  topic: string;
  question: string;
  difficulty: 'easy' | 'medium' | 'hard';
  type: 'technical' | 'behavioral' | 'system-design';
  followUpHints: string[];
}

export interface QuestionBank {
  questions: Question[];
}

export interface InterviewSession {
  candidateName: string;
  jdContext: JDContext;
  questionBank: QuestionBank;
}

export interface QuestionFeedback {
  questionId: string;
  question: string;
  score: number;
  whatWasSaid: string;
  idealAnswer: string;
  improvement: string;
}

export interface FullReport {
  overallScore: number;
  technicalDepth: number;
  communication: number;
  relevance: number;
  confidence: number;
  strengths: string[];
  weaknesses: string[];
  detailedFeedback: string;
  questionFeedback: QuestionFeedback[];
}

export type AssessmentDifficulty = 'easy' | 'medium' | 'hard' | 'mixed';
export type AssessmentQuestionType = 'mcq' | 'true_false' | 'short_answer';
export type AIProvider = 'gemini' | 'groq';

export interface AssessmentQuestion {
  id: string;
  question: string;
  type: AssessmentQuestionType;
  options: string[];
  difficulty: Exclude<AssessmentDifficulty, 'mixed'>;
  topic: string;
}

export interface AssessmentConfig {
  subject: string;
  sourceText: string;
  sourceKind: 'topic' | 'syllabus' | 'document';
  count: number;
  difficulty: AssessmentDifficulty;
  questionTypes: AssessmentQuestionType[];
  durationMinutes?: number;
  provider: AIProvider;
  model: string;
}

export interface AssessmentRecord {
  id: string;
  title: string;
  config: AssessmentConfig;
  questions: AssessmentQuestion[];
  answerKey: string;
  answers: Record<string, string>;
  startedAt: number;
  tokenUsage?: TokenUsage;
  completedAt?: number;
  result?: AssessmentResult;
}

export interface AssessmentResult {
  totalQuestions: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  totalMarks: number;
  scorePercentage: number;
  timeTakenSeconds: number;
  topicPerformance: { topic: string; correct: number; total: number }[];
  feedback: string;
  answers: {
    questionId: string;
    correct: boolean;
    correctAnswer: string;
    explanation: string;
    feedback: string;
  }[];
  tokenUsage?: TokenUsage;
}

export interface TokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}
