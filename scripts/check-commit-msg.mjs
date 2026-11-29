import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TYPES = ["feat", "fix", "docs", "style", "refactor", "perf", "test", "build", "ci", "chore", "revert"];
const EXAMPLE = "ci: check that every commit follows conventional commits";

export function validateSubject(subject) {
  if (subject.startsWith("Merge ") || subject.startsWith('Revert "')) {
    return null;
  }

  if (subject.length > 100) {
    return "the subject must be at most 100 characters";
  }

  const match = /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([^)]+\))?!?: (.+)$/.exec(subject);
  if (!match || !TYPES.includes(match[1])) {
    return "the subject must use type(scope)?: lowercase description";
  }
  if (!/^[a-z]/.test(match[3])) {
    return "the description must start with a lowercase letter";
  }
  if (match[3].endsWith(".")) {
    return "the subject must not end with a period";
  }
  return null;
}

export function validateMessage(message) {
  return validateSubject(message.split(/\r?\n/, 1)[0]);
}

export function formatError(error, subject) {
  return `Invalid commit subject: ${JSON.stringify(subject)}\n${error}.\nExample: ${EXAMPLE}`;
}

function main() {
  const messagePath = process.argv[2];
  if (!messagePath || process.argv.length !== 3) {
    console.error(`Usage: node scripts/check-commit-msg.mjs <message-file>\nExample subject: ${EXAMPLE}`);
    process.exitCode = 2;
    return;
  }

  const message = readFileSync(messagePath, "utf8");
  const subject = message.split(/\r?\n/, 1)[0];
  const error = validateSubject(subject);
  if (error) {
    console.error(formatError(error, subject));
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
