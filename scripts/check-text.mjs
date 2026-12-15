#!/usr/bin/env node
// Recusa caracteres invisíveis e resíduos de cópia nos arquivos versionados ou em stage.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const INVISIBLE =
  /[\u00A0\u2002-\u200F\u202A-\u202F\u2060-\u2064\uFEFF\uFFFC\u{E0000}-\u{E007F}]|[\u{FE00}-\u{FE0F}]/u;
const RESIDUE = new RegExp(["oai" + "cite", "content" + "Reference", "turn0" + "search"].join("|"));
const BINARY = /\.(png|ico|icns)$/;

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
  encoding: "utf8",
})
  .split("\0")
  .filter((file) => file !== "" && !BINARY.test(file) && file !== "pnpm-lock.yaml");

let failed = false;
for (const file of files) {
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, index) => {
      if (INVISIBLE.test(line) || RESIDUE.test(line)) {
        console.error(`${file}:${index + 1}: invisible character or copy-paste residue`);
        failed = true;
      }
    });
}
process.exit(failed ? 1 : 0);
