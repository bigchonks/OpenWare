#!/usr/bin/env node
import { parseArgs } from "node:util";
import {
	BASELINE_FILE,
	BaselineError,
	baselineFrom,
	readChangedPaths,
	writeBaseline,
} from "./baseline.ts";
import { checkStructure } from "./check/index.ts";
import { loadStructure, StructureConfigError } from "./config.ts";
import { checkDependencyPolicy } from "./dependency-policy.ts";
import { runDepcruise } from "./deps/run-depcruise.ts";
import { runKnip, runRustChecks } from "./external.ts";
import { loadRegistry } from "./manifests.ts";
import { formatMetrics } from "./metrics/format.ts";
import { collectMetrics, toolIds } from "./metrics/index.ts";
import { findRoot, relativePath } from "./repo.ts";
import { formatFindings } from "./report.ts";
import {
	newComponent,
	newCrate,
	newFeature,
	newLogic,
	newTool,
	ScaffoldError,
} from "./scaffold/scaffold.ts";
import { checkSecurity } from "./security/index.ts";

const USAGE = `Usage: openware <command> [options]

Checks:
  openware check [paths...] [--json]   Structure checker for tools/ (or only the tools of the given
                                    paths, reporting those paths)
        [--changed <file>]          Only the paths listed in <file> changed: rules about a single
                                    file look at those alone, and their findings ignore the baseline
        [--no-baseline]             Report findings that structure-baseline.yaml accepts
  openware check:deps [tools/<tool>...] [--json]
                                    Generated dependency-cruiser import rules
  openware check:policy [--json]       Pinned versions, catalog references and per-project allowlists
  openware check:knip [tools/<tool>...] [--json]
                                    Unused files and exports, unlisted packages (knip)
  openware check:security [paths...] [--json]
                                    Static security scan of tools/ (parsed, never run), or only of
                                    the tools of the given paths
        [--changed <file>]          Scan only the paths listed in <file>
  openware check:rust                  cargo clippy (warnings are errors) and cargo fmt --check

Ratchet:
  openware metrics [tools...] [--json] Architecture metrics per tool
  openware baseline write              Record the current findings of openware check in structure-baseline.yaml

Releases:
  openware registry                    Every tool's manifest entry, as JSON, for release builds

Scaffolding:
  openware new feature <tool> <feature>
  openware new logic <tool> <feature> <name>
  openware new component <tool> <feature> <Name>
  openware new tool <tool> "<Name>"    Owner files for a new tool
  openware new crate <tool> <name>     Owner command: a WebAssembly crate with its Cargo.toml`;

class UsageError extends Error {}

interface Options {
	root: string;
	args: string[];
	json: boolean;
	baseline: boolean;
	changed: string | undefined;
}

function plural(count: number, word: string, many = `${word}s`): string {
	return `${count} ${count === 1 ? word : many}`;
}

function print(json: boolean, data: unknown, text: string): void {
	console.log(json ? JSON.stringify(data, null, 2) : text);
}

function check({ root, args, json, baseline, changed }: Options): number {
	const cwd = process.cwd();
	const result = checkStructure(root, {
		paths: args,
		cwd,
		baseline,
		...(changed === undefined ? {} : { changed: readChangedPaths(cwd, changed) }),
	});
	const passed = `Structure check passed: ${result.filesChecked} files, no problems.`;
	const accepted =
		result.baselined === 0
			? ""
			: `\n${plural(result.baselined, "finding")} accepted by ${BASELINE_FILE}.`;
	print(json, result, `${formatFindings(result.findings, passed)}${accepted}`);
	return result.findings.length === 0 ? 0 : 1;
}

function checkSecurityCommand({ root, args, json, changed }: Options): number {
	const cwd = process.cwd();
	const only = changed === undefined ? {} : { changed: readChangedPaths(cwd, changed) };
	const result = checkSecurity(root, { paths: args, cwd, ...only });
	const passed = `Security check passed: ${result.filesChecked} files, no problems.`;
	print(json, result, formatFindings(result.findings, passed));
	return result.findings.length === 0 ? 0 : 1;
}

async function metrics({ root, args, json }: Options): Promise<number> {
	const unknown = args.filter((tool) => !toolIds(root).includes(tool));
	if (unknown.length > 0) {
		console.error(`No such tool: ${unknown.join(", ")}. Tools: ${toolIds(root).join(", ")}.`);
		return 2;
	}
	const result = await collectMetrics(root, args);
	print(json, result, formatMetrics(result));
	return 0;
}

function baseline({ root, args }: Options): number {
	if (args.length !== 1 || args[0] !== "write") throw new UsageError();
	const findings = checkStructure(root, { baseline: false }).findings;
	const entries = baselineFrom(findings);
	const path = writeBaseline(root, entries);
	console.log(
		`Wrote ${plural(entries.length, "entry", "entries")} (${plural(findings.length, "finding")}) to ${relativePath(root, path)}.`,
	);
	return 0;
}

