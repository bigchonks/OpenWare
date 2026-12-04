import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { parse, stringify } from "yaml";
import type { Finding } from "./check/types.ts";

export const BASELINE_FILE = "structure-baseline.yaml";
const SCHEMA_FILE = "schemas/structure-baseline.schema.json";
const HEADER =
	"# Findings of `openware check` accepted in existing code after structure.yaml was tightened. Written by `openware baseline write`.\n";

export interface BaselineEntry {
	rule: string;
	file: string;
	count: number;
}

export class BaselineError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "BaselineError";
	}
}

/** The entries of structure-baseline.yaml, or none when the file does not exist. */
export function loadBaseline(root: string): BaselineEntry[] {
	const path = join(root, BASELINE_FILE);
	if (!existsSync(path)) return [];
	const data: unknown = parse(readFileSync(path, "utf8"));
	const ajv = new Ajv2020({ allErrors: true, strict: true });
	const validate = ajv.compile(JSON.parse(readFileSync(join(root, SCHEMA_FILE), "utf8")));
	if (!validate(data)) {
		const problems = (validate.errors ?? []).map(
			(error) => `  - ${BASELINE_FILE}${error.instancePath}: ${error.message ?? "invalid"}`,
		);
		throw new BaselineError(`Invalid ${BASELINE_FILE}:\n${problems.join("\n")}`);
	}
	return (data as { entries: BaselineEntry[] }).entries;
}

/** Repository-relative paths listed one per line in `file`, as given to `--changed`. */
export function readChangedPaths(cwd: string, file: string): string[] {
	const path = resolve(cwd, file);
	if (!existsSync(path)) throw new BaselineError(`--changed: ${file} does not exist.`);
	return readFileSync(path, "utf8")
		.split("\n")
		.map((line) => line.trim().replace(/^\.\//, ""))
		.filter((line) => line !== "");
}

const keyOf = (rule: string, file: string): string => `${rule}\u0000${file}`;

/**
 * Removes up to `count` findings per baseline entry. Entries for `changed` files are ignored, so
 * findings in changed files always count.
 */
export function applyBaseline(
	findings: Finding[],
	entries: BaselineEntry[],
	changed: string[] = [],
): { findings: Finding[]; baselined: number } {
	const skipped = new Set(changed);
	const allowance = new Map<string, number>();
	for (const entry of entries) {
		if (skipped.has(entry.file)) continue;
		const key = keyOf(entry.rule, entry.file);
		allowance.set(key, (allowance.get(key) ?? 0) + entry.count);
	}
	const kept = findings.filter((item) => {
		const key = keyOf(item.rule, item.file);
		const left = allowance.get(key) ?? 0;
		if (left === 0) return true;
		allowance.set(key, left - 1);
		return false;
	});
	return { findings: kept, baselined: findings.length - kept.length };
}

/** One entry per rule and file, counting its findings. */
export function baselineFrom(findings: Finding[]): BaselineEntry[] {
	const entries = new Map<string, BaselineEntry>();
	for (const item of findings) {
		const key = keyOf(item.rule, item.file);
		const entry = entries.get(key) ?? { rule: item.rule, file: item.file, count: 0 };
		entry.count += 1;
		entries.set(key, entry);
	}
	return [...entries.values()].sort(
		(a, b) => a.file.localeCompare(b.file) || a.rule.localeCompare(b.rule),
	);
}

export function writeBaseline(root: string, entries: BaselineEntry[]): string {
	const path = join(root, BASELINE_FILE);
	writeFileSync(path, `${HEADER}${stringify({ entries })}`);
	return path;
}
