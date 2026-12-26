// Regression checks for short profile URLs — run with `npm run check:pretty-url`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolveTarget } from "../lib/prettyUrl.ts";

if (process.env.NEXT_PUBLIC_BASE_PATH === "/dit") {
  assert.equal(
    resolveTarget("/dit/alice.png", "?ref=one", "#bio"),
    "/profile?ref=one&u=alice.png#bio"
  );
  assert.equal(resolveTarget("/dit/_next/static/missing.js", "", ""), null);
  console.log("pretty URLs with base path: all checks passed");
  process.exit(0);
}

execFileSync(
  process.execPath,
  ["node_modules/jiti/lib/jiti-cli.mjs", "scripts/check-pretty-url.mjs"],
  {
    env: { ...process.env, NEXT_PUBLIC_BASE_PATH: "/dit" },
    stdio: "inherit",
  }
);

for (const username of ["alice.png", "alice.json", "alice.js", "alice.css"]) {
  assert.equal(resolveTarget(`/${username}`, "", ""), `/profile?u=${username}`);
}
assert.equal(
  resolveTarget("/Alice.PNG", "?ref=one", "#bio"),
  "/profile?ref=one&u=alice.png#bio"
);
assert.equal(
  resolveTarget("/alice.example", "", ""),
  "/profile?u=alice.example"
);
assert.equal(resolveTarget("/profile", "", ""), null);
assert.equal(resolveTarget("/_next/static/missing.js", "", ""), null);
assert.equal(resolveTarget("/bad-name.png", "", ""), null);
assert.equal(
  resolveTarget("/pf-1234567890", "", ""),
  "/profile?u=pf-1234567890"
);
assert.equal(
  resolveTarget("/tk-1234567890", "", ""),
  "/discover?q=tk-1234567890"
);
assert.equal(
  resolveTarget("/0x1234567890123456789012345678901234567890", "", ""),
  "/wallet?u=0x1234567890123456789012345678901234567890"
);
console.log("pretty URLs: all checks passed");
