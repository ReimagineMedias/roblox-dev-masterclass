import { execFileSync } from "node:child_process";
import { formatError, validateSubject } from "./check-commit-msg.mjs";

const range = process.argv[2];
if (!range || process.argv.length !== 3 || !/^[^\s.]+\.\.[^\s.]+$/.test(range)) {
  console.error("Usage: node scripts/check-commit-range.mjs <from>..<to>");
  process.exitCode = 2;
} else {
  const output = execFileSync("git", ["log", "-z", "--format=%H%x00%s", range], {
    encoding: "utf8",
  });
  const fields = output.split("\0").filter(Boolean);
  let invalid = 0;

  for (let index = 0; index < fields.length; index += 2) {
    const hash = fields[index];
    const subject = fields[index + 1] ?? "";
    const error = validateSubject(subject);
    if (error) {
      invalid += 1;
      console.error(`${hash}: ${formatError(error, subject)}\n`);
    }
  }

  if (invalid > 0) {
    console.error(`${invalid} commit${invalid === 1 ? "" : "s"} did not pass the commit subject check.`);
    process.exitCode = 1;
  }
}
