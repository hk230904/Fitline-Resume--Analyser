export interface NumberedJob {
  id: string;
  position: number;
}

/**
 * Works out which posting a question is about.
 * "Job #2", "job 2" or "#2" means the posting numbered 2; otherwise the
 * posting currently selected in the chat ("this role") is used.
 */
export function resolveJobReference(
  question: string,
  jobs: readonly NumberedJob[],
  selectedJobId: string | null,
): string | null {
  const match =
    /\bjob\s*(?:#|no\.?|number)?\s*(\d+)\b/i.exec(question) ?? /#\s*(\d+)\b/.exec(question);
  const numberText = match?.[1];
  if (numberText) {
    const wanted = Number(numberText);
    const named = jobs.find((job) => job.position === wanted);
    if (named) return named.id;
  }
  if (selectedJobId && jobs.some((job) => job.id === selectedJobId)) return selectedJobId;
  return null;
}
