import { CAPABILITIES, type Capability } from "@openware/tool-sdk/protocol";

export const ENVIRONMENTS = ["staging", "production"] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

export const DOWNLOAD_SYSTEMS = ["windows", "linux"] as const;
export type DownloadSystem = (typeof DOWNLOAD_SYSTEMS)[number];

/** One file of a desktop tool's build that people download and run: the app for one system. */
export interface ToolDownload {
	os: DownloadSystem;
	arch: "x86_64";
	/** The file's path in the tool's build. */
	file: string;
	size: number;
	sha256: string;
	/** Ed25519 signature of the download, in hex, which the app checks before it installs an update. */
	signature?: string;
}

/** What one version of a tool changed, in the spec's words. */
export interface VersionChanges {
	version: string;
	date: string;
	added: string[];
	fixed: string[];
}

export interface ToolRelease {
	id: string;
	name: string;
	description: string;
	project: string;
	capabilities: Capability[];
	telemetry_events: string[];
	/**
	 * The file name extensions the tool opens when another app hands it a file, such as `.wav`,
	 * from its manifest. Left out when it names none.
	 */
	opens?: string[];
	build: string;
	commit: string;
	/**
	 * The downloads people install, one per system: a desktop tool's program, or a browser tool's
	 * desktop version. A tool that runs only in the browser leaves this out.
	 */
	downloads?: ToolDownload[];
	/**
	 * Says that a tool with downloads also runs in the browser: its build holds the browser app,
	 * and each download is that app in a desktop window, for use without a connection. Left out
	 * by a desktop tool, which has no browser app, and by a tool without downloads.
	 */
	browser?: true;
	version?: string;
	/** The latest versions with listed changes, newest first. */
	changes?: VersionChanges[];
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

/**
 * The id of the Openware app's entry in a release: the desktop program that installs every other
 * app. It is released as a desktop tool is, and no tool may take this id.
 */
export const OPENWARE_APP_ID = "openware";

/** Whether the tool's build holds an app the shell can show in a frame. */
export const runsInBrowser = (tool: Pick<ToolRelease, "downloads" | "browser">): boolean =>
	(tool.downloads ?? []).length === 0 || tool.browser === true;

export const TOOL_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
export const BUILD_ID = /^[0-9a-f]{32}$/;
export const COMMIT = /^[0-9a-f]{40}$/;
export const RELEASE_ID = /^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{8}$/;
const VERSION = /^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$/;
const MAX_CHANGES = 20;
const MAX_CHANGE_ITEMS = 50;
const MAX_CHANGE_TEXT = 300;
const EVENT = /^[a-z][a-z0-9_]*$/;
const EXTENSION = /^\.[a-z0-9]{1,10}$/;
const MAX_OPENS = 100;
const KNOWN_CAPABILITIES: ReadonlySet<string> = new Set(CAPABILITIES);

export function isEnvironment(value: string): value is Environment {
	return (ENVIRONMENTS as readonly string[]).includes(value);
}

/** Text of at most `max` characters, counted as code points, as the schemas' maxLength counts them. */
const isText = (value: unknown, max: number): value is string =>
	typeof value === "string" &&
	(value.length <= max || (value.length <= max * 2 && [...value].length <= max));

const isUniqueList = (value: unknown, valid: (item: string) => boolean): value is string[] =>
	Array.isArray(value) &&
	new Set(value).size === value.length &&
	value.every((item) => typeof item === "string" && valid(item));

const matches = (pattern: RegExp, max: number) => (value: unknown) =>
	isText(value, max) && pattern.test(value);

const SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
export const MAX_PATH_LENGTH = 200;

/** Build file paths are relative, ASCII, and never start a segment with a dot. */
export function isBuildPath(path: string): boolean {
	return path.length <= MAX_PATH_LENGTH && path.split("/").every((part) => SEGMENT.test(part));
}

const SHA256 = /^[0-9a-f]{64}$/;
const SIGNATURE = /^[0-9a-f]{128}$/;
const DOWNLOAD_FIELDS = "arch,file,os,sha256,size";

const fieldsOf = (value: Record<string, unknown>, optional: string[]): string =>
	Object.keys(value)
		.filter((field) => !optional.includes(field))
		.sort()
		.join(",");

function isDownload(value: unknown): boolean {
	if (typeof value !== "object" || value === null) return false;
	const download = value as Record<string, unknown>;
	return (
		fieldsOf(download, ["signature"]) === DOWNLOAD_FIELDS &&
		(DOWNLOAD_SYSTEMS as readonly unknown[]).includes(download.os) &&
		download.arch === "x86_64" &&
		typeof download.file === "string" &&
		isBuildPath(download.file) &&
		Number.isSafeInteger(download.size) &&
		(download.size as number) > 0 &&
		matches(SHA256, 64)(download.sha256) &&
		(download.signature === undefined || matches(SIGNATURE, 128)(download.signature))
	);
}

/** One download per system, each a different file. */
function isDownloadList(value: unknown): boolean {
	if (!Array.isArray(value) || value.length === 0 || !value.every(isDownload)) return false;
	const downloads = value as ToolDownload[];
	const distinct = (key: (download: ToolDownload) => string) =>
		new Set(downloads.map(key)).size === downloads.length;
	return distinct((download) => `${download.os}/${download.arch}`) && distinct((d) => d.file);
}

export const isVersion = (value: unknown): value is string => matches(VERSION, 20)(value);

const DATE_TIME =
	/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$/;

const isChangeItems = (value: unknown): boolean =>
	Array.isArray(value) &&
	value.length <= MAX_CHANGE_ITEMS &&
	value.every((item) => isText(item, MAX_CHANGE_TEXT) && item !== "");

function isVersionChanges(value: unknown): boolean {
	if (typeof value !== "object" || value === null) return false;
	const changes = value as Record<string, unknown>;
	return (
		fieldsOf(changes, []) === "added,date,fixed,version" &&
		isVersion(changes.version) &&
		isText(changes.date, 40) &&
		DATE_TIME.test(changes.date) &&
		!Number.isNaN(Date.parse(changes.date)) &&
		isChangeItems(changes.added) &&
		isChangeItems(changes.fixed)
	);
}

/** At most MAX_CHANGES versions, each listed once. */
function isChangeList(value: unknown): boolean {
	if (!Array.isArray(value) || value.length > MAX_CHANGES || !value.every(isVersionChanges))
		return false;
	return new Set((value as VersionChanges[]).map((entry) => entry.version)).size === value.length;
}

/** One to MAX_OPENS file name extensions, each listed once. */
const isOpensList = (value: unknown): boolean =>
	isUniqueList(value, matches(EXTENSION, 11)) && value.length > 0 && value.length <= MAX_OPENS;

const OPTIONAL_CHECKS = {
	opens: [isOpensList, "opens is invalid"],
	downloads: [isDownloadList, "downloads are invalid"],
	browser: [(value: unknown) => value === true, "browser is invalid"],
	version: [isVersion, "version is invalid"],
	changes: [isChangeList, "changes are invalid"],
} as const satisfies Partial<Record<keyof ToolRelease, [(value: unknown) => boolean, string]>>;
const OPTIONAL_FIELDS = Object.keys(OPTIONAL_CHECKS);

type RequiredField = Exclude<keyof ToolRelease, "id" | keyof typeof OPTIONAL_CHECKS>;

const FIELD_CHECKS: Record<RequiredField, (value: unknown) => boolean> = {
	name: (value) => isText(value, 60) && value !== "",
	description: (value) => isText(value, 300),
	project: (value) => isText(value, 100) && value !== "",
	capabilities: (value) => isUniqueList(value, (item) => KNOWN_CAPABILITIES.has(item)),
	telemetry_events: (value) => isUniqueList(value, matches(EVENT, 60)),
	build: matches(BUILD_ID, 32),
	commit: matches(COMMIT, 40),
};
const FIELDS = ["id", ...Object.keys(FIELD_CHECKS)].sort().join(",");

function optionalProblem(tool: Record<string, unknown>): string | null {
	for (const [field, [check, problem]] of Object.entries(OPTIONAL_CHECKS)) {
		if (tool[field] !== undefined && !check(tool[field])) return problem;
	}
	const downloads = (tool.downloads ?? []) as ToolDownload[];
	if (tool.browser !== undefined && downloads.length === 0) return "browser needs downloads";
	const signed = downloads.some((download) => download.signature !== undefined);
	return signed && tool.version === undefined ? "a signed download needs a version" : null;
}

/** Returns a problem with one tool entry, or null when it matches the release schema. */
function toolProblem(value: unknown): string | null {
	if (typeof value !== "object" || value === null) return "a tool entry is not an object";
	const tool = value as Record<string, unknown>;
	if (!matches(TOOL_ID, 40)(tool.id)) return "a tool id is invalid";
	if (fieldsOf(tool, OPTIONAL_FIELDS) !== FIELDS) return `${tool.id}: unexpected or missing fields`;
	const optional = optionalProblem(tool);
	if (optional !== null) return `${tool.id}: ${optional}`;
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

/** The time a release id starts with, to the second in UTC. Ids sort by it. */
export function releaseStamp(time: Date): string {
	return time
		.toISOString()
		.replace(/[-:]/g, "")
		.replace(/\.\d+Z$/, "Z");
}

const STAMP = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z.*$/;

/** When the release with this id was made, or null when it is not a release id. */
export function releaseTime(id: string): Date | null {
	if (!RELEASE_ID.test(id)) return null;
	const time = new Date(id.replace(STAMP, "$1-$2-$3T$4:$5:$6Z"));
	return Number.isNaN(time.getTime()) ? null : time;
}

/** A release id: the creation time in UTC, then a hash of the tool list. */
export async function releaseId(createdAt: Date, tools: ToolRelease[]): Promise<string> {
	return `${releaseStamp(createdAt)}-${(await sha256Hex(JSON.stringify(tools))).slice(0, 8)}`;
}

export function sortTools(tools: ToolRelease[]): ToolRelease[] {
	return [...tools].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
