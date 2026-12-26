// Regression checks for short profile URLs — run with `npm run check:pretty-url`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolveTarget } from "../lib/prettyUrl.ts";

if (!process.argv.includes("--worker")) {
  for (const basePath of ["", "/dit"]) {
    execFileSync(
      process.execPath,
      [
        ...process.execArgv,
        "node_modules/jiti/lib/jiti-cli.mjs",
        "scripts/check-pretty-url.mjs",
        "--worker",
      ],
      {
        env: { ...process.env, NEXT_PUBLIC_BASE_PATH: basePath },
        stdio: "inherit",
      }
    );
  }
  process.exit(0);
}

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const resolve = (path, search = "", hash = "") =>
  resolveTarget(`${basePath}${path}`, search, hash);

for (const username of ["alice.png", "alice.json", "alice.js", "alice.css"]) {
  assert.equal(resolve(`/${username}`), `/profile?u=${username}`);
}
assert.equal(
  resolve("/Alice.PNG", "?ref=one", "#bio"),
  "/profile?ref=one&u=alice.png#bio"
);
assert.equal(resolve("/alice.example"), "/profile?u=alice.example");
assert.equal(resolve("/profile"), null);
assert.equal(resolve("/_next/static/missing.js"), null);
assert.equal(resolve("/bad-name.png"), null);
assert.equal(resolve("/pf-1234567890"), "/profile?u=pf-1234567890");
assert.equal(resolve("/tk-1234567890"), "/discover?q=tk-1234567890");
assert.equal(
  resolve("/0x1234567890123456789012345678901234567890"),
  "/wallet?u=0x1234567890123456789012345678901234567890"
);
console.log(`pretty URLs (${basePath || "root"}): all checks passed`);
