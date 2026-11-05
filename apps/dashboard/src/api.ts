import { ApiError, errorDetail, UNREACHABLE } from "./errors.ts";

export interface Connection {
	baseUrl: string;
	token: string;
}

export interface Signals {
	size: number;
	manifest: number;
	hot_files: number;
	agent_split: number;
	disagreement: number;
}

export interface Merge {
	submission_id: string;
	round: number;
	project: string;
	hotkey: string;
	commit: string | null;
	status: "merged" | "reverted";
	score: number;
	risk: number;
	impact: number;
	signals: Signals;
	files: string[];
}

export type RoundStatus = "open" | "closed" | "evaluating" | "finalized";

export interface RoundSummary {
	number: number;
	status: RoundStatus;
	opens_at: string;
	closes_at: string;
	length_seconds: number;
	late: boolean;
	main_commit: string | null;
	main_commit_after: string | null;
	validators: number;
	submissions: Record<string, number>;
}

export type Environment = "staging" | "production";

export interface ReleaseSummary {
	id: string;
	created_at: string;
	commit: string;
	origin: "build" | "promotion";
	from: string | null;
	tools: { id: string; name: string; build: string; commit: string }[];
}

export interface Schedule {
	enabled: boolean;
	hours_utc: number[];
}

export interface Releases {
	status: "connected" | "not_connected" | "unreachable";
	message: string;
	environments?: Record<Environment, { current: ReleaseSummary | null; history: string[] }>;
	schedule?: Schedule;
	last_promoted?: string | null;
	disabled_tools?: string[];
}

export interface Dashboard {
	merges: Merge[];
	rounds: RoundSummary[];
	releases: Releases;
}

export interface MinerScore {
	hotkey: string;
	project: string;
	score: number;
}

export interface Scores {
	scores: MinerScore[];
	weights: Record<string, number>;
}

export interface Controls {
	paused_projects: string[];
	disabled_tools: string[];
	banned_coldkeys: string[];
}

export type ControlAction = "pause" | "disable_tool" | "ban";

export interface ControlChange {
	target: string;
	on: boolean;
	reason: string;
}

interface RequestOptions {
	admin?: boolean;
	body?: unknown;
}

async function readJson(response: Response): Promise<unknown> {
	try {
		return await response.json();
	} catch {
		return null;
	}
}

async function request<T>(connection: Connection, path: string, options: RequestOptions = {}) {
	const headers: Record<string, string> = {};
	if (options.admin === true) headers.Authorization = `Bearer ${connection.token}`;
	if (options.body !== undefined) headers["Content-Type"] = "application/json";
	const init: RequestInit = { headers };
	if (options.body !== undefined) {
		init.method = "POST";
		init.body = JSON.stringify(options.body);
	}
	let response: Response;
	try {
		response = await fetch(`${connection.baseUrl.replace(/\/+$/, "")}${path}`, init);
	} catch (error) {
		throw new ApiError(UNREACHABLE, String(error));
	}
	const body = await readJson(response);
	if (!response.ok) throw new ApiError(response.status, errorDetail(response.status, body));
	return body as T;
}

export function getDashboard(connection: Connection): Promise<Dashboard> {
	return request<Dashboard>(connection, "/v1/dashboard", { admin: true });
}

export function getScores(connection: Connection): Promise<Scores> {
	return request<Scores>(connection, "/v1/scores");
}

export function getControls(connection: Connection): Promise<Controls> {
	return request<Controls>(connection, "/v1/controls");
}

export function revertMerge(
	connection: Connection,
	submissionId: string,
	reason: string,
): Promise<{ commit: string }> {
	return request(connection, "/v1/admin/revert", {
		admin: true,
		body: { submission_id: submissionId, reason },
	});
}

export function setControl(
	connection: Connection,
	action: ControlAction,
	change: ControlChange,
): Promise<{ status: string }> {
	return request(connection, `/v1/admin/controls/${action}`, { admin: true, body: change });
}

export function promoteStaging(
	connection: Connection,
	reason: string,
): Promise<{ promoted: boolean; release: ReleaseSummary | null }> {
	return request(connection, "/v1/admin/releases/promote", { admin: true, body: { reason } });
}

export function rollBack(
	connection: Connection,
	environment: Environment,
	release: string | null,
	reason: string,
): Promise<{ release: ReleaseSummary }> {
	return request(connection, "/v1/admin/releases/rollback", {
		admin: true,
		body: { environment, release, reason },
	});
}

export function setSchedule(
	connection: Connection,
	schedule: Schedule,
	reason: string,
): Promise<{ schedule: Schedule }> {
	return request(connection, "/v1/admin/releases/schedule", {
		admin: true,
		body: { ...schedule, reason },
	});
}
