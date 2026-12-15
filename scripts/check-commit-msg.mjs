#!/usr/bin/env node
// Recusa assinatura de ferramenta e trailer de coautoria. Uso: <arquivo da mensagem> ou --range <base>..<head>.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const FORBIDDEN = [
  /co-authored-by\s*:/i,
  /\b(generated|created|written|built|made|co-created)\s+(with|by)\b.{0,40}\b(claude|chatgpt|copilot|cursor|gemini|codex|ai)\b/i,
  /\b(gerado|criado|escrito|feito)\s+(com|por|pelo)\b.{0,40}\b(claude|chatgpt|copilot|cursor|gemini|codex|ia)\b/i,
  /claude\.com\/claude-code|claude\.ai\/code/i,
  /\u{1F916}/u,
];

const [first, second] = process.argv.slice(2);
if (first === undefined) {
  console.error("usage: check-commit-msg.mjs <message-file> | --range <base>..<head>");
  process.exit(2);
}

const messages =
  first === "--range"
    ? execFileSync("git", ["log", "--format=%B%x00", second ?? "HEAD"], { encoding: "utf8" }).split("\0")
    : [readFileSync(first, "utf8").replace(/^#.*$/gm, "")];

const found = messages.filter((message) => FORBIDDEN.some((pattern) => pattern.test(message)));
if (found.length > 0) {
  console.error("Commit message rejected: remove the tool signature or co-author trailer.");
  process.exit(1);
}