async function checkDeps({ root, args, json }: Options): Promise<number> {
	const result = await runDepcruise(root, args);
	const passed = `Import rules passed: ${result.modulesCruised} modules, no problems.`;
	const text = `${formatFindings(result.findings, passed)}\nRules written to ${relativePath(root, result.configPath)}.`;
	print(json, result, text);
	return result.findings.length === 0 ? 0 : 1;
}

function checkPolicy({ root, json }: Options): number {
	const structure = loadStructure(root);
	const findings = checkDependencyPolicy(root, {
		platform_packages: structure.platformPackages,
		tool_dev_packages: structure.dependencies.toolDevPackages,
		platform_crates: structure.dependencies.platformCrates,
	}).map((finding) => ({ rule: "dependency-policy", ...finding }));
	print(json, { findings }, formatFindings(findings, "Dependency policy passed: no problems."));
	return findings.length === 0 ? 0 : 1;
}

const SCAFFOLDS: Record<
	string,
	{ arity: number; run: (root: string, args: string[]) => string[] }
> = {
	feature: { arity: 2, run: (root, [tool = "", feature = ""]) => newFeature(root, tool, feature) },
	logic: {
		arity: 3,
		run: (root, [tool = "", feature = "", name = ""]) => newLogic(root, tool, feature, name),
	},
	component: {
		arity: 3,
		run: (root, [tool = "", feature = "", name = ""]) => newComponent(root, tool, feature, name),
	},
	crate: { arity: 2, run: (root, [tool = "", name = ""]) => newCrate(root, tool, name) },
	tool: { arity: 2, run: (root, [tool = "", name = ""]) => newTool(root, tool, name) },
};

const NEXT: Record<string, (args: string[]) => string> = {
	feature: () =>
		"Next: place the feature's parts in the tool's frame in src/app/, which src/main.tsx mounts. Create the frame if the tool has none yet (docs/styling.md, The frame).",
	crate: ([, name = ""]) =>
		`Next: run cargo check --offline -p ${name} to add the crate to Cargo.lock. build:wasm builds with --locked and fails until it is there.`,
	tool: () =>
		"Next: add the project that owns the tool to product/projects.yaml, then run pnpm install.",
};

function scaffold({ root, args }: Options): number {
	const [kind = "", ...rest] = args;
	const command = SCAFFOLDS[kind];
	if (command === undefined || rest.length !== command.arity) throw new UsageError();
	const created = command.run(root, rest);
	console.log(`Created:\n${created.map((path) => `  ${path}`).join("\n")}`);
	const next = NEXT[kind];
	if (next !== undefined) console.log(next(rest));
	return 0;
}

function registry({ root }: Options): number {
	const tools = loadRegistry(root).tools.map((tool) => ({
		id: tool.id,
		name: tool.name,
		description: tool.description,
		project: tool.project,
		capabilities: tool.capabilities,
		telemetry_events: tool.telemetryEvents,
		opens: tool.opens,
		dir: tool.dir,
	}));
	console.log(JSON.stringify({ tools }));
	return 0;
}

const COMMANDS: Record<string, (options: Options) => number | Promise<number>> = {
	check,
	"check:deps": checkDeps,
	"check:policy": checkPolicy,
	"check:knip": ({ root, args, json }) => runKnip(root, json, args),
	"check:security": checkSecurityCommand,
	"check:rust": ({ root }) => runRustChecks(root),
	metrics,
	baseline,
	new: scaffold,
	registry,
};

async function main(argv: string[]): Promise<number> {
	const { values, positionals } = parseArgs({
		args: argv,
		allowPositionals: true,
		options: {
			json: { type: "boolean", default: false },
			changed: { type: "string" },
			"no-baseline": { type: "boolean", default: false },
			help: { type: "boolean", short: "h", default: false },
		},
	});
	const [name = "", ...args] = positionals;
	const command = COMMANDS[name];
	if (values.help || command === undefined) {
		console.log(USAGE);
		return values.help ? 0 : 2;
	}
	return command({
		root: findRoot(process.cwd()),
		args,
		json: values.json,
		baseline: !values["no-baseline"],
		changed: values.changed,
	});
}

function isArgumentError(error: unknown): error is Error {
	return (
		error instanceof TypeError && "code" in error && String(error.code).startsWith("ERR_PARSE_ARGS")
	);
}

try {
	process.exitCode = await main(process.argv.slice(2));
} catch (error) {
	if (error instanceof UsageError) console.error(USAGE);
	else if (isArgumentError(error)) console.error(`${error.message}\n\n${USAGE}`);
	else if (
		error instanceof ScaffoldError ||
		error instanceof StructureConfigError ||
		error instanceof BaselineError
	)
		console.error(error.message);
	else throw error;
	process.exitCode = 2;
}
