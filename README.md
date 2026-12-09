# Fitline

Fitline compares one resume against several job postings. You upload a resume, add the postings you are considering, and ask questions such as "What skills am I missing for this role?" or "How does my experience align with Job #2?". Each posting also gets a match score with matched skills, missing skills and a one-line verdict.

- [Quick setup](#a-quick-setup)
- [Architecture overview](#b-architecture-overview)
- [Productionizing and scaling](#c-productionizing-scaling-and-deploying-on-a-hyper-scaler)
- [RAG / LLM approach and decisions](#d-rag--llm-approach-and-decisions)
- [Key technical decisions](#e-key-technical-decisions-and-why)
- [Engineering standards](#f-engineering-standards-followed-and-skipped)
- [How AI tools were used](#g-how-ai-tools-were-used)
- [What I would do differently](#h-what-i-would-do-differently-with-more-time)
- [Screenshots](#screenshots)

## a. Quick setup

Requirements: [Bun](https://bun.sh) 1.x (Node 20+ also works for the tooling).

```sh
git clone <this-repository-url>
cd <repository-name>
bun install
bun run dev        # http://localhost:8080
```

Other commands:

```sh
bun run test       # unit tests (Vitest)
bun run lint       # ESLint
bun run build      # production build
```

Configuration:

| Variable                                                                                                                                                                                                                     | Where it is used | Notes                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------ |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID`                                                                                                                                             | Browser          | Publishable values only, already in `.env` |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`                                                                                                                                                                                   | Server           | Same values, read by the server code       |
| The database, sign-in and file storage are a hosted backend (Postgres with row-level security, email and password accounts, a private storage bucket). The schema is in `drizzle/migrations/0000_create_fitline_tables.sql`. |

Using the app:

1. Create an account at `/auth` and confirm the email.
2. In `/app`, add a resume (PDF, `.docx`, `.txt`, `.md` or pasted text) and check the text preview.
3. Add job postings. They are numbered Job #1, Job #2, and so on.
4. Ask questions in the chat, optionally focused on one posting.

## b. Architecture overview

```text
 Browser (React 19, TanStack Router / Query)
 ┌─────────────────────────────────────────────────────────────┐
 │ Documents panel        Fit overview         Chat panel      │
 │  - file → text          - score cards        - NDJSON reader│
 │    (pdf.js, mammoth)    - ranking                           │
 └──────┬──────────────────────┬───────────────────────┬───────┘
        │ rows under RLS       │ server function       │ POST /api/chat
        │ (user's own token)   │ analyzeJob            │ (bearer token)
        ▼                      ▼                       ▼
 ┌──────────────┐     ┌────────────────────────────────────────┐
 │ Postgres     │◄────│ Server (TanStack Start on a Workers     │
 │  resumes     │     │ runtime)                                │
 │  job_postings│     │  - verifies the caller                  │
 │  chat_messages     │  - loads resume + postings + history    │
 │ Storage      │     │  - builds the prompt, trims long docs   │
 │  resumes/    │     │  - streams the model response           │
 └──────────────┘     └───────────────────┬────────────────────┘
                                          ▼
                              AI gateway → openai/gpt-6-astra
```

Main pieces:

| Path                                | Role                                                       |
| ----------------------------------- | ---------------------------------------------------------- |
| `src/routes/_authenticated/app.tsx` | The signed-in workspace                                    |
| `src/components/workspace/`         | Documents panel, document dialog, fit overview, chat panel |
| `src/lib/extract-text.ts`           | Reads text from PDF, Word and text files in the browser    |
| `src/lib/workspace-queries.ts`      | Reads and writes of resumes, postings and messages         |
| `src/lib/jobs.functions.ts`         | Server function that scores one posting                    |
| `src/lib/analysis.server.ts`        | Prompt building, scoring call, gateway error mapping       |
| `src/routes/api/chat.ts`            | Streaming chat endpoint                                    |
| `src/lib/job-reference.ts`          | Maps "Job #2" in a question to a posting                   |
| `src/lib/limits.ts`                 | Document length limits                                     |

Data model: three tables (`resumes`, `job_postings`, `chat_messages`), each with a `user_id` and a row-level security policy that allows a user to touch only their own rows. Original resume files go to a private bucket in a per-user folder. The fit summary is stored as JSON on the posting.

Two request flows:

- **Scoring a posting.** The browser calls `analyzeJob`. The server loads the posting and the latest resume, asks the model for a strict JSON object (title, company, score 0–100, up to six matched skills, up to six missing skills, verdict), validates it with Zod, clamps the score and saves it on the posting.
- **Chat.** The browser posts the question and the selected posting to `/api/chat`. The server verifies the token, loads the resume, all postings and the last ten messages, works out which posting the question is about, and streams the answer back as NDJSON lines (`delta`, `error`, `done`). The question and the answer are saved once the answer is complete.

## c. Productionizing, scaling and deploying on a hyper-scaler

The app is already stateless on the server, which is the main prerequisite. What is still missing:

**Deployment**

- **Cloudflare** is the shortest path, because the build targets a Workers runtime: Workers for the server, Hyperdrive in front of Postgres, R2 for files, AI Gateway for model calls.
- **AWS**: the server on Lambda with response streaming or on ECS Fargate behind an ALB, RDS or Aurora Postgres with RDS Proxy, S3 for files, Cognito or the current auth service, Bedrock or a direct provider key for the model, CloudFront in front.
- **GCP**: Cloud Run (streams natively), Cloud SQL, Cloud Storage, Vertex AI. **Azure**: Container Apps, Azure Database for PostgreSQL, Blob Storage, Azure OpenAI.
- Infrastructure as code (Terraform or the provider's equivalent), separate dev, staging and production environments, and secrets in the provider's secret manager.

**Scale**

- Each chat request currently sends the whole resume and every posting. Cost and latency grow with the number of postings, so this is the first thing to change: send only the focused posting in full plus the stored fit summaries of the others, or move to retrieval (section d).
- Scoring runs inside the request. With many postings it should go to a queue (SQS, Cloud Tasks, Cloudflare Queues) with retries and a status column.
- Prompt caching for the document block, since it repeats across questions.
- Connection pooling for Postgres, and pagination of chat history in the UI.

**Reliability and safety**

- Per-user rate limits and a daily token budget on the AI endpoints. There are none today.
- Timeouts, one retry with backoff, and a fallback model when the primary fails.
- File size and type checks on the server, not only in the browser, and malware scanning of uploads.
- Data retention and deletion (a resume is personal data): delete account, export data, storage lifecycle rules, region pinning.
- Email confirmation and password reset flows tested end to end; they were not exercised during development.

**Operations**

- CI that runs lint, typecheck and tests on every pull request, and a deploy pipeline with a rollback path.
- Structured logs, traces and metrics (section d, observability), error reporting, alerts on error rate, latency and spend.
- Database backups with a tested restore.

## d. RAG / LLM approach and decisions

**Short version: this is not RAG. The whole resume and all postings go into the prompt.** That was a deliberate choice for this size of problem, and it has a clear limit.

| Area             | Options considered                                          | Choice                                            | Reason                                                                                                                                                                                              |
| ---------------- | ----------------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Context strategy | Chunk + embed + retrieve; full documents in the prompt      | Full documents                                    | A resume and a handful of postings are a few thousand tokens. Retrieval would add a failure mode (missing the relevant chunk) and gap analysis needs the whole posting, not the top-k pieces of it. |
| Embedding model  | A hosted embedding model                                    | None                                              | Nothing to retrieve at this size.                                                                                                                                                                   |
| Vector database  | pgvector in the existing Postgres; a dedicated vector store | None                                              | Same reason. pgvector would be the first choice when needed, because the data and the access rules already live in Postgres.                                                                        |
| LLM              | Smaller and faster models; a larger reasoning model         | `openai/gpt-6-astra` for both scoring and chat    | One model keeps behaviour consistent. No side-by-side comparison of models was run, so this is a default, not a measured winner.                                                                    |
| Orchestration    | LangChain, LlamaIndex, an agent framework; plain SDK calls  | Plain calls through `@lovable.dev/ai-gateway`     | There are two prompts and no tools or multi-step chains. A framework would add indirection without removing code.                                                                                   |
| Output shape     | Free text parsed afterwards; JSON schema                    | Strict JSON schema for scoring, Markdown for chat | Scores must be machine-readable; chat answers are read by a person.                                                                                                                                 |

**Prompt and context management**

- One builder (`buildDocuments`) produces the document block for both scoring and chat: the resume, then each posting labelled `Job #N: title at company`, each wrapped in triple quotes.
- Limits: resume trimmed to 24,000 characters, each posting to 12,000 (`src/lib/limits.ts`). The UI shows a notice using the same constants, so the user knows what the model sees.
- Chat sends the last ten saved messages as history, then the new question. Older turns are dropped, not summarised.
- "Job #2", "job 2" and "#2" are resolved in code to a posting, with the posting selected in the chat as the fallback for "this role". The result is passed to the model as `FOCUSED JOB`. This is deterministic and unit-tested, so the model is not asked to guess which posting is meant.
- Job numbers are never reused or renumbered after a deletion, so a number mentioned earlier in a conversation keeps its meaning.

**Guardrails**

- The system prompt restricts answers to the provided documents, forbids inventing experience or requirements, asks for quotes as evidence, and tells the model to say what is missing when there is no resume or posting.
- Scoring output is schema-constrained, validated with Zod, the score clamped to 0–100 and the skill lists capped at six.
- Input validation on the chat endpoint (question length 1–4,000 characters, posting id must be a UUID).
- Every query runs with the user's own token under row-level security, so a prompt cannot reach another user's documents.
- Not done: prompt-injection defence beyond delimiters and instructions (a posting that contains instructions could influence the answer), moderation, PII redaction, and any check that quoted evidence really appears in the source.

**Quality**

- Checked by hand with a sample resume and three postings: file reading, numbering, scoring, a streamed answer about Job #2 and the saved conversation.
- Not done: an evaluation set with expected gaps per resume and posting pair, score stability across repeated runs, or a judge model for groundedness. The score is one model call with no calibration, so it is useful for ranking a person's own postings and should not be read as an absolute number.

**Observability**

- Today: server console logs for gateway and database errors, and user-facing messages for out-of-credit and rate-limit errors.
- Missing: per-request traces with model, token counts, latency and cost; a prompt version stored with each answer; feedback buttons on answers.

**When retrieval becomes the right answer:** dozens of postings per user, several resume versions, or long attachments. Then: chunk postings by section (requirements, responsibilities, about), embed, store in pgvector with the `user_id` column and the same row-level rules, retrieve per question with the focused posting always included in full, and keep the stored fit summaries as a cheap overview of everything else.

## e. Key technical decisions and why

1. **Full-document prompts instead of retrieval.** Explained above: simpler and more accurate at this size, with a known ceiling.
2. **Text extraction in the browser.** pdf.js and mammoth are heavy and browser-oriented; the server runtime is a Workers isolate. Extracting in the browser also lets the user see and correct the text before it is saved. Cost: scanned PDFs yield nothing (no OCR), so pasting text is the fallback.
3. **Store extracted text, not just files.** Every question reads the text from Postgres. The original file is kept only for reference.
4. **Streaming everywhere.** Both AI calls are streamed, including the JSON scoring call, so a slow model response does not hit a request timeout. Chat uses a server route because server functions cannot return a stream.
5. **NDJSON rather than SSE for chat.** Three line types are enough, it works with a plain `fetch` reader, and the bearer token goes in a header (not possible with `EventSource`).
6. **Row-level security as the access model.** Document reads and writes go straight from the browser under the user's token. The server is involved only where a secret (the AI key) is needed.
7. **Job reference resolved in code.** A regular expression plus the selected posting, tested, instead of leaving it to the model.
8. **Fit summary cached on the posting.** The overview and ranking render without a model call.
9. **Model output treated as untrusted.** Parsed, validated and clamped before it is saved.
10. **One place for limits.** The UI notice and the prompts share the same constants.

## f. Engineering standards followed and skipped

Followed:

- TypeScript in strict mode, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
- ESLint and Prettier configured.
- Secrets only on the server; the repository contains publishable keys only.
- Least privilege: row-level security on every table, per-user folder rules on storage, explicit grants.
- Input validation with Zod at every server entry point.
- User-facing errors are plain sentences; provider details stay in server logs.
- Small modules with a single job, and the reasons for structural rules written down in `AGENTS.md`.
- Schema changes as a migration file.

Skipped or thin:

- Tests: two files (`src/test/job-reference.test.ts`, `src/test/app-routing.test.tsx`). No tests for prompt building, the chat endpoint or the UI flows, and no end-to-end suite.
- No LLM evaluation set.
- No CI pipeline.
- No rate limiting or usage budget.
- No tracing or metrics.
- Accessibility and phone layout were not audited.
- Word upload, email confirmation and password reset were not exercised end to end.
- No API documentation beyond this file.

## g. What I would do differently with more time

- Build a small evaluation set first (five resumes, ten postings, expected gaps) and use it to compare models and prompts, instead of judging by eye.
- Make the score explainable: a rubric with weighted requirement groups (must-have, nice-to-have, experience level) and evidence for each, rather than one number from one call.
- Verify quotes: check that every quoted line exists in the resume or posting and flag answers where it does not.
- Send less context per question: focused posting in full, summaries for the rest, with prompt caching.
- Add rate limits, a token budget and tracing before letting anyone else use it.
- OCR for scanned resumes, fetching a posting from a link, several resume versions, and exporting an interview preparation sheet.
- Separate conversations per posting instead of one shared thread.

## Screenshots

| Start page                                     | Sign in                                  |
| ---------------------------------------------- | ---------------------------------------- |
| ![Start page](docs/screenshots/start-page.png) | ![Sign in](docs/screenshots/sign-in.png) |
