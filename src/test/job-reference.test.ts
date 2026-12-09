import { describe, expect, it } from "vitest";
import { resolveJobReference } from "@/lib/job-reference";

const jobs = [
  { id: "a", position: 1 },
  { id: "b", position: 2 },
  { id: "c", position: 4 },
];

describe("resolveJobReference", () => {
  it("maps 'Job #N' in a question to the posting with that number", () => {
    expect(resolveJobReference("How does my experience align with Job #2?", jobs, null)).toBe("b");
    expect(resolveJobReference("prep me for job 4", jobs, "a")).toBe("c");
  });

  it("uses the selected posting for 'this role'", () => {
    expect(resolveJobReference("What skills am I missing for this role?", jobs, "a")).toBe("a");
  });

  it("returns no posting when none is named or selected", () => {
    expect(resolveJobReference("Which job fits me best?", jobs, null)).toBeNull();
  });
});
