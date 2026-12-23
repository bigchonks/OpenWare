import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import picomatch from "picomatch";
import { parse } from "yaml";

export type ExportsRule = "one" | "reexport-only";
/** A project's kind in product/projects.yaml: a browser tool, or a native desktop tool in Rust. */
export type ToolKind = "browser" | "native";
export type NameStyle = "camelCase" | "PascalCase";

export interface Role {
	id: string;
	path: string;
	exports: ExportsRule | undefined;
	naming: NameStyle | undefined;
	pure: boolean;
	requiresSibling: boolean;
	minImportingFeatures: number | undefined;
	/** The kind of tool the role belongs to; undefined for roles every tool may use. */
	kind: ToolKind | undefined;
	matches: (path: string) => boolean;
}

export interface Limits {
	complexity: number;
	params: number;
}

export interface StyleRules {
	roles: string[];
	colorKeywords: string[];
	fontFamilyTokens: string[];
	fontSizeTokens: string[];
	fontSizeUnits: string[];
	themeCapability: string;
}

export interface RustRules {
	forbidUnsafe: boolean;
	forbiddenAttributes: string[];
	/** Paths and type names no Rust file may use, such as `std::net` or `TcpStream`. */
	forbiddenPaths: string[];
	/** Macros no Rust file may call, named without the `!`. */
	forbiddenMacros: string[];
	/** Paths only the platform's crate uses, which a native tool's own code may not. */
	platformOnly: string[];
	/** Paths the Rust files of a role may not use, by role id: the layers of a native tool. */
	layers: Map<string, string[]>;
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
	rust: RustRules;
	dependencies: { toolDevPackages: string[]; platformCrates: string[] };
	/** Absent when structure.yaml has no style section, which switches the style rules off. */
	style: StyleRules | undefined;
}

export const ALLOWED_PACKAGES_TOKEN = "allowed_packages";

const STRING_LIST = { type: "array", items: { type: "string" } };
const RUST_NAME = "^[A-Za-z_][A-Za-z0-9_]*$";
const RUST_PATH = "^[A-Za-z_][A-Za-z0-9_]*(::[A-Za-z_][A-Za-z0-9_]*)*$";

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
					requires_sibling: { type: "boolean" },
					min_importing_features: { type: "integer", minimum: 1 },
					kind: { enum: ["browser", "native"] },
				},
			},
		},
		imports: { type: "object", additionalProperties: STRING_LIST },
		platform_packages: STRING_LIST,
		cross_feature_imports: { enum: ["deny", "allow"] },
		limits: {
			type: "object",
			additionalProperties: false,
			required: ["complexity", "params"],
			properties: {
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
			properties: {
				forbid_unsafe: { type: "boolean" },
				forbidden_attributes: STRING_LIST,
				forbidden_paths: { type: "array", items: { type: "string", pattern: RUST_PATH } },
				platform_only: { type: "array", items: { type: "string", pattern: RUST_PATH } },
				forbidden_macros: { type: "array", items: { type: "string", pattern: RUST_NAME } },
				layers: {
					type: "object",
					additionalProperties: { type: "array", items: { type: "string", pattern: RUST_PATH } },
				},
			},
		},
		dependencies: {
			type: "object",
			additionalProperties: false,
			properties: { tool_dev_packages: STRING_LIST, platform_crates: STRING_LIST },
		},
		style: {
			type: "object",
			additionalProperties: false,
			required: [
				"roles",
				"color_keywords",
				"font_family_tokens",
				"font_size_tokens",
				"font_size_units",
				"theme_capability",
			],
			properties: {
				roles: STRING_LIST,
				color_keywords: STRING_LIST,
				font_family_tokens: STRING_LIST,
				font_size_tokens: STRING_LIST,
				font_size_units: STRING_LIST,
				theme_capability: { type: "string" },
			},
		},
	},
} as const;

interface RawRole {
	path: string;
	exports?: ExportsRule;
	name?: NameStyle;
	pure?: boolean;
	requires_sibling?: boolean;
	min_importing_features?: number;
	kind?: ToolKind;
}

interface RawStructure {
	roles: Record<string, RawRole>;
	imports: Record<string, string[]>;
	platform_packages?: string[];
	cross_feature_imports: "deny" | "allow";
	limits: { complexity: number; params: number };
	impure_globals?: string[];
	impure_members?: string[];
	forbidden_comments?: string[];
	rust?: {
		forbid_unsafe?: boolean;
		forbidden_attributes?: string[];
		forbidden_paths?: string[];
		platform_only?: string[];
		forbidden_macros?: string[];
		layers?: Record<string, string[]>;
	};
	dependencies?: { tool_dev_packages?: string[]; platform_crates?: string[] };
	style?: RawStyle;
}

interface RawStyle {
	roles: string[];
	color_keywords: string[];
	font_family_tokens: string[];
	font_size_tokens: string[];
	font_size_units: string[];
	theme_capability: string;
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
		requiresSibling: raw.requires_sibling ?? false,
		minImportingFeatures: raw.min_importing_features,
		kind: raw.kind,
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
	const named = (key: string, roles: string[]) => roles.map((role) => ({ key, role }));
	const unknown = [
		...named("imports", Object.keys(raw.imports)),
		...named("style.roles", raw.style?.roles ?? []),
	].filter(({ role }) => !(role in raw.roles));
	if (unknown.length > 0) {
		throw new StructureConfigError(
			unknown.map(({ key, role }) => `${key}: unknown role "${role}"`),
		);
	}
	return raw;
}

function toStyle(raw: RawStyle): StyleRules {
	return {
		roles: raw.roles,
		colorKeywords: raw.color_keywords,
		fontFamilyTokens: raw.font_family_tokens,
		fontSizeTokens: raw.font_size_tokens,
		fontSizeUnits: raw.font_size_units,
		themeCapability: raw.theme_capability,
	};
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
			complexity: raw.limits.complexity,
			params: raw.limits.params,
		},
		impureGlobals: raw.impure_globals ?? [],
		impureMembers: raw.impure_members ?? [],
		forbiddenComments: raw.forbidden_comments ?? [],
		rust: {
			forbidUnsafe: raw.rust?.forbid_unsafe ?? false,
			forbiddenAttributes: raw.rust?.forbidden_attributes ?? [],
			forbiddenPaths: raw.rust?.forbidden_paths ?? [],
			platformOnly: raw.rust?.platform_only ?? [],
			forbiddenMacros: raw.rust?.forbidden_macros ?? [],
			layers: new Map(Object.entries(raw.rust?.layers ?? {})),
		},
		dependencies: {
			toolDevPackages: raw.dependencies?.tool_dev_packages ?? [],
			platformCrates: raw.dependencies?.platform_crates ?? [],
		},
		style: raw.style === undefined ? undefined : toStyle(raw.style),
	};
}

export function loadStructure(root: string): Structure {
	return parseStructure(readFileSync(join(root, "structure.yaml"), "utf8"));
}

/** The first role whose glob matches the repository-relative path. */
export function matchRole(
	structure: Structure,
	path: string,
	kind: ToolKind = "browser",
): Role | undefined {
	return structure.roles.find(
		(role) => (role.kind === undefined || role.kind === kind) && role.matches(path),
	);
}

export function roleById(structure: Structure, id: string): Role | undefined {
	return structure.roles.find((role) => role.id === id);
}
