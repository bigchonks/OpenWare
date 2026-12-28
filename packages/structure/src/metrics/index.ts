import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SourceFile } from "ts-morph";
import { type BaselineEntry, loadBaseline } from "../baseline.ts";
import { cognitiveComplexity } from "../check/complexity.ts";
import { parseTypeScript } from "../check/context.ts";
import { runtimeExports } from "../check/exports.ts";
import { functionName, functionsWithBody } from "../check/functions.ts";
import { lineCount } from "../check/limits.ts";
import { rustFunctions } from "../check/rust-source.ts";
import { listToolFiles } from "../repo.ts";
import { cyclomaticComplexity } from "./cyclomatic.ts";
import { duplicatedLines } from "./duplication.ts";
import { deepestChain, importCycles, importGraph } from "./import-graph.ts";

export interface ToolMetrics {
	duplicated_lines: number;
	largest_file_lines: number;
	deepest_import_chain: number;
	import_cycles: number;
	shared_exports: number;
	average_complexity: number;
	functions: number;
	baseline_entries: number;
}

/** One function's cognitive complexity, the measure of the structure rule's complexity limit. */
export interface FunctionComplexity {
	file: string;
	name: string;
	line: number;
	end_line: number;
	complexity: number;
}

export interface MetricsResult {
	tools: Record<string, ToolMetrics>;
	/** Per tool, every TypeScript and Rust source function with a body. */
	function_complexity: Record<string, FunctionComplexity[]>;
}

/** The role `unit-test` of structure.yaml. A *.spec.ts file in src/ is code like any other. */
const TEST_FILE = /\.test\.tsx?$/;
const TS_FILE = /\.tsx?$/;
const RUST_FILE = /\.rs$/;
/** A Rust file that holds only tests: tests.rs, or a file in a tests folder. */
const RUST_TEST_FILE = /(^|\/)tests(\.rs$|\/)/;
const SHARED_FILE = /^src\/shared\/[^/]+\.ts$/;

/** Tool ids under tools/ that hold at least one file. */
export function toolIds(root: string): string[] {
	const ids = listToolFiles(root).flatMap((path) => /^tools\/([^/]+)\//.exec(path)?.[1] ?? []);
	return [...new Set(ids)].sort();
}

/** Non-test files under the tool's src/ and crates/<crate>/src/. */
function sourceFiles(files: string[], tool: string): string[] {
	const prefix = `tools/${tool}/`;
	return files.filter((path) => {
		const local = path.slice(prefix.length);
		const isSource = local.startsWith("src/") || /^crates\/[^/]+\/src\//.test(local);
		return path.startsWith(prefix) && isSource && !TEST_FILE.test(path);
	});
}

function complexity(sources: SourceFile[]): { average: number; functions: number } {
	const scores = sources.flatMap((source) =>
		functionsWithBody(source.compilerNode).map(cyclomaticComplexity),
	);
	const total = scores.reduce((sum, score) => sum + score, 0);
	const average = scores.length === 0 ? 0 : Math.round((total / scores.length) * 100) / 100;
	return { average, functions: scores.length };
}

function functionComplexity(parsed: Map<string, SourceFile>): FunctionComplexity[] {
	return [...parsed].flatMap(([file, source]) => {
		const node = source.compilerNode;
		const lineOf = (position: number) => node.getLineAndCharacterOfPosition(position).line + 1;
		return functionsWithBody(node).map((fn) => ({
			file,
			name: functionName(fn),
			line: lineOf(fn.getStart(node)),
			end_line: lineOf(fn.getEnd()),
			complexity: cognitiveComplexity(fn),
		}));
	});
}

/** The complexity of the functions in the tool's Rust source, by the measure of the Rust limits. */
function rustFunctionComplexity(root: string, files: string[]): FunctionComplexity[] {
	return files.flatMap((file) =>
		rustFunctions(readFileSync(join(root, file), "utf8")).map((fn) => ({
			file,
			name: fn.name,
			line: fn.line,
			end_line: fn.endLine,
			complexity: fn.complexity,
		})),
	);
}

interface Inputs {
	root: string;
	files: string[];
	baseline: BaselineEntry[];
}

interface Measured {
	metrics: ToolMetrics;
	functions: FunctionComplexity[];
}

async function toolMetrics({ root, files, baseline }: Inputs, tool: string): Promise<Measured> {
	const prefix = `tools/${tool}/`;
	const sources = sourceFiles(files, tool);
	const typescript = sources.filter((path) => TS_FILE.test(path));
	const project = parseTypeScript(root, typescript);
	const parsed = new Map(
		typescript.map((path) => [path, project.getSourceFileOrThrow(join(root, path))] as const),
	);
	const graph = importGraph(parsed);
	const shared = [...parsed].filter(([path]) => SHARED_FILE.test(path.slice(prefix.length)));
	const { average, functions } = complexity([...parsed.values()]);
	const lines = sources.map((path) => lineCount(readFileSync(join(root, path), "utf8")));
	const metrics: ToolMetrics = {
		duplicated_lines: await duplicatedLines(root, sources),
		largest_file_lines: Math.max(0, ...lines),
		deepest_import_chain: deepestChain(graph),
		import_cycles: importCycles(graph),
		shared_exports: shared.reduce((sum, [, source]) => sum + runtimeExports(source).length, 0),
		average_complexity: average,
		functions,
		baseline_entries: baseline.filter((entry) => entry.file.startsWith(prefix)).length,
	};
	const rust = sources.filter((path) => RUST_FILE.test(path) && !RUST_TEST_FILE.test(path));
	return {
		metrics,
		functions: [...functionComplexity(parsed), ...rustFunctionComplexity(root, rust)],
	};
}

/** Architecture metrics for the ratchet, per tool. All tools when `tools` is empty. */
export async function collectMetrics(root: string, tools: string[] = []): Promise<MetricsResult> {
	const inputs = { root, files: listToolFiles(root), baseline: loadBaseline(root) };
	const result: MetricsResult = { tools: {}, function_complexity: {} };
	for (const tool of tools.length > 0 ? tools : toolIds(root)) {
		const { metrics, functions } = await toolMetrics(inputs, tool);
		result.tools[tool] = metrics;
		result.function_complexity[tool] = functions;
	}
	return result;
}
