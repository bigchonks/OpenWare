import { resolve } from "node:path";
import { applyBaseline, loadBaseline } from "../baseline.ts";
import { loadStructure } from "../config.ts";
import { relativePath } from "../repo.ts";
import { buildContext } from "./context.ts";
import { checkExports } from "./exports.ts";
import { checkImports } from "./imports.ts";
import { checkPurity } from "./purity.ts";
import { checkReimplementation } from "./reimplementation.ts";
import { checkRoles } from "./roles.ts";
import { checkRust } from "./rust.ts";
import { checkShared } from "./shared.ts";
import { checkSiblings } from "./siblings.ts";
import { checkSize } from "./size.ts";
import { checkStyle } from "./style.ts";
import { checkSuppressions } from "./suppressions.ts";
import { compareFindings, type Finding, type Rule } from "./types.ts";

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
	checkReimplementation,
	checkStyle,
];

export interface CheckOptions {
	/** Only report findings for files under these paths (absolute, or relative to `cwd`). */
	paths?: string[];
	cwd?: string;
	/** Accept the findings listed in structure-baseline.yaml. On by default. */
	baseline?: boolean;
	/** Repository-relative paths whose baseline entries are ignored, so their findings always count. */
	changed?: string[];
}

function inScope(root: string, options: CheckOptions): (finding: Finding) => boolean {
	const prefixes = (options.paths ?? []).map((path) =>
		relativePath(root, resolve(options.cwd ?? root, path)).replace(/\/$/, ""),
	);
	if (prefixes.length === 0 || prefixes.includes("")) return () => true;
	return (item) =>
		prefixes.some((prefix) => item.file === prefix || item.file.startsWith(`${prefix}/`));
}

export interface CheckResult {
	findings: Finding[];
	filesChecked: number;
	/** Findings accepted by structure-baseline.yaml. */
	baselined: number;
}

/** Runs every structure rule from structure.yaml against the tools/ directory under `root`. */
export function checkStructure(root: string, options: CheckOptions = {}): CheckResult {
	const context = buildContext(root, loadStructure(root));
	const keep = inScope(root, options);
	const all = RULES.flatMap((rule) => rule(context))
		.filter(keep)
		.sort(compareFindings);
	const entries = options.baseline === false ? [] : loadBaseline(root);
	const { findings, baselined } = applyBaseline(all, entries, options.changed);
	return { findings, filesChecked: context.files.length, baselined };
}
