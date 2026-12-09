import { createFileRoute } from "@tanstack/react-router";
import { streamResponse } from "@lovable.dev/ai-gateway";
import { z } from "zod";
import { buildDocuments, CHAT_INSTRUCTIONS, gatewayMessage, jobLabel } from "@/lib/analysis.server";
import { resolveJobReference } from "@/lib/job-reference";
import { getRequestUser } from "@/lib/request-auth.server";

const bodySchema = z.object({
  question: z.string().trim().min(1).max(4000),
  selectedJobId: z.string().uuid().nullable(),
});

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const user = await getRequestUser(request);
        if (!user) return json({ error: "Please sign in again." }, 401);
        const { supabase } = user;

        const parsed = bodySchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return json({ error: "The question is empty or too long." }, 400);
        const { question, selectedJobId } = parsed.data;

        const [resumeRes, jobsRes, historyRes] = await Promise.all([
          supabase
            .from("resumes")
            .select("content_text")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
          supabase
            .from("job_postings")
            .select("id, position, title, company, content_text")
            .order("position"),
          supabase
            .from("chat_messages")
            .select("role, content")
            .order("created_at", { ascending: false })
            .limit(10),
        ]);
        if (resumeRes.error || jobsRes.error || historyRes.error) {
          return json({ error: "Your documents could not be loaded. Please try again." }, 500);
        }
        const jobs = jobsRes.data;
        const focusId = resolveJobReference(question, jobs, selectedJobId);
        const focus = jobs.find((job) => job.id === focusId);
        const context = `${buildDocuments(resumeRes.data?.content_text ?? null, jobs)}\n\nFOCUSED JOB: ${
          focus ? jobLabel(focus) : "none selected; consider all postings"
        }`;
        const history = historyRes.data.reverse().map((message) => ({
          role: message.role === "assistant" ? ("assistant" as const) : ("user" as const),
          content: message.content,
        }));

        let stream: Awaited<ReturnType<typeof startStream>>;
        try {
          stream = await startStream(context, history, question);
        } catch (error) {
          return json({ error: gatewayMessage(error) }, 502);
        }

        const encoder = new TextEncoder();
        const body = new ReadableStream<Uint8Array>({
          async start(controller) {
            const send = (line: Record<string, string>) =>
              controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
            let answer = "";
            try {
              for await (const event of stream) {
                if (event.type === "response.output_text.delta") {
                  answer += event.delta;
                  send({ t: "delta", v: event.delta });
                }
              }
              if (!answer.trim()) throw new Error("Empty answer");
              const { error } = await supabase.from("chat_messages").insert([
                { role: "user", content: question, job_posting_id: focusId },
                { role: "assistant", content: answer, job_posting_id: focusId },
              ]);
              if (error) console.error(error);
              send({ t: "done", v: "" });
            } catch (error) {
              send({ t: "error", v: gatewayMessage(error) });
            } finally {
              controller.close();
            }
          },
        });
        return new Response(body, {
          headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" },
        });
      },
    },
  },
});

function startStream(
  context: string,
  history: { role: "user" | "assistant"; content: string }[],
  question: string,
) {
  return streamResponse({
    model: "openai/gpt-6-astra",
    instructions: CHAT_INSTRUCTIONS,
    input: [{ role: "user", content: context }, ...history, { role: "user", content: question }],
  });
}
