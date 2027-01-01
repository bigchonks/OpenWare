import { applyBaseline, loadBaseline } from "../baseline.ts";
import { loadStructure } from "../config.ts";
import { buildContext } from "./context.ts";
import { checkExports } from "./exports.ts";
import { checkImports } from "./imports.ts";
import { checkPurity } from "./purity.ts";
import { checkReimplementation } from "./reimplementation.ts";
import { checkRoles } from "./roles.ts";
import { checkRust } from "./rust.ts";
import { pathScope } from "./scope.ts";
import { checkShared } from "./shared.ts";
import { checkSiblings } from "./siblings.ts";
import { checkSize } from "./size.ts";
import { checkStyle } from "./style.ts";
import { checkSuppressions } from "./suppressions.ts";
import { compareFindings, type Finding, onlyChanged, type Rule } from "./types.ts";

export type { Finding } from "./types.ts";

/** The rules that judge a file by its place among the others, so a change can break them elsewhere. */
const RULES: Rule[] = [checkRoles, checkImports, checkShared, checkSiblings, checkReimplementation];
/** The rules that judge each file by itself: one that has not changed passes as it did before. */
const FILE_RULES: Rule[] = [
	checkExports,
	checkPurity,
	checkSize,
	checkSuppressions,
	checkRust,
	checkStyle,
];

export interface CheckOptions {
	/**
	 * Only report findings for files under these paths (absolute, or relative to `cwd`). Paths
	 * inside tools limit the analysis to those tools.
	 */
	paths?: string[];
	cwd?: string;
	/** Accept the findings listed in structure-baseline.yaml. On by default. */
	baseline?: boolean;
	/**
	 * Repository-relative paths that changed. Their baseline entries are ignored, so their findings
	 * always count, and the rules that judge a file by itself look at no other file.
	 */
	changed?: string[];
}

export interface CheckResult {
	findings: Finding[];
	filesChecked: number;
	/** Findings accepted by structure-baseline.yaml. */
	baselined: number;
}

/** Runs every structure rule from structure.yaml against the tools/ directory under `root`. */
export function checkStructure(root: string, options: CheckOptions = {}): CheckResult {
	const scope = pathScope(root, options.paths, options.cwd);
	const whole = buildContext(root, loadStructure(root), scope.tools);
	const changed = options.changed === undefined ? undefined : new Set(options.changed);
	const context = { ...whole, changed };
	const looked = onlyChanged(context);
	const all = [
		...RULES.flatMap((rule) => rule(context)),
		...FILE_RULES.flatMap((rule) => rule(looked)),
	]
		.filter((item) => scope.includes(item.file))
		.sort(compareFindings);
	const entries = options.baseline === false ? [] : loadBaseline(root);
	const { findings, baselined } = applyBaseline(all, entries, options.changed);
	return { findings, filesChecked: context.files.length, baselined };
}
