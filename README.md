# EduMentor AI

EduMentor AI turns subject syllabi, topic notes, and study documents into mock assessments with answer review and learning feedback. The original AI interview practice flow remains available as a separate experience.

## Features

- Generate a mock test from a topic, syllabus, or uploaded PDF, DOCX, and TXT document
- Preview and edit extracted document text before generating questions
- Choose 1–30 questions, difficulty, question types, optional timer, AI provider, and model
- Take timed or untimed assessments with navigation and saved answers
- Review scores, answers, explanations, and performance by topic
- Use Google Gemini or Groq through server-side provider integrations
- Continue the original interview practice at `/interview-practice`

## Requirements

- Node.js 20 or later
- An API key for at least one supported provider

## Setup

```bash
npm install
```

Copy `.env.example` to `.env.local` and configure at least one provider key:

```dotenv
GEMINI_API_KEY=your_gemini_key
GROQ_API_KEY=your_groq_key
ASSESSMENT_SECRET=your_random_32_byte_secret
```

The preserved interview practice API uses `GOOGLE_GENERATIVE_AI_API_KEY`; it can be the same Gemini key as `GEMINI_API_KEY`. `ASSESSMENT_SECRET` should be a stable random secret (for example, generate one with `openssl rand -hex 32`) so an in-progress assessment can be graded after a server restart or provider change. Never use a `NEXT_PUBLIC_` variable for provider keys.

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Assessment flow

1. Enter a topic or subject and paste the relevant material, or upload a PDF, DOCX, or TXT syllabus (up to 10 MB).
2. Review/edit the extracted text and configure the assessment.
3. Answer questions, navigate freely, and submit (or let the optional timer submit it).
4. Review results and topic feedback. Assessment records are saved in this browser's local storage.

Assessment questions are validated server-side. Correct answers and explanations are encrypted on the server and are not included in the pre-submission question response. All provider requests run in server route handlers; keys are never sent to the browser.

## API routes

| Endpoint | Purpose |
| --- | --- |
| `GET /api/providers` | Return supported models and whether each provider is configured (never returns keys) |
| `POST /api/assessments/extract` | Extract text from a syllabus document |
| `POST /api/assessments/generate` | Generate and validate mock test questions |
| `POST /api/assessments/grade` | Grade a submitted assessment and return feedback |
| `POST /api/parse-jd` | Existing interview job-description parsing |
| `POST /api/generate-questions` | Existing interview question generation |
| `POST /api/interview` | Existing interview conversation |
| `POST /api/evaluate` | Existing interview report generation |

## Development checks

```bash
npm run lint
npm run build
```

There is currently no automated test script in `package.json`.

## Storage and limitations

The project has no authentication or database. Interview sessions/reports and assessment history therefore remain browser-local, matching the existing persistence approach. Clearing browser storage removes that history. Assessment keys and provider keys are not stored in assessment records.
