// Runs every `check:*` script in package.json (`npm run check`), so CI picks
// up a new one without a workflow change. All of them run; the exit code is 1
// if any failed, and the failed ones are listed at the end.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The repo root, so npm finds these scripts from any folder
const root = fileURLToPath(new URL("..", import.meta.url));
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
  // An empty script would always pass, so it counts as a failure
  if (!scripts[name].trim()) {
    console.error(`${name} is empty`);
    failed.push(name);
    continue;
  }
  // Windows needs a shell for npm.cmd, and then one command string
  const { status, error } =
    process.platform === "win32"
      ? spawnSync(`npm run --silent ${name}`, {
          cwd: root,
          stdio: "inherit",
          shell: true,
        })
      : spawnSync("npm", ["run", "--silent", name], {
          cwd: root,
          stdio: "inherit",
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
