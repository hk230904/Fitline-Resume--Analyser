import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { ChatMessage, Job } from "@/lib/workspace-queries";

interface Props {
  jobs: Job[];
  messages: ChatMessage[];
  hasResume: boolean;
  selectedJobId: string | null;
  onSelectJob: (jobId: string | null) => void;
}

const ALL = "all";

async function readAnswer(res: Response, onDelta: (text: string) => void): Promise<void> {
  if (!res.body) throw new Error("The answer could not be generated. Please try again.");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line) continue;
      const parsed = JSON.parse(line) as { t: string; v: string };
      if (parsed.t === "delta") onDelta(parsed.v);
      else if (parsed.t === "error") throw new Error(parsed.v);
      else if (parsed.t === "done") finished = true;
    }
  }
  if (!finished) throw new Error("The answer was cut off. Please ask again.");
}

export function ChatPanel({ jobs, messages, hasResume, selectedJobId, onSelectJob }: Props) {
  const queryClient = useQueryClient();
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [partial, setPartial] = useState("");
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, partial, pending]);

  const selected = jobs.find((job) => job.id === selectedJobId);
  const firstJob = jobs[0];
  const suggestions = selected
    ? [
        "What skills am I missing for this role?",
        "How does my experience align with this role?",
        "Give me 8 likely interview questions for this role with answer outlines from my experience.",
      ]
    : [
        "Which job fits me best, and why?",
        firstJob ? `How does my experience align with Job #${firstJob.position}?` : "",
        firstJob ? `What skills am I missing for Job #${firstJob.position}?` : "",
      ].filter(Boolean);

  const ready = hasResume && jobs.length > 0;

  async function ask(question: string) {
    const text = question.trim();
    if (!text || pending) return;
    setPending(text);
    setPartial("");
    setError(null);
    setInput("");
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${data.session?.access_token ?? ""}`,
        },
        body: JSON.stringify({ question: text, selectedJobId }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "The answer could not be generated. Please try again.");
      }
      await readAnswer(res, (delta) => setPartial((current) => current + delta));
      await queryClient.invalidateQueries({ queryKey: ["messages"] });
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Something went wrong. Please try again.",
      );
      setInput(text); // keep the question so it can be sent again
    } finally {
      setPending(null);
      setPartial("");
    }
  }

  async function clearChat() {
    if (!window.confirm("Clear the whole conversation?")) return;
    const { error: deleteError } = await supabase
      .from("chat_messages")
      .delete()
      .not("id", "is", null);
    if (deleteError) setError("The conversation could not be cleared.");
    await queryClient.invalidateQueries({ queryKey: ["messages"] });
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void ask(input);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6" aria-live="polite">
        {messages.length === 0 && !pending ? (
          <div className="mx-auto max-w-xl pt-8 text-center">
            <h2 className="text-2xl font-semibold">Ask about your fit</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {ready
                ? "Answers come from your resume and the job postings you added."
                : "Add your resume and at least one job posting first, then ask your questions here."}
            </p>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-6">
            {messages.map((message) => (
              <Bubble key={message.id} role={message.role} content={message.content} />
            ))}
            {pending && <Bubble role="user" content={pending} />}
            {pending &&
              (partial ? (
                <Bubble role="assistant" content={partial} />
              ) : (
                <p className="text-sm text-muted-foreground">Reading your documents…</p>
              ))}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="border-t border-border bg-card px-4 py-4 sm:px-6">
        <div className="mx-auto max-w-3xl">
          {ready && !pending && (
            <div className="mb-3 flex flex-wrap gap-2">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void ask(suggestion)}
                  className="rounded-full border border-border bg-background px-3 py-1.5 text-left text-xs text-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
          {error && (
            <p
              role="alert"
              className="mb-3 rounded-md bg-gap-soft px-3 py-2 text-sm text-gap-foreground"
            >
              {error}
            </p>
          )}
          <form onSubmit={handleSubmit} className="space-y-3">
            <Textarea
              aria-label="Your question"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void ask(input);
                }
              }}
              placeholder={
                ready
                  ? "Ask about fit, skill gaps, experience or interview prep…"
                  : "Add your resume and a job posting to start"
              }
              disabled={!ready}
              rows={2}
              className="resize-none bg-background"
            />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Ask about</span>
              <Select
                value={selected ? selected.id : ALL}
                onValueChange={(value) => onSelectJob(value === ALL ? null : value)}
              >
                <SelectTrigger
                  className="h-9 w-auto min-w-40 max-w-64 bg-background"
                  aria-label="Ask about"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All jobs</SelectItem>
                  {jobs.map((job) => (
                    <SelectItem key={job.id} value={job.id}>
                      #{job.position} {job.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="ml-auto flex items-center gap-2">
                {messages.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void clearChat()}
                    disabled={!!pending}
                  >
                    <Trash2 className="size-4" aria-hidden /> Clear chat
                  </Button>
                )}
                <Button type="submit" size="sm" disabled={!ready || !!pending || !input.trim()}>
                  <Send className="size-4" aria-hidden /> {pending ? "Answering…" : "Ask"}
                </Button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function Bubble({ role, content }: { role: string; content: string }) {
  if (role === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-lg bg-primary px-4 py-2.5 text-sm text-primary-foreground">
          {content}
        </p>
      </div>
    );
  }
  return (
    <div className="answer overflow-x-auto rounded-lg border border-border bg-card px-5 py-4">
      <Markdown remarkPlugins={[remarkGfm]}>{content}</Markdown>
    </div>
  );
}
