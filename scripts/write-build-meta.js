"use strict";

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

let commit = "";
try {
  commit = execSync("git rev-parse HEAD", { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
} catch (_) {
  commit = "";
}
if (!commit && process.env.GITHUB_SHA) {
  commit = String(process.env.GITHUB_SHA).trim();
}
if (!/^[0-9a-f]{7,40}$/i.test(commit) && process.env.CI) {
  throw new Error("build-meta.json konnte ohne gueltigen Git-Commit-SHA in CI nicht erzeugt werden.");
}

const meta = {
  version: pkg.version || "1.0.0",
  commit,
  shortCommit: commit ? commit.slice(0, 7) : "",
  builtAt: new Date().toISOString()
};

fs.writeFileSync(path.join(ROOT, "build-meta.json"), JSON.stringify(meta, null, 2) + "\n", "utf8");
console.log("[build-meta] geschrieben:", meta.shortCommit || "no-git", meta.version);
