import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ALLOWED_PACKAGES_TOKEN, type Role, roleById, type Structure } from "../config.ts";
import type { Project } from "../manifests.ts";
import { escapeRegex, roleRegex } from "./glob-regex.ts";

/** Generated from structure.yaml and projects.yaml on every run, so it lives in the ignored dist/ folder. */
export const GENERATED_CONFIG = "packages/structure/dist/dependency-cruiser.json";

export interface DepcruiseRule {
	name: string;
	comment: string;
	severity: "error";
	from: { path: string; pathNot?: string[] };
	to: {
		path?: string;
		pathNot?: string[];
		couldNotResolve?: boolean;
		dependencyTypesNot?: string[];
	};
}

export interface DepcruiseConfig {
	forbidden: DepcruiseRule[];
	options: {
		doNotFollow: { path: string };
		exclude: { path: string };
		preserveSymlinks: boolean;
		tsPreCompilationDeps: boolean;
	};
}

const ANY_TOOL = "[^/]+";

interface Scope {
	suffix: string;
	tools: string;
	packages: string[];
}

function toolsOf(project: Project): string[] {
	return project.paths.flatMap((path) => /^tools\/([^/*]+)\/\*\*$/.exec(path)?.[1] ?? []);
}

function scopes(entries: string[], projects: Project[]): Scope[] {
	if (!entries.includes(ALLOWED_PACKAGES_TOKEN)) {
		return [{ suffix: "", tools: `(${ANY_TOOL})`, packages: [] }];
	}
	return projects
		.filter((project) => toolsOf(project).length > 0)
		.map((project) => ({
			suffix: `-${project.id}`,
			tools: `(${toolsOf(project).map(escapeRegex).join("|")})`,
			packages: project.allowed_packages,
		}));
}

function packagePatterns(name: string): string[] {
	const escaped = escapeRegex(name);
	return [`(^|/)node_modules/${escaped}(/|$)`, `^${escaped}(/|$)`];
}

function allowedTargets(structure: Structure, entries: string[], scope: Scope): string[] {
	return entries.flatMap((entry) => {
		if (entry === ALLOWED_PACKAGES_TOKEN) return scope.packages.flatMap(packagePatterns);
		const role = roleById(structure, entry);
		if (role === undefined) return packagePatterns(entry);
		const own = roleRegex(role.path, "$1");
		return entry === "crate-api" ? [own, "^@crates/[^/]+$", "^tools/$1/crates/[^/]+/pkg/"] : [own];
	});
}

function earlierRoles(structure: Structure, role: Role): string[] {
	const index = structure.roles.indexOf(role);
	return structure.roles.slice(0, index).map((earlier) => roleRegex(earlier.path, ANY_TOOL));
}

function describe(role: string, entries: string[], scope: Scope): string {
	const list = entries.map((entry) =>
		entry === ALLOWED_PACKAGES_TOKEN
			? `allowed_packages (${scope.packages.join(", ") || "none"})`
			: entry,
	);
	return `${role} files may only import: ${list.join(", ")}. See structure.yaml and docs/structure.md.`;
}

function roleRules(structure: Structure, projects: Project[]): DepcruiseRule[] {
	return [...structure.imports].flatMap(([id, entries]) => {
		const role = roleById(structure, id);
		if (role === undefined) return [];
		return scopes(entries, projects).map((scope) => ({
			name: `${id}-imports${scope.suffix}`,
			comment: describe(id, entries, scope),
			severity: "error" as const,
			from: { path: roleRegex(role.path, scope.tools), pathNot: earlierRoles(structure, role) },
			to: { pathNot: allowedTargets(structure, entries, scope) },
		}));
	});
}

const CROSS_FEATURE: DepcruiseRule = {
	name: "cross-feature-imports",
	comment:
		"Features never import each other. Move code that two or more features need into the tool's src/shared/.",
	severity: "error",
	from: { path: "^tools/([^/]+)/src/features/([^/]+)/" },
	to: { path: "^tools/$1/src/features/", pathNot: ["^tools/$1/src/features/$2/"] },
};

const ESCAPE_TOOL: DepcruiseRule = {
	name: "import-escapes-tool",
	comment: "A tool may only import its own files and allowed packages.",
	severity: "error",
	from: { path: "^tools/([^/]+)/" },
	to: {
		pathNot: ["^tools/$1/", "(^|/)node_modules/"],
		couldNotResolve: false,
		dependencyTypesNot: ["core"],
	},
};

/** The dependency-cruiser rule set that structure.yaml and projects.yaml describe. */
export function buildDepcruiseConfig(structure: Structure, projects: Project[]): DepcruiseConfig {
	const forbidden = [...roleRules(structure, projects)];
	if (structure.crossFeatureImports === "deny") forbidden.push(CROSS_FEATURE);
	forbidden.push(ESCAPE_TOOL);
	return {
		forbidden,
		options: {
			doNotFollow: { path: "(^|/)node_modules/" },
			exclude: { path: "(^|/)(dist|target)/" },
			preserveSymlinks: true,
			tsPreCompilationDeps: false,
		},
	};
}

export function writeDepcruiseConfig(root: string, config: DepcruiseConfig): string {
	const path = join(root, GENERATED_CONFIG);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, `${JSON.stringify(config, null, "\t")}\n`);
	return path;
}
