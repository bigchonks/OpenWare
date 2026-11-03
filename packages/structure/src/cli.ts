#!/usr/bin/env node
import { parseArgs } from "node:util";
import { checkStructure } from "./check/index.ts";
import { loadStructure, StructureConfigError } from "./config.ts";
import { checkDependencyPolicy } from "./dependency-policy.ts";
import { runDepcruise } from "./deps/run-depcruise.ts";
import { runKnip, runRustChecks } from "./external.ts";
import { findRoot, relativePath } from "./repo.ts";
import { formatFindings } from "./report.ts";
import {
	newComponent,
	newCrate,
	newFeature,
	newLogic,
	ScaffoldError,
} from "./scaffold/scaffold.ts";

const USAGE = `Usage: suite <command> [options]

Checks:
  suite check [paths...] [--json]   Structure checker for tools/ (or only the given paths)
  suite check:deps [--json]         Generated dependency-cruiser import rules
  suite check:policy [--json]       Pinned versions, catalog references and per-project allowlists
  suite check:knip [--json]         Unused files, exports and dependencies (knip)
  suite check:rust                  cargo clippy (warnings are errors) and cargo fmt --check

Scaffolding:
  suite new feature <tool> <feature>
  suite new logic <tool> <feature> <name>
  suite new component <tool> <feature> <Name>
  suite new crate <tool> <name>`;

class UsageError extends Error {}

interface Options {
	root: string;
	args: string[];
	json: boolean;
}

function print(json: boolean, data: unknown, text: string): void {
	console.log(json ? JSON.stringify(data, null, 2) : text);
}

function check({ root, args, json }: Options): number {
	const result = checkStructure(root, { paths: args, cwd: process.cwd() });
	const passed = `Structure check passed: ${result.filesChecked} files, no problems.`;
	print(json, result, formatFindings(result.findings, passed));
	return result.findings.length === 0 ? 0 : 1;
}

async function checkDeps({ root, json }: Options): Promise<number> {
	const result = await runDepcruise(root);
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
};

function scaffold({ root, args }: Options): number {
	const [kind = "", ...rest] = args;
	const command = SCAFFOLDS[kind];
	if (command === undefined || rest.length !== command.arity) throw new UsageError();
	const created = command.run(root, rest);
	console.log(`Created:\n${created.map((path) => `  ${path}`).join("\n")}`);
	if (kind === "feature") console.log("Next: mount the feature's panel in src/main.tsx.");
	return 0;
}

const COMMANDS: Record<string, (options: Options) => number | Promise<number>> = {
	check,
	"check:deps": checkDeps,
	"check:policy": checkPolicy,
	"check:knip": ({ root, json }) => runKnip(root, json),
	"check:rust": ({ root }) => runRustChecks(root),
	new: scaffold,
};

async function main(argv: string[]): Promise<number> {
	const { values, positionals } = parseArgs({
		args: argv,
		allowPositionals: true,
		options: {
			json: { type: "boolean", default: false },
			help: { type: "boolean", short: "h", default: false },
		},
	});
	const [name = "", ...args] = positionals;
	const command = COMMANDS[name];
	if (values.help || command === undefined) {
		console.log(USAGE);
		return values.help ? 0 : 2;
	}
	return command({ root: findRoot(process.cwd()), args, json: values.json });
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
	else if (error instanceof ScaffoldError || error instanceof StructureConfigError)
		console.error(error.message);
	else throw error;
	process.exitCode = 2;
}
