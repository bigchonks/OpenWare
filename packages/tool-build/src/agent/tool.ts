#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { CreateSession } from "../../../tool-sdk/src/headless/index.ts";
import type { Catalog } from "./index.ts";
import { main } from "./stdio.ts";

// A browser tool's command line and MCP server, run from this repository:
//   node packages/tool-build/src/agent/tool.ts <tool> <mode> [arguments]
// where <tool> is its folder under tools/. Node runs this module as it is. A build of the tool
// holds the same thing as one file, agent.mjs (agent-build.ts).

const ROOT = fileURLToPath(new URL("../../../..", import.meta.url));

const [tool = "", ...args] = process.argv.slice(2);
const project = process.env.OPENWARE_PROJECT ?? tool;
try {
	const catalog = JSON.parse(
		readFileSync(join(ROOT, "product/agents", `${project}.json`), "utf8"),
	) as Catalog;
	const entry = pathToFileURL(join(ROOT, "tools", tool, "src/headless.ts")).href;
	const { createSession } = (await import(entry)) as { createSession: CreateSession };
	const version = process.env.OPENWARE_VERSION ?? "0.0.0-dev";
	await main({ name: tool, version, catalog, createSession }, args);
} catch (error) {
	const reason = error instanceof Error ? error.message : String(error);
	process.stderr.write(`Usage: tool.ts <tool> <mode> [arguments]. ${reason}\n`);
	process.exitCode = 1;
}
