// Longer documents are trimmed to these lengths before they are sent to the model.
export const MAX_RESUME_CHARS = 24000;
export const MAX_JOB_CHARS = 12000;

export function trimTo(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) : text;
}
