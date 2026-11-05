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

export interface ReleaseState {
	environments: Record<Environment, { current: Release | null; history: string[] }>;
	schedule: Schedule;
	last_promoted: string | null;
	disabled_tools: string[];
}

export const getReleaseState = (connection: Connection) =>
	request<ReleaseState>(connection, "/admin/state", { admin: true });

export const promoteStaging = (connection: Connection) =>
	request<{ promoted: boolean; release: Release | null }>(connection, "/admin/promote", {
		admin: true,
		method: "POST",
	});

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

export const setDisabledTools = (connection: Connection, tools: string[]) =>
	request<{ disabled_tools: string[] }>(connection, "/admin/disabled", {
		admin: true,
		method: "PUT",
		body: { tools },
	});
