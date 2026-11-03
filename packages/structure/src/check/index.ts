import { resolve } from "node:path";
import { loadStructure } from "../config.ts";
import { relativePath } from "../repo.ts";
import { buildContext } from "./context.ts";
import { checkExports } from "./exports.ts";
import { checkImports } from "./imports.ts";
import { checkPurity } from "./purity.ts";
import { checkRoles } from "./roles.ts";
import { checkRust } from "./rust.ts";
import { checkShared } from "./shared.ts";
import { checkSiblings } from "./siblings.ts";
import { checkSize } from "./size.ts";
import { checkSuppressions } from "./suppressions.ts";
import type { Finding, Rule } from "./types.ts";

export type { Finding } from "./types.ts";

const RULES: Rule[] = [
	checkRoles,
	checkExports,
	checkImports,
	checkPurity,
	checkShared,
	checkSiblings,
	checkSize,
	checkSuppressions,
	checkRust,
];

export interface CheckOptions {
	/** Only report findings for files under these paths (absolute, or relative to `cwd`). */
	paths?: string[];
	cwd?: string;
}

function inScope(root: string, options: CheckOptions): (finding: Finding) => boolean {
	const prefixes = (options.paths ?? []).map((path) =>
		relativePath(root, resolve(options.cwd ?? root, path)).replace(/\/$/, ""),
	);
	if (prefixes.length === 0 || prefixes.includes("")) return () => true;
	return (item) =>
		prefixes.some((prefix) => item.file === prefix || item.file.startsWith(`${prefix}/`));
}

function compare(a: Finding, b: Finding): number {
	return (
		a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0) || a.rule.localeCompare(b.rule)
	);
}

export interface CheckResult {
	findings: Finding[];
	filesChecked: number;
}

/** Runs every structure rule from structure.yaml against the tools/ directory under `root`. */
export function checkStructure(root: string, options: CheckOptions = {}): CheckResult {
	const context = buildContext(root, loadStructure(root));
	const keep = inScope(root, options);
	const findings = RULES.flatMap((rule) => rule(context))
		.filter(keep)
		.sort(compare);
	return { findings, filesChecked: context.files.length };
}
