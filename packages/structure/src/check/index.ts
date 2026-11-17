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
	/**
	 * Only report findings for files under these paths (absolute, or relative to `cwd`). Paths
	 * inside tools limit the analysis to those tools.
	 */
	paths?: string[];
	cwd?: string;
	/** Accept the findings listed in structure-baseline.yaml. On by default. */
	baseline?: boolean;
	/** Repository-relative paths whose baseline entries are ignored, so their findings always count. */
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
	const context = buildContext(root, loadStructure(root), scope.tools);
	const all = RULES.flatMap((rule) => rule(context))
		.filter((item) => scope.includes(item.file))
		.sort(compareFindings);
	const entries = options.baseline === false ? [] : loadBaseline(root);
	const { findings, baselined } = applyBaseline(all, entries, options.changed);
	return { findings, filesChecked: context.files.length, baselined };
}
