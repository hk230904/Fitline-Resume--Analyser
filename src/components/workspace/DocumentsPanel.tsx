import { useState } from "react";
import { FileText, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseFit } from "@/lib/fit";
import { MAX_JOB_CHARS, MAX_RESUME_CHARS } from "@/lib/limits";
import type { Job, Resume } from "@/lib/workspace-queries";
import { DocumentDialog, type DocumentDraft } from "./DocumentDialog";
import { scoreTone } from "./FitOverview";

export interface JobDraft {
  title: string;
  company: string;
  text: string;
}

interface Props {
  resume: Resume | null;
  jobs: Job[];
  selectedJobId: string | null;
  analyzing: ReadonlySet<string>;
  onSelectJob: (jobId: string | null) => void;
  onSaveResume: (draft: DocumentDraft) => Promise<void>;
  onSaveJob: (jobId: string | null, draft: JobDraft) => Promise<void>;
  onDeleteJob: (job: Job) => Promise<void>;
}

type JobEditor = { mode: "closed" } | { mode: "new" } | { mode: "edit"; job: Job };

export function DocumentsPanel(props: Props) {
  const { resume, jobs, selectedJobId, analyzing } = props;
  const [resumeOpen, setResumeOpen] = useState(false);
  const [editor, setEditor] = useState<JobEditor>({ mode: "closed" });
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");

  function openEditor(next: JobEditor) {
    setTitle(next.mode === "edit" ? next.job.title : "");
    setCompany(next.mode === "edit" ? next.job.company : "");
    setEditor(next);
  }

  return (
    <div className="space-y-8 p-4 sm:p-6">
      <section aria-labelledby="resume-heading">
        <h2 id="resume-heading" className="text-lg font-semibold">
          My resume
        </h2>
        {resume ? (
          <div className="mt-3 rounded-lg border border-border bg-card p-4">
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <FileText className="size-5 shrink-0 text-primary" aria-hidden />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{resume.file_name}</p>
                <p className="text-xs text-muted-foreground">
                  {resume.content_text.length.toLocaleString()} characters read
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => setResumeOpen(true)}
            >
              View or replace
            </Button>
          </div>
        ) : (
          <div className="mt-3 rounded-lg border border-dashed border-border p-4">
            <p className="text-sm text-muted-foreground">
              Upload your resume or paste its text to begin.
            </p>
            <Button size="sm" className="mt-3" onClick={() => setResumeOpen(true)}>
              Add resume
            </Button>
          </div>
        )}
      </section>

      <section aria-labelledby="jobs-heading">
        <div className="flex items-center justify-between gap-2">
          <h2 id="jobs-heading" className="text-lg font-semibold">
            Job postings
          </h2>
          <Button size="sm" variant="outline" onClick={() => openEditor({ mode: "new" })}>
            <Plus className="size-4" aria-hidden /> Add job
          </Button>
        </div>
        {jobs.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
            Add the postings you're considering. Each one gets a number you can refer to, like Job
            #2.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {jobs.map((job) => {
              const fit = parseFit(job.fit_summary);
              const active = job.id === selectedJobId;
              return (
                <li
                  key={job.id}
                  className={`rounded-lg border bg-card transition-colors ${active ? "border-primary" : "border-border"}`}
                >
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3">
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => props.onSelectJob(active ? null : job.id)}
                      className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 text-left"
                    >
                      <span className="shrink-0 font-serif text-lg font-semibold text-primary">
                        #{job.position}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{job.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {job.company || "Company not stated"}
                        </span>
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      {analyzing.has(job.id) ? (
                        <Loader2
                          className="size-4 animate-spin text-muted-foreground"
                          aria-label="Scoring"
                        />
                      ) : (
                        fit && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${scoreTone(fit.score)}`}
                            title="Match score"
                          >
                            {fit.score}
                          </span>
                        )
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        aria-label={`Open Job #${job.position}`}
                        onClick={() => openEditor({ mode: "edit", job })}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        aria-label={`Remove Job #${job.position}`}
                        onClick={() => void props.onDeleteJob(job)}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <DocumentDialog
        open={resumeOpen}
        onOpenChange={setResumeOpen}
        title={resume ? "Your resume" : "Add your resume"}
        description="Upload a file or paste the text, check that it was read correctly, then save."
        textLabel="Resume text"
        initialText={resume?.content_text ?? ""}
        maxChars={MAX_RESUME_CHARS}
        saveLabel="Save resume"
        onSave={props.onSaveResume}
      />

      <DocumentDialog
        open={editor.mode !== "closed"}
        onOpenChange={(open) => {
          if (!open) setEditor({ mode: "closed" });
        }}
        title={editor.mode === "edit" ? `Job #${editor.job.position}` : "Add a job posting"}
        description="Paste the posting or upload it. Leave title and company empty to have them filled in from the posting."
        textLabel="Posting text"
        initialText={editor.mode === "edit" ? editor.job.content_text : ""}
        maxChars={MAX_JOB_CHARS}
        saveLabel="Save job"
        onSave={(draft) =>
          props.onSaveJob(editor.mode === "edit" ? editor.job.id : null, {
            title,
            company,
            text: draft.text,
          })
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="job-title">Job title</Label>
            <Input
              id="job-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Filled in automatically"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="job-company">Company</Label>
            <Input
              id="job-company"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Filled in automatically"
            />
          </div>
        </div>
      </DocumentDialog>
    </div>
  );
}
