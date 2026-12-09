import { createFileRoute, Link } from "@tanstack/react-router";
import { FileText, ListChecks, MessagesSquare } from "lucide-react";

const title = "Fitline — see how your resume fits each job";
const description =
  "Upload your resume, add the job postings you're considering and ask about fit, skill gaps, experience alignment and interview preparation.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const steps = [
  {
    icon: FileText,
    title: "Add your resume",
    text: "Upload a PDF or Word file, or paste the text. You check what was read before saving.",
  },
  {
    icon: ListChecks,
    title: "Add the jobs you're eyeing",
    text: "Each posting gets a number, a match score and a list of matched and missing skills.",
  },
  {
    icon: MessagesSquare,
    title: "Ask anything",
    text: '"What skills am I missing for this role?" "How does my experience align with Job #2?"',
  },
];

function Index() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-6">
        <span className="font-serif text-2xl font-semibold tracking-tight">Fitline</span>
        <Link
          to="/auth"
          className="text-sm font-medium text-foreground underline-offset-4 hover:underline"
        >
          Sign in
        </Link>
      </header>
      <main className="mx-auto max-w-5xl px-6 pb-24 pt-12 sm:pt-20">
        <p className="text-sm font-medium uppercase tracking-widest text-primary">
          Resume and job fit
        </p>
        <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-tight sm:text-6xl">
          Know where you stand before you apply.
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-muted-foreground">{description}</p>
        <div className="mt-8">
          <Link
            to="/app"
            className="inline-flex items-center justify-center rounded-md bg-primary px-6 py-3 text-base font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Open your workspace
          </Link>
        </div>
        <ol className="mt-20 grid gap-8 border-t border-border pt-10 sm:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.title}>
              <div className="flex items-center gap-3 text-primary">
                <step.icon className="size-5" aria-hidden />
                <span className="text-sm font-medium">Step {index + 1}</span>
              </div>
              <h2 className="mt-3 text-xl font-semibold">{step.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}
