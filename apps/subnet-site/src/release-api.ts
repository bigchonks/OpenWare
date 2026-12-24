import type { ModelApi } from "./api.ts";
import { type Connection, request } from "./errors.ts";

export type Environment = "staging" | "production";

export interface ToolRelease {
	id: string;
	name: string;
	build: string;
	commit: string;
}

export interface Release {
	id: string;
	created_at: string;
	commit: string;
	origin: "build" | "promotion";
	from: string | null;
	tools: ToolRelease[];
}

export interface Schedule {
	enabled: boolean;
	hours_utc: number[];
}

export type Severity = "none" | "low" | "medium" | "high" | "critical";

export interface ReviewFinding {
	severity: Exclude<Severity, "none">;
	file: string;
	summary: string;
}

/** The security review of a tool's staging build, which a scheduled promotion waits for. */
export interface Review {
	tool: string;
	build: string;
	verdict: "passed" | "held";
	severity: Severity;
	findings: ReviewFinding[];
	commit: string;
	from_commit: string | null;
	model: string;
	note: string;
	reviewed_at: string;
}

export interface ReleaseState {
	environments: Record<Environment, { current: Release | null; history: string[] }>;
	schedule: Schedule;
	last_promoted: string | null;
	disabled_tools: string[];
	/** By tool id, each staging build production does not serve: its review, or null until there is one. */
	reviews: Record<string, Review | null>;
	/** The tools whose new build the last scheduled promotion did not take. */
	held: string[];
}

export const getReleaseState = (connection: Connection) =>
	request<ReleaseState>(connection, "/admin/state", { admin: true });

/** What a promotion did; the owner's promotion holds nothing back, so `held` is empty. */
export interface Promotion {
	promoted: boolean;
	release: Release | null;
	held: string[];
}

export const promoteStaging = (connection: Connection) =>
	request<Promotion>(connection, "/admin/promote", { admin: true, method: "POST" });

export const rollBack = (connection: Connection, environment: Environment, release: string) =>
	request<{ release: Release }>(connection, `/admin/environments/${environment}/rollback`, {
		admin: true,
		body: { release },
	});

export const setSchedule = (connection: Connection, schedule: Schedule) =>
	request<{ schedule: Schedule }>(connection, "/admin/schedule", {
		admin: true,
		method: "PUT",
		body: schedule,
	});

export interface AssistantChange {
	api: ModelApi;
	url: string;
	model: string;
	/** Empty keeps the saved key. */
	api_key: string;
	settings: Record<string, unknown>;
	/** US dollars for a million tokens. */
	prices: { input: number; cached: number; output: number };
}

/** The assistant's settings as the release service shows them: never the key. */
export interface Assistant extends Omit<AssistantChange, "api_key"> {
	configured: boolean;
	key_ending: string;
}

export const getAssistant = (connection: Connection) =>
	request<{ assistant: Assistant }>(connection, "/admin/assistant", { admin: true });

/** Saves the settings once the model has answered. */
export const saveAssistant = (connection: Connection, change: AssistantChange) =>
	request<{ assistant: Assistant }>(connection, "/admin/assistant", {
		admin: true,
		method: "PUT",
		body: change,
	});

export const removeAssistant = (connection: Connection) =>
	request<{ assistant: Assistant }>(connection, "/admin/assistant", {
		admin: true,
		method: "DELETE",
	});

/** The credits an account of each plan gets a month. */
export interface CreditsPerMonth {
	free: number;
	openware: number;
}

export const getCredits = (connection: Connection) =>
	request<{ credits: CreditsPerMonth }>(connection, "/admin/credits", { admin: true });

export const saveCredits = (connection: Connection, credits: CreditsPerMonth) =>
	request<{ credits: CreditsPerMonth }>(connection, "/admin/credits", {
		admin: true,
		method: "PUT",
		body: credits,
	});

export const setDisabledTools = (connection: Connection, tools: string[]) =>
	request<{ disabled_tools: string[] }>(connection, "/admin/disabled", {
		admin: true,
		method: "PUT",
		body: { tools },
	});
