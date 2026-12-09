import { z } from "zod";

export const fitSchema = z.object({
  score: z.number(),
  matched_skills: z.array(z.string()),
  missing_skills: z.array(z.string()),
  verdict: z.string(),
});

export type FitSummary = z.infer<typeof fitSchema>;

export function parseFit(value: unknown): FitSummary | null {
  const result = fitSchema.safeParse(value);
  if (!result.success) return null;
  return { ...result.data, score: Math.max(0, Math.min(100, Math.round(result.data.score))) };
}
