import { CAPABILITIES, type Capability } from "@suite/tool-sdk/protocol";

export const ENVIRONMENTS = ["staging", "production"] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

export interface ToolRelease {
	id: string;
	name: string;
	description: string;
	project: string;
	capabilities: Capability[];
	telemetry_events: string[];
	build: string;
	commit: string;
}

/** Shape fixed by schemas/release.schema.json. */
export interface Release {
	id: string;
	environment: Environment;
	created_at: string;
	commit: string;
	origin: "build" | "promotion";
	from: string | null;
	tools: ToolRelease[];
}

export const TOOL_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
export const BUILD_ID = /^[0-9a-f]{32}$/;
export const COMMIT = /^[0-9a-f]{40}$/;
export const RELEASE_ID = /^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{8}$/;
const EVENT = /^[a-z][a-z0-9_]*$/;
const KNOWN_CAPABILITIES: ReadonlySet<string> = new Set(CAPABILITIES);

export function isEnvironment(value: string): value is Environment {
	return (ENVIRONMENTS as readonly string[]).includes(value);
}

const isText = (value: unknown, max: number): value is string =>
	typeof value === "string" && value.length <= max;

const isUniqueList = (value: unknown, valid: (item: string) => boolean): value is string[] =>
	Array.isArray(value) &&
	new Set(value).size === value.length &&
	value.every((item) => typeof item === "string" && valid(item));

const matches = (pattern: RegExp, max: number) => (value: unknown) =>
	isText(value, max) && pattern.test(value);

const FIELD_CHECKS: Record<Exclude<keyof ToolRelease, "id">, (value: unknown) => boolean> = {
	name: (value) => isText(value, 60) && value !== "",
	description: (value) => isText(value, 300),
	project: (value) => isText(value, 100) && value !== "",
	capabilities: (value) => isUniqueList(value, (item) => KNOWN_CAPABILITIES.has(item)),
	telemetry_events: (value) => isUniqueList(value, matches(EVENT, 60)),
	build: matches(BUILD_ID, 32),
	commit: matches(COMMIT, 40),
};
const FIELDS = ["id", ...Object.keys(FIELD_CHECKS)].sort().join(",");

/** Returns a problem with one tool entry, or null when it matches the release schema. */
function toolProblem(value: unknown): string | null {
	if (typeof value !== "object" || value === null) return "a tool entry is not an object";
	const tool = value as Record<string, unknown>;
	if (!matches(TOOL_ID, 40)(tool.id)) return "a tool id is invalid";
	if (Object.keys(tool).sort().join(",") !== FIELDS)
		return `${tool.id}: unexpected or missing fields`;
	for (const [field, check] of Object.entries(FIELD_CHECKS)) {
		if (!check(tool[field]))
			return `${tool.id}: ${field} ${field.endsWith("s") ? "are" : "is"} invalid`;
	}
	return null;
}

/** Checks a posted tool list. Returns the problems found; an empty list means it is valid. */
export function toolListProblems(value: unknown): string[] {
	if (!Array.isArray(value)) return ["tools must be a list"];
	const problems = value.map(toolProblem).filter((problem) => problem !== null);
	const ids = value.map((tool: { id?: unknown }) => tool?.id);
	if (new Set(ids).size !== ids.length) problems.push("tool ids repeat");
	return problems;
}

export async function sha256Hex(
	data: ArrayBuffer | Uint8Array<ArrayBuffer> | string,
): Promise<string> {
	const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A release id: the creation time in UTC, then a hash of the tool list. */
export async function releaseId(createdAt: Date, tools: ToolRelease[]): Promise<string> {
	const stamp = createdAt
		.toISOString()
		.replace(/[-:]/g, "")
		.replace(/\.\d+Z$/, "Z");
	return `${stamp}-${(await sha256Hex(JSON.stringify(tools))).slice(0, 8)}`;
}

export function sortTools(tools: ToolRelease[]): ToolRelease[] {
	return [...tools].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
