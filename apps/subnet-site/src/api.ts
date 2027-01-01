import { type Connection, request } from "./errors.ts";

export interface Info {
	version: string;
	netuid: number;
	coordinator_hotkey: string;
	main_commit: string;
}

export type RoundStatus = "open" | "closed" | "evaluating" | "finalized";

export interface RoundSummary {
	number: number;
	status: RoundStatus;
	opens_at: string;
	closes_at: string;
	length_seconds: number;
	main_commit: string | null;
	main_commit_after: string | null;
	validators: number;
	submissions: Record<string, number>;
}

export interface CurrentRound {
	number: number;
	status: RoundStatus;
	opens_at: string;
	closes_at: string;
	length_seconds: number;
	/** About when the next round opens, once this one has closed; null when nothing says yet. */
	next_opens_at?: string | null;
	projects_per_miner: number;
	miners_per_project: number;
	/** How many miners have uploaded for each app so far. */
	miners: Record<string, number>;
}

export interface LedgerRecord {
	seq: number;
	kind: "submission" | "merge" | "round" | "control";
	round: number;
	body: Record<string, unknown>;
	prev_hash: string;
	hash: string;
	signature: string;
	signer: string;
}

export interface RoundDetail {
	number: number;
	status: RoundStatus;
	opens_at: string;
	closes_at: string;
	length_seconds: number;
	main_commit: string | null;
	main_commit_after: string | null;
	validators: { hotkey: string; stake: number }[];
	finalized_at: string | null;
	ledger: LedgerRecord[];
}

export interface SpecCriterion {
	id: string;
	met: boolean;
}

export interface SpecFeature {
	id: string;
	priority: number;
	/** What completing it is worth; missing from a coordinator older than this site. */
	value?: number;
	depends_on: string[];
	summary: string;
	criteria: SpecCriterion[];
}

export interface SpecBug {
	id: string;
	feature: string;
	severity: "critical" | "high" | "medium" | "low";
	summary: string;
	given: string;
	when: string;
	then: string;
	fixed: boolean;
}

export interface SpecProject {
	/** The app's name and description; missing from a coordinator older than this site. */
	name?: string;
	description?: string;
	emission_share: number;
	paused: boolean;
	features: SpecFeature[];
	bugs: SpecBug[];
}

export interface Spec {
	main_commit: string;
	projects: Record<string, SpecProject>;
}

export interface CriterionText {
	id: string;
	given: string;
	when: string;
	then: string;
}

export interface ControlText {
	role: string;
	name: string;
	note?: string;
	command?: string;
	menu?: string[];
	dialog?: string;
	opens?: string;
}

export interface ArgText {
	name: string;
	about: string;
	default?: string | number | boolean;
	min?: number;
	max?: number;
	options?: string[];
}

export interface CommandText {
	id: string;
	summary: string;
	args?: ArgText[];
	presets?: string[];
	result?: string;
	shortcut?: string[];
}

export interface FeatureText {
	criteria: CriterionText[];
	controls: ControlText[];
	commands: CommandText[];
}

/** The words of one project's spec, which change only when main does. */
export interface SpecText {
	main_commit: string;
	project: string;
	interface: string[];
	features: Record<string, FeatureText>;
}

export interface MinerScore {
	hotkey: string;
	project: string;
	score: number;
}

/** A tested submission that scored less than it claimed. */
export interface FalseClaim {
	round: number;
	submission_id: string;
	project: string;
	hotkey: string;
	claim: number;
	measured: number;
}

/** A miner whose claims keep being too high. At a share of 1 the anti-cheat blacklists it. */
export interface Flag {
	coldkey: string;
	blacklisted: boolean;
	share: number;
	claims: FalseClaim[];
}

export interface Scores {
	scores: MinerScore[];
	weights: Record<string, number>;
	/** Missing from a coordinator older than this site. */
	flags?: Flag[];
}

export interface Controls {
	paused_projects: string[];
	banned_coldkeys: string[];
}

