import { cruise, type ICruiseOptions, type ICruiseResult } from "dependency-cruiser";
import type { Finding } from "../check/types.ts";
import { loadStructure } from "../config.ts";
import { listToolFiles, readProjects } from "../repo.ts";
import { buildDepcruiseConfig, writeDepcruiseConfig } from "./depcruise-config.ts";

interface BabelStatement {
	type: string;
	source?: unknown;
	importKind?: string;
	exportKind?: string;
}

function isRuntimeModuleStatement(statement: BabelStatement): boolean {
	if (statement.importKind === "type" || statement.exportKind === "type") return false;
	if (statement.type === "ImportDeclaration") return true;
	const isExport =
		statement.type === "ExportNamedDeclaration" || statement.type === "ExportAllDeclaration";
	return isExport && statement.source !== null && statement.source !== undefined;
}

/**
 * dependency-cruiser parses TypeScript through the `typescript` package, which has no JavaScript API
 * from TypeScript 7 on. Babel parses the TypeScript instead, and this plugin keeps only the import and
 * re-export statements, so the plain JavaScript parser can read the result.
 */
function keepModuleStatements() {
	return {
		visitor: {
			Program(path: { node: { body: BabelStatement[] } }) {
				path.node.body = path.node.body.filter(isRuntimeModuleStatement);
			},
		},
	};
}

const BABEL_CONFIG = {
	babelrc: false,
	configFile: false,
	plugins: [keepModuleStatements],
	parserOpts: { plugins: ["typescript", "jsx"] },
	overrides: [{ test: /\.ts$/, parserOpts: { plugins: ["typescript"] } }],
};

export interface DepsResult {
	configPath: string;
	modulesCruised: number;
	findings: Finding[];
}

function toFindings(result: ICruiseResult, comments: Map<string, string>): Finding[] {
	return (result.summary.violations ?? []).map((violation) => ({
		rule: `deps:${violation.rule.name}`,
		file: violation.from,
		message: `imports ${violation.to}. ${comments.get(violation.rule.name) ?? ""}`.trim(),
	}));
}

/**
 * Writes the generated dependency-cruiser config and runs it over every TypeScript file in tools/, or
 * of the tools in `tools`, such as tools/press.
 */
export async function runDepcruise(root: string, tools: string[] = []): Promise<DepsResult> {
	const config = buildDepcruiseConfig(loadStructure(root), readProjects(root));
	const configPath = writeDepcruiseConfig(root, config);
	const isChosen = (file: string) =>
		tools.length === 0 || tools.some((tool) => file.startsWith(`${tool}/`));
	const files = listToolFiles(root).filter((file) => /\.tsx?$/.test(file) && isChosen(file));
	const known = new Set(files);
	const options = {
		...config.options,
		baseDir: root,
		validate: true,
		ruleSet: { forbidden: config.forbidden },
	} as ICruiseOptions;
	const { output } = await cruise(files, options, undefined, { babelConfig: BABEL_CONFIG });
	const result = (typeof output === "string" ? JSON.parse(output) : output) as ICruiseResult;
	const cruised = result.modules.filter(
		(module) => known.has(module.source) && module.dependencies.length > 0,
	);
	if (files.length > 0 && cruised.length === 0) {
		throw new Error(
			"dependency-cruiser found no imports in tools/. Is @babel/core resolvable from dependency-cruiser?",
		);
	}
	const comments = new Map(config.forbidden.map((rule) => [rule.name, rule.comment]));
	return {
		configPath,
		modulesCruised: result.summary.totalCruised,
		findings: toFindings(result, comments),
	};
}
