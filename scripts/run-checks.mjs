// Runs every `check:*` script in package.json (`npm run check`), so CI picks
// up a new one without a workflow change. All of them run; the exit code is 1
// if any failed, and the failed ones are listed at the end.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const { scripts } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8")
);
const names = Object.keys(scripts).filter((name) => name.startsWith("check:"));
if (names.length === 0) {
  console.error("No check:* scripts found in package.json");
  process.exit(1);
}
const failed = [];

for (const name of names) {
  console.log(`\n> npm run ${name}`);
  const { status, error } = spawnSync("npm", ["run", "--silent", name], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (error) console.error(error.message);
  if (status !== 0) failed.push(name);
}

console.log(
  `\n${names.length - failed.length}/${names.length} check scripts passed`
);
if (failed.length > 0) {
  console.error(`Failed: ${failed.join(", ")}`);
  process.exit(1);
}
