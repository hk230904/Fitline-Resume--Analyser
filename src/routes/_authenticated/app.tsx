import { useState } from "react";
import {
  createFileRoute,
  Link,
  useNavigate,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChatPanel } from "@/components/workspace/ChatPanel";
import type { DocumentDraft } from "@/components/workspace/DocumentDialog";
import { DocumentsPanel, type JobDraft } from "@/components/workspace/DocumentsPanel";
import { FitOverview } from "@/components/workspace/FitOverview";
import { supabase } from "@/integrations/supabase/client";
import { analyzeJob } from "@/lib/jobs.functions";
import { jobsQuery, messagesQuery, resumeQuery, type Job } from "@/lib/workspace-queries";
import logo from "@/assets/fitline-logo.png.asset.json";

export const Route = createFileRoute("/_authenticated/app")({
  head: () => ({
    meta: [
      { title: "Your workspace — Fitline" },
      { name: "description", content: "Your resume, job postings, fit overview and chat." },
      { property: "og:title", content: "Your workspace — Fitline" },
      { property: "og:description", content: "Your resume, job postings, fit overview and chat." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(resumeQuery),
      context.queryClient.ensureQueryData(jobsQuery),
      context.queryClient.ensureQueryData(messagesQuery),
    ]);
  },
  component: Workspace,
  errorComponent: WorkspaceError,
  notFoundComponent: () => (
    <p className="p-8 text-sm text-muted-foreground">This page doesn't exist.</p>
  ),
});

function WorkspaceError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      <p className="text-sm text-muted-foreground">Your workspace could not be loaded.</p>
      <Button
        onClick={() => {
          void router.invalidate();
          reset();
        }}
      >
        Try again
      </Button>
    </div>
  );
}

type View = "docs" | "chat" | "fit";

