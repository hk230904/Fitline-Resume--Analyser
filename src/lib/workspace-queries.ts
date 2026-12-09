import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const resumeQuery = queryOptions({
  queryKey: ["resume"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("resumes")
      .select("id, file_name, file_path, content_text, created_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data;
  },
});

export const jobsQuery = queryOptions({
  queryKey: ["jobs"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("job_postings")
      .select("id, position, title, company, content_text, fit_summary")
      .order("position");
    if (error) throw error;
    return data;
  },
});

export const messagesQuery = queryOptions({
  queryKey: ["messages"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("chat_messages")
      .select("id, role, content, created_at")
      .order("created_at")
      .limit(200);
    if (error) throw error;
    return data;
  },
});

export type Resume = NonNullable<Awaited<ReturnType<NonNullable<typeof resumeQuery.queryFn>>>>;
export type Job = Awaited<ReturnType<NonNullable<typeof jobsQuery.queryFn>>>[number];
export type ChatMessage = Awaited<ReturnType<NonNullable<typeof messagesQuery.queryFn>>>[number];
