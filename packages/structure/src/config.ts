import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import picomatch from "picomatch";
import { parse } from "yaml";

export type ExportsRule = "one" | "reexport-only";
export type NameStyle = "camelCase" | "PascalCase";

export interface Role {
	id: string;
	path: string;
	exports: ExportsRule | undefined;
	naming: NameStyle | undefined;
	pure: boolean;
	maxLines: number | undefined;
	requiresSibling: boolean;
	minImportingFeatures: number | undefined;
	matches: (path: string) => boolean;
}

export interface Limits {
	functionLines: number;
	complexity: number;
	params: number;
}

export interface Structure {
	roles: Role[];
	imports: Map<string, string[]>;
	platformPackages: string[];
	crossFeatureImports: "deny" | "allow";
	limits: Limits;
	impureGlobals: string[];
	impureMembers: string[];
	forbiddenComments: string[];
	rust: { forbidUnsafe: boolean; forbiddenAttributes: string[] };
	dependencies: { toolDevPackages: string[]; platformCrates: string[] };
}

export const ALLOWED_PACKAGES_TOKEN = "allowed_packages";

const STRING_LIST = { type: "array", items: { type: "string" } };

const SCHEMA = {
	type: "object",
	additionalProperties: false,
	required: ["version", "roles", "imports", "cross_feature_imports", "limits"],
	properties: {
		version: { const: 1 },
		roles: {
			type: "object",
			additionalProperties: {
				type: "object",
				additionalProperties: false,
				required: ["path"],
				properties: {
					path: { type: "string" },
					exports: { enum: ["one", "reexport-only"] },
					name: { enum: ["camelCase", "PascalCase"] },
					pure: { type: "boolean" },
					max_lines: { type: "integer", minimum: 1 },
					requires_sibling: { type: "boolean" },
					min_importing_features: { type: "integer", minimum: 1 },
				},
			},
		},
		imports: { type: "object", additionalProperties: STRING_LIST },
		platform_packages: STRING_LIST,
		cross_feature_imports: { enum: ["deny", "allow"] },
		limits: {
			type: "object",
			additionalProperties: false,
			required: ["function_lines", "complexity", "params"],
			properties: {
				function_lines: { type: "integer", minimum: 1 },
				complexity: { type: "integer", minimum: 1 },
				params: { type: "integer", minimum: 0 },
			},
		},
		impure_globals: STRING_LIST,
		impure_members: STRING_LIST,
		forbidden_comments: STRING_LIST,
		rust: {
			type: "object",
			additionalProperties: false,
			properties: { forbid_unsafe: { type: "boolean" }, forbidden_attributes: STRING_LIST },
		},
		dependencies: {
			type: "object",
			additionalProperties: false,
			properties: { tool_dev_packages: STRING_LIST, platform_crates: STRING_LIST },
		},
	},
} as const;

interface RawRole {
	path: string;
	exports?: ExportsRule;
	name?: NameStyle;
	pure?: boolean;
	max_lines?: number;
	requires_sibling?: boolean;
	min_importing_features?: number;
}

interface RawStructure {
	roles: Record<string, RawRole>;
	imports: Record<string, string[]>;
	platform_packages?: string[];
	cross_feature_imports: "deny" | "allow";
	limits: { function_lines: number; complexity: number; params: number };
	impure_globals?: string[];
	impure_members?: string[];
	forbidden_comments?: string[];
	rust?: { forbid_unsafe?: boolean; forbidden_attributes?: string[] };
	dependencies?: { tool_dev_packages?: string[]; platform_crates?: string[] };
}

export class StructureConfigError extends Error {
	constructor(problems: string[]) {
		super(`Invalid structure.yaml:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
		this.name = "StructureConfigError";
	}
}

function toRole(id: string, raw: RawRole): Role {
	const isMatch = picomatch(raw.path, { dot: true });
	return {
		id,
		path: raw.path,
		exports: raw.exports,
		naming: raw.name,
		pure: raw.pure ?? false,
		maxLines: raw.max_lines,
		requiresSibling: raw.requires_sibling ?? false,
		minImportingFeatures: raw.min_importing_features,
		matches: (path) => isMatch(path),
	};
}

function validate(data: unknown): RawStructure {
	const ajv = new Ajv2020({ allErrors: true, strict: true });
	const check = ajv.compile(SCHEMA);
	if (!check(data)) {
		const errors = check.errors ?? [];
		throw new StructureConfigError(errors.map((e) => `${e.instancePath || "/"}: ${e.message}`));
	}
	const raw = data as RawStructure;
	const unknown = Object.keys(raw.imports).filter((role) => !(role in raw.roles));
	if (unknown.length > 0) {
		throw new StructureConfigError(unknown.map((role) => `imports: unknown role "${role}"`));
	}
	return raw;
}

/** Parses structure.yaml. Roles keep their declared order, because the first matching role wins. */
export function parseStructure(text: string): Structure {
	const raw = validate(parse(text));
	return {
		roles: Object.entries(raw.roles).map(([id, role]) => toRole(id, role)),
		imports: new Map(Object.entries(raw.imports)),
		platformPackages: raw.platform_packages ?? [],
		crossFeatureImports: raw.cross_feature_imports,
		limits: {
			functionLines: raw.limits.function_lines,
			complexity: raw.limits.complexity,
			params: raw.limits.params,
		},
		impureGlobals: raw.impure_globals ?? [],
		impureMembers: raw.impure_members ?? [],
		forbiddenComments: raw.forbidden_comments ?? [],
		rust: {
			forbidUnsafe: raw.rust?.forbid_unsafe ?? false,
			forbiddenAttributes: raw.rust?.forbidden_attributes ?? [],
		},
		dependencies: {
			toolDevPackages: raw.dependencies?.tool_dev_packages ?? [],
			platformCrates: raw.dependencies?.platform_crates ?? [],
		},
	};
}

export function loadStructure(root: string): Structure {
	return parseStructure(readFileSync(join(root, "structure.yaml"), "utf8"));
}

/** The first role whose glob matches the repository-relative path. */
export function matchRole(structure: Structure, path: string): Role | undefined {
	return structure.roles.find((role) => role.matches(path));
}

export function roleById(structure: Structure, id: string): Role | undefined {
	return structure.roles.find((role) => role.id === id);
}