function Workspace() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const runAnalysis = useServerFn(analyzeJob);
  const { data: resume } = useSuspenseQuery(resumeQuery);
  const { data: jobs } = useSuspenseQuery(jobsQuery);
  const { data: messages } = useSuspenseQuery(messagesQuery);

  const [view, setView] = useState<View>("chat");
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState<ReadonlySet<string>>(new Set());

  async function analyze(jobIds: string[]) {
    if (jobIds.length === 0) return;
    setAnalyzing((current) => new Set([...current, ...jobIds]));
    const results = await Promise.all(
      jobIds.map((jobId) =>
        runAnalysis({ data: { jobId } }).catch(() => ({
          ok: false as const,
          error: "The fit summary could not be created. Please try again.",
        })),
      ),
    );
    setAnalyzing((current) => new Set([...current].filter((id) => !jobIds.includes(id))));
    const failed = results.find((result) => !result.ok);
    if (failed && !failed.ok) toast.error(failed.error);
    await queryClient.invalidateQueries({ queryKey: ["jobs"] });
  }

  async function saveResume(draft: DocumentDraft) {
    let filePath: string | null = null;
    if (draft.file) {
      const safeName = draft.file.name.replace(/[^\w.-]+/g, "_");
      filePath = `${user.id}/${crypto.randomUUID()}-${safeName}`;
      const { error: uploadError } = await supabase.storage
        .from("resumes")
        .upload(filePath, draft.file);
      if (uploadError) throw new Error("The file could not be stored. Please try again.");
    }
    const { data: created, error } = await supabase
      .from("resumes")
      .insert({
        content_text: draft.text,
        file_name: draft.file?.name ?? resume?.file_name ?? "Pasted resume",
        file_path: filePath ?? resume?.file_path ?? null,
      })
      .select("id")
      .single();
    if (error) throw new Error("The resume could not be saved. Please try again.");

    // Only one resume is kept: remove earlier ones and files that are no longer used.
    const { data: old } = await supabase
      .from("resumes")
      .select("id, file_path")
      .neq("id", created.id);
    if (old && old.length > 0) {
      await supabase
        .from("resumes")
        .delete()
        .in(
          "id",
          old.map((row) => row.id),
        );
      const unused = old
        .map((row) => row.file_path)
        .filter((path): path is string => !!path && path !== (filePath ?? resume?.file_path));
      if (unused.length > 0) await supabase.storage.from("resumes").remove(unused);
    }
    await queryClient.invalidateQueries({ queryKey: ["resume"] });
    toast.success("Resume saved. Scoring your jobs…");
    void analyze(jobs.map((job) => job.id));
  }

  async function saveJob(jobId: string | null, draft: JobDraft) {
    const title = draft.title.trim() || "Untitled role";
    const company = draft.company.trim();
    let savedId: string;
    if (jobId) {
      const { error } = await supabase
        .from("job_postings")
        .update({ title, company, content_text: draft.text })
        .eq("id", jobId);
      if (error) throw new Error("The job could not be saved. Please try again.");
      savedId = jobId;
    } else {
      const position = jobs.reduce((max, job) => Math.max(max, job.position), 0) + 1;
      const { data, error } = await supabase
        .from("job_postings")
        .insert({ position, title, company, content_text: draft.text })
        .select("id")
        .single();
      if (error) throw new Error("The job could not be saved. Please try again.");
      savedId = data.id;
    }
    await queryClient.invalidateQueries({ queryKey: ["jobs"] });
    void analyze([savedId]);
  }

  async function deleteJob(job: Job) {
    if (!window.confirm(`Remove Job #${job.position} (${job.title})?`)) return;
    const { error } = await supabase.from("job_postings").delete().eq("id", job.id);
    if (error) {
      toast.error("The job could not be removed.");
      return;
    }
    if (selectedJobId === job.id) setSelectedJobId(null);
    await queryClient.invalidateQueries({ queryKey: ["jobs"] });
  }

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  }

  const tab = (target: View, label: string, extra = "") => (
    <button
      type="button"
      aria-pressed={view === target}
      onClick={() => setView(target)}
      className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${extra} ${
        view === target
          ? "bg-primary text-primary-foreground"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-3 sm:px-6">
        <Link to="/" className="flex w-fit items-center gap-2.5 font-serif text-xl font-semibold tracking-tight">
          <img
            src={logo.url}
            alt=""
            width={547}
            height={496}
            fetchPriority="high"
            className="h-10 w-11 shrink-0 rounded-lg object-contain"
          />
          Fitline
        </Link>
        <div className="flex items-center gap-3">
          <span className="hidden max-w-56 truncate text-sm text-muted-foreground sm:inline">
            {user.email}
          </span>
          <Button variant="outline" size="sm" onClick={() => void handleSignOut()}>
            Sign out
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside
          className={`w-full shrink-0 overflow-y-auto border-border lg:block lg:w-96 lg:border-r ${
            view === "docs" ? "block" : "hidden"
          }`}
        >
          <DocumentsPanel
            resume={resume}
            jobs={jobs}
            selectedJobId={selectedJobId}
            analyzing={analyzing}
            onSelectJob={setSelectedJobId}
            onSaveResume={saveResume}
            onSaveJob={saveJob}
            onDeleteJob={deleteJob}
          />
        </aside>

        <main className={`min-w-0 flex-1 flex-col lg:flex ${view === "docs" ? "hidden" : "flex"}`}>
          <nav
            aria-label="Workspace views"
            className="hidden gap-1 border-b border-border px-4 py-2 sm:px-6 lg:flex"
          >
            {tab("chat", "Chat")}
            {tab("fit", "Fit overview")}
          </nav>
          {view === "fit" ? (
            <FitOverview
              jobs={jobs}
              hasResume={!!resume}
              analyzing={analyzing}
              onAsk={(jobId) => {
                setSelectedJobId(jobId);
                setView("chat");
              }}
              onRefresh={(jobId) => void analyze([jobId])}
            />
          ) : (
            <ChatPanel
              jobs={jobs}
              messages={messages}
              hasResume={!!resume}
              selectedJobId={selectedJobId}
              onSelectJob={setSelectedJobId}
            />
          )}
        </main>
      </div>

      <nav
        aria-label="Sections"
        className="flex justify-around gap-1 border-t border-border bg-card px-2 py-2 lg:hidden"
      >
        {tab("docs", "Documents")}
        {tab("chat", "Chat")}
        {tab("fit", "Fit overview")}
      </nav>
    </div>
  );
}
