import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parseFit } from "@/lib/fit";
import type { Job } from "@/lib/workspace-queries";

interface Props {
  jobs: Job[];
  hasResume: boolean;
  analyzing: ReadonlySet<string>;
  onAsk: (jobId: string) => void;
  onRefresh: (jobId: string) => void;
}

export function scoreTone(score: number): string {
  return score >= 60 ? "bg-accent text-accent-foreground" : "bg-gap-soft text-gap-foreground";
}

export function FitOverview({ jobs, hasResume, analyzing, onAsk, onRefresh }: Props) {
  if (jobs.length === 0 || !hasResume) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-center">
        <p className="max-w-sm text-sm text-muted-foreground">
          {hasResume
            ? "Add a job posting to see how well your resume fits it."
            : "Add your resume and at least one job posting to see match scores here."}
        </p>
      </div>
    );
  }

  const ranked = jobs
    .map((job) => ({ job, fit: parseFit(job.fit_summary) }))
    .sort((a, b) => (b.fit?.score ?? -1) - (a.fit?.score ?? -1));

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <h2 className="text-2xl font-semibold">Fit overview</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Your jobs, ranked from strongest to weakest match.
      </p>
      <ol className="mt-6 space-y-4">
        {ranked.map(({ job, fit }, index) => (
          <li key={job.id} className="rounded-lg border border-border bg-card p-5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {fit ? `Rank ${index + 1} · ` : ""}Job #{job.position}
                </p>
                <h3 className="mt-1 truncate text-lg font-semibold">{job.title}</h3>
                {job.company && (
                  <p className="truncate text-sm text-muted-foreground">{job.company}</p>
                )}
              </div>
              {fit ? (
                <div
                  className={`shrink-0 rounded-md px-3 py-2 text-center ${scoreTone(fit.score)}`}
                >
                  <div className="font-serif text-2xl font-semibold leading-none">{fit.score}</div>
                  <div className="mt-1 text-[10px] font-medium uppercase tracking-wider">match</div>
                </div>
              ) : analyzing.has(job.id) ? (
                <span className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden /> Scoring…
                </span>
              ) : (
                <Button size="sm" variant="outline" onClick={() => onRefresh(job.id)}>
                  Score this job
                </Button>
              )}
            </div>
            {fit && (
              <>
                <p className="mt-4 text-sm leading-relaxed">{fit.verdict}</p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <SkillList title="Matching skills" skills={fit.matched_skills} tone="match" />
                  <SkillList title="Missing skills" skills={fit.missing_skills} tone="gap" />
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => onAsk(job.id)}>
                    Ask about this job
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={analyzing.has(job.id)}
                    onClick={() => onRefresh(job.id)}
                  >
                    {analyzing.has(job.id) ? "Scoring…" : "Score again"}
                  </Button>
                </div>
              </>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function SkillList({
  title,
  skills,
  tone,
}: {
  title: string;
  skills: string[];
  tone: "match" | "gap";
}) {
  const chip =
    tone === "match" ? "bg-accent text-accent-foreground" : "bg-gap-soft text-gap-foreground";
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</p>
      {skills.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">None found.</p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {skills.map((skill) => (
            <li key={skill} className={`rounded-full px-2.5 py-1 text-xs font-medium ${chip}`}>
              {skill}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
