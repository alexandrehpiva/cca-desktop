import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function check(message: string): number | null {
  const folder = mkdtempSync(join(tmpdir(), "commit-msg-"));
  const file = join(folder, "message");
  writeFileSync(file, message);
  const { status } = spawnSync(process.execPath, ["scripts/check-commit-msg.mjs", file]);
  rmSync(folder, { recursive: true, force: true });
  return status;
}

describe("commit message check", () => {
  it.each([
    "feat: x\n\nCo-Authored-By: Someone <someone@example.com>",
    "feat: x\n\nGenerated with [Claude Code](https://claude.com/claude-code)",
    "feat: x\n\n\u{1F916} automated",
  ])("given a tool signature, when checked, then it is rejected (%#)", (message) => {
    expect(check(message)).toBe(1);
  });

  it("given a plain conventional message, when checked, then it passes", () => {
    expect(check("feat(status): show the active account\n")).toBe(0);
  });
});
