#!/usr/bin/env node
/**
 * Stages a compiled service + runtime node_modules for AWS SAM Lambda packaging.
 */
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const serviceDirName = process.argv[2];
const artifactsDir = process.argv[3];

if (!serviceDirName || !artifactsDir) {
  console.error("Usage: stage-lambda.mjs <service-dir-name> <artifacts-dir>");
  process.exit(1);
}

const infraDir = dirname(dirname(fileURLToPath(import.meta.url)));
const rootDir = dirname(infraDir);
const servicePath = join(rootDir, "services", serviceDirName);
const servicePkg = JSON.parse(readFileSync(join(servicePath, "package.json"), "utf8"));

const runtimeDeps = { ...servicePkg.dependencies };
delete runtimeDeps["@shopflow/shared"];

const lambdaPkg = {
  name: `shopflow-lambda-${serviceDirName}`,
  private: true,
  type: "module",
  dependencies: {
    ...runtimeDeps,
    "@shopflow/shared": "file:./vendor/shared",
  },
};

writeFileSync(join(artifactsDir, "package.json"), JSON.stringify(lambdaPkg, null, 2));

const vendorShared = join(artifactsDir, "vendor", "shared");
rmSync(vendorShared, { recursive: true, force: true });
mkdirSync(vendorShared, { recursive: true });
cpSync(join(rootDir, "packages", "shared", "package.json"), join(vendorShared, "package.json"));
cpSync(join(rootDir, "packages", "shared", "dist"), join(vendorShared, "dist"), { recursive: true });

execSync("npm install --omit=dev --no-audit --no-fund", {
  cwd: artifactsDir,
  stdio: "inherit",
});