export interface Signals {
	size: number;
	manifest: number;
	hot_files: number;
	flaky: number;
	disagreement: number;
	security: number;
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

export type AuditSeverity = "none" | "low" | "medium" | "high" | "critical";

export interface Audit {
	submission_id: string;
	project: string;
	commit: string;
	round: number;
	status: "done" | "error";
	severity: AuditSeverity;
	findings: { severity: AuditSeverity; file: string; summary: string }[];
	message: string;
	/** Whether the winner merged: one with a high or critical finding did not. */
	merged: boolean;
	created_at: string;
}

/** A change the owner sent straight to main, without a round. */
export interface OwnerMerge {
	id: number;
	project: string;
	status: "queued" | "running" | "merged" | "refused";
	reason: string;
	/** Why it was refused, or why its record is still to come. */
	message: string;
	commit: string | null;
	/** Whether the ledger and the spec state hold it yet. */
	recorded: boolean;
	criteria: string[];
	bugs: string[];
	reopened_criteria: string[];
	reopened_bugs: string[];
	created_at: string;
}

export type ModelApi = "openai" | "anthropic";

/** The AI model of the security reviews, as the coordinator shows it: never the key itself. */
export interface AuditModel {
	configured: boolean;
	api: ModelApi;
	url: string;
	model: string;
	settings: Record<string, unknown>;
	key_set: boolean;
	/** The key's last characters, or empty for a key too short to show any of. */
	key_ending: string;
}

export interface AuditModelChange {
	api: ModelApi;
	url: string;
	model: string;
	/** Empty keeps the saved key, for the same endpoint. */
	api_key: string;
	settings: Record<string, unknown>;
}

export interface Dashboard {
	merges: Merge[];
	rounds: RoundSummary[];
	audits: Audit[];
	owner_merges: OwnerMerge[];
	audit_model: AuditModel;
}

export type ControlAction = "pause" | "ban";

export interface ControlChange {
	target: string;
	on: boolean;
	reason: string;
}

export const getInfo = (connection: Connection) => request<Info>(connection, "/v1/info");

export const getCurrentRound = (connection: Connection) =>
	request<CurrentRound>(connection, "/v1/rounds/current");

export const getRounds = (connection: Connection, limit = 50) =>
	request<RoundSummary[]>(connection, `/v1/rounds?limit=${limit}`);

export const getRound = (connection: Connection, number: number) =>
	request<RoundDetail>(connection, `/v1/rounds/${number}`);

/** The newest record's sequence number; -1 while the ledger is empty. */
export const getLedgerHead = (connection: Connection) =>
	request<{ seq: number }>(connection, "/v1/ledger/head");

/** Ledger records after `after` (exclusive), oldest first. */
export const getLedger = (connection: Connection, after: number, limit: number) =>
	request<LedgerRecord[]>(connection, `/v1/ledger?after=${after}&limit=${limit}`);

export const getSpec = (connection: Connection) => request<Spec>(connection, "/v1/spec");

export const getSpecText = (connection: Connection, project: string) =>
	request<SpecText>(connection, `/v1/spec/${encodeURIComponent(project)}`);

export const getScores = (connection: Connection) => request<Scores>(connection, "/v1/scores");

export const getControls = (connection: Connection) =>
	request<Controls>(connection, "/v1/controls");

/** What signing in with the owner key gives; refused with 401 when the key is wrong. */
export const getOwnerSession = (connection: Connection) =>
	request<{ release_token: string | null }>(connection, "/v1/admin/session", { admin: true });

export const getDashboard = (connection: Connection) =>
	request<Dashboard>(connection, "/v1/dashboard", { admin: true });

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

/** Saved only once the model answers one short request; refused with 409 otherwise. */
export const saveAuditModel = (connection: Connection, change: AuditModelChange) =>
	request<AuditModel>(connection, "/v1/admin/audit-model", { admin: true, body: change });

export const removeAuditModel = (connection: Connection) =>
	request<{ status: string }>(connection, "/v1/admin/audit-model/remove", {
		admin: true,
		body: {},
	});

export function setControl(
	connection: Connection,
	action: ControlAction,
	change: ControlChange,
): Promise<{ status: string }> {
	return request(connection, `/v1/admin/controls/${action}`, { admin: true, body: change });
}
