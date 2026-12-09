import {
  GatewayError,
  PaymentRequiredError,
  RateLimitError,
  streamResponse,
} from "@lovable.dev/ai-gateway";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { fitSchema } from "./fit";
import { MAX_JOB_CHARS, MAX_RESUME_CHARS, trimTo } from "./limits";

type Db = SupabaseClient<Database>;

export interface JobDoc {
  id: string;
  position: number;
  title: string;
  company: string;
  content_text: string;
}

export function gatewayMessage(error: unknown): string {
  if (error instanceof PaymentRequiredError) {
    return "The AI credits for this app have run out. Add credits, then ask again.";
  }
  if (error instanceof RateLimitError) {
    return "Too many requests right now. Wait a moment, then ask again.";
  }
  if (error instanceof GatewayError) {
    console.error("AI gateway error", error.toJSON());
  } else {
    console.error(error);
  }
  return "The answer could not be generated. Please try again.";
}

export function jobLabel(job: JobDoc): string {
  const company = job.company ? ` at ${job.company}` : "";
  return `Job #${job.position}: ${job.title}${company}`;
}

export function buildDocuments(resumeText: string | null, jobs: readonly JobDoc[]): string {
  const parts: string[] = [];
  parts.push(
    resumeText
      ? `RESUME\n"""\n${trimTo(resumeText, MAX_RESUME_CHARS)}\n"""`
      : "RESUME\n(No resume has been uploaded yet.)",
  );
  if (jobs.length === 0) parts.push("JOB POSTINGS\n(No job postings have been added yet.)");
  for (const job of jobs) {
    parts.push(`${jobLabel(job)}\n"""\n${trimTo(job.content_text, MAX_JOB_CHARS)}\n"""`);
  }
  return parts.join("\n\n");
}

export const CHAT_INSTRUCTIONS = `You are Fitline, a careful career analyst. You answer questions about how one person's resume fits the job postings they saved: overall fit, skill gaps, experience alignment and interview preparation.

Rules:
- Base every statement on the resume and the job postings provided. Never invent experience, skills, employers or requirements.
- Refer to postings as "Job #N" with their title. When the user says "this role" or "this job", they mean the focused job named in the context.
- Back up claims with short quotes or specific lines from the resume and the posting.
- For skill gaps, separate what is clearly missing from what is only partly shown, and suggest how to close or present each gap.
- For interview preparation, give likely questions for that posting with answer outlines drawn from the person's real experience.
- If the resume or the relevant posting is missing, say what needs to be added instead of guessing.
- Be direct and honest, including when the fit is weak. Write in Markdown with short sections and bullet lists. Keep answers focused.`;

const analysisSchema = fitSchema.extend({ title: z.string(), company: z.string() });

const ANALYSIS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "company", "score", "matched_skills", "missing_skills", "verdict"],
  properties: {
    title: { type: "string", description: "Job title from the posting" },
    company: { type: "string", description: "Hiring company, or an empty string if not stated" },
    score: { type: "integer", description: "Fit of the resume for the posting, 0 to 100" },
    matched_skills: {
      type: "array",
      items: { type: "string" },
      description: "Up to 6 required skills the resume clearly shows",
    },
    missing_skills: {
      type: "array",
      items: { type: "string" },
      description: "Up to 6 required skills the resume does not show",
    },
    verdict: { type: "string", description: "One sentence verdict on the fit" },
  },
} as const;

export type AnalysisResult = { ok: true } | { ok: false; error: string };

/** Reads title and company from a posting and, when a resume exists, scores the fit and saves it. */
export async function analyzeJobPosting(supabase: Db, jobId: string): Promise<AnalysisResult> {
  const { data: job, error: jobError } = await supabase
    .from("job_postings")
    .select("id, position, title, company, content_text")
    .eq("id", jobId)
    .maybeSingle();
  if (jobError || !job) return { ok: false, error: "This job posting could not be found." };

  const { data: resume } = await supabase
    .from("resumes")
    .select("content_text")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let raw = "";
  try {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions:
        "You assess how well a resume fits one job posting. Use only what the documents say. Skill names are short (1-4 words). If no resume is provided, return score 0, empty skill lists and an empty verdict, and still fill in title and company.",
      input: [{ role: "user", content: buildDocuments(resume?.content_text ?? null, [job]) }],
      text: {
        format: {
          type: "json_schema",
          name: "job_fit",
          schema: ANALYSIS_JSON_SCHEMA,
          strict: true,
        },
      },
    });
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") raw += event.delta;
    }
  } catch (error) {
    return { ok: false, error: gatewayMessage(error) };
  }

  let parsed: z.infer<typeof analysisSchema>;
  try {
    parsed = analysisSchema.parse(JSON.parse(raw));
  } catch (error) {
    console.error("Unreadable fit analysis", error);
    return { ok: false, error: "The fit summary could not be read. Please try again." };
  }

  const update: Database["public"]["Tables"]["job_postings"]["Update"] = {};
  if (job.title === "Untitled role" && parsed.title.trim()) update.title = parsed.title.trim();
  if (job.company === "" && parsed.company.trim()) update.company = parsed.company.trim();
  if (resume) {
    update.fit_summary = {
      score: Math.max(0, Math.min(100, Math.round(parsed.score))),
      matched_skills: parsed.matched_skills.slice(0, 6),
      missing_skills: parsed.missing_skills.slice(0, 6),
      verdict: parsed.verdict,
    };
  }
  if (Object.keys(update).length > 0) {
    const { error } = await supabase.from("job_postings").update(update).eq("id", jobId);
    if (error) {
      console.error(error);
      return { ok: false, error: "The fit summary could not be saved." };
    }
  }
  return { ok: true };
}
