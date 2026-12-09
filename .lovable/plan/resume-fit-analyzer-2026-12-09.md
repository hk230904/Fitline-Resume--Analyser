# Resume Fit Analyzer

## What you get

A workspace where a person uploads their resume, adds several job postings, and asks questions in a chat that answers from those documents.

```text
+----------------------+-----------------------------------------+
| My resume            |  Chat                                   |
|  resume.pdf  Replace |  "What skills am I missing for Job #2?" |
|                      |                                         |
| Job postings         |  Answer with matched skills, gaps,      |
|  #1 Product Designer |  and quotes from the resume and posting |
|  #2 UX Lead          |                                         |
|  #3 Design Manager   |  [suggested questions]                  |
|  + Add job           |  [ Ask about: All jobs v ] [ type... ]  |
+----------------------+-----------------------------------------+
```

## Features

1. Resume upload
   - Accepts PDF, Word (.docx) and plain text, or pasted text.
   - The text is read from the file and shown in a preview so the person can confirm it was read correctly.
   - One active resume at a time; it can be replaced.

2. Job postings
   - Add as many as needed by pasting the posting text or uploading a file.
   - Each gets a number (Job #1, Job #2, ...) plus a title and company, filled in automatically from the posting and editable.
   - Postings can be opened, edited and removed.

3. Fit overview per job
   - A card for each job with a match score, the strongest matching skills, the missing skills and a one-line verdict.
   - A side-by-side comparison of all jobs, ranked by fit.

4. Chat
   - Free questions about fit, skill gaps, experience alignment and interview preparation.
   - Understands references such as "Job #2" or "this role" (the job currently selected).
   - Answers appear as they are written and refer to specific lines of the resume and the posting.
   - Suggested starter questions, for example "What skills am I missing for this role?", "How does my experience align with Job #2?", "Which job fits me best?", "Give me 10 likely interview questions for Job #1 with answer outlines from my experience".
   - The conversation is saved and can be cleared.

5. Accounts
   - Sign-up and sign-in with email and password, so each person's resume, postings and chat stay private and are there when they come back.

## Look

A calm, editorial "career desk" style: warm off-white background, deep ink text, one confident green accent for match indicators and amber for gaps, serif headings with a clean sans-serif for body text. Two columns on desktop, stacked tabs (Documents / Chat) on phones.

## Build order

1. Turn on Lovable Cloud; create storage for accounts, resumes, job postings and chat messages.
2. Sign-in and sign-up pages; the workspace is only reachable when signed in.
3. Resume upload with text reading and preview.
4. Job postings list: add, edit, remove, automatic title and company.
5. Chat with streaming answers and job selection.
6. Fit overview cards and the comparison view.
7. Check the whole flow in the running app with a sample resume and three postings.

## Technical details

- Stack: existing TanStack Start project, Lovable Cloud (database, auth, private file storage), Lovable AI Gateway through `@lovable.dev/ai-gateway`.
- Tables, all with row-level security limited to the owner (`auth.uid() = user_id`) and matching grants:
  - `resumes` (id, user_id, file_name, file_path, content_text, created_at)
  - `job_postings` (id, user_id, position, title, company, content_text, fit_summary jsonb, created_at)
  - `chat_messages` (id, user_id, role, content, job_posting_id nullable, created_at)
- Private storage bucket `resumes` for original files, with per-user folder policies.
- Text extraction: PDF and .docx parsed in the browser (pdf.js, mammoth) and the text saved; pasted text as fallback when a file yields no text (for example a scanned PDF).
- AI calls run only in server functions that verify the signed-in user:
  - Chat: `streamResponse` with `openai/gpt-6-astra`; the prompt contains the resume text, all postings labelled Job #N, the selected job and recent messages; the stream is forwarded to the browser and the final answer saved.
  - Fit summary and title/company extraction: same model with strict JSON schema output (score 0-100, matched_skills, missing_skills, verdict), run when a posting or the resume changes and stored on the posting.
- Gateway errors (out of credits, rate limit) shown as plain messages in the chat without losing the typed question.
- Documents are sent whole in the prompt; no embeddings needed at this size. Very long postings are trimmed to a safe length with a notice.
- A small test covers the rule that "Job #N" in a question maps to the posting with that number.

## Optional ideas

- Paste a job link and fetch the posting automatically.
- Suggested resume rewrites tailored to one job.
- Export a fit report or interview prep sheet as PDF.
- Several resume versions per person.
