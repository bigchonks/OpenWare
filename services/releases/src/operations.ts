import {
	type Environment,
	type Release,
	releaseId,
	sortTools,
	type ToolRelease,
} from "@openware/platform/release";
import type { ReleaseStore, Schedule } from "./store.ts";

/** A refused operation, answered with `status`. */
export class Refusal extends Error {
	readonly status: number;

	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

const sameTools = (a: ToolRelease[], b: ToolRelease[]): boolean =>
	JSON.stringify(a) === JSON.stringify(b);

/** Makes a new staging release, unless the tool list equals the current one. */
export async function publishStaging(
	store: ReleaseStore,
	commit: string,
	tools: ToolRelease[],
	now: Date,
): Promise<{ release: Release; created: boolean }> {
	for (const tool of tools) {
		const record = await store.buildRecord(tool.id, tool.build);
		if (record === null)
			throw new Refusal(409, `Build ${tool.build} of ${tool.id} has not been uploaded`);
		for (const download of tool.downloads ?? []) {
			const stored = record.files.find((file) => file.path === download.file);
			if (stored?.sha256 !== download.sha256 || stored.size !== download.size)
				throw new Refusal(409, `${download.file} is not a file of build ${tool.build}`);
		}
	}
	const sorted = sortTools(tools);
	const current = await store.current("staging");
	if (current !== null && sameTools(current.tools, sorted))
		return { release: current, created: false };
	const release: Release = {
		id: await releaseId(now, sorted),
		environment: "staging",
		created_at: now.toISOString(),
		commit,
		origin: "build",
		from: null,
		tools: sorted,
	};
	await store.saveRelease(release);
	await store.setCurrent("staging", release.id);
	return { release, created: true };
}

/** The staging tools whose build production does not serve: changed ones, and ones new to it. */
export function changedTools(staging: ToolRelease[], production: ToolRelease[]): ToolRelease[] {
	const served = new Map(production.map((tool) => [tool.id, tool.build]));
	return staging.filter((tool) => served.get(tool.id) !== tool.build);
}

/** What a promotion did: the release production serves, whether it is new, the tools held back. */
export interface Promotion {
	release: Release | null;
	promoted: boolean;
	held: string[];
}

/** The tool list a promotion picked, and the tools whose new build it did not take. */
interface Selection {
	tools: ToolRelease[];
	held: string[];
}

/** Whether production may take this staging entry: production has its build, or its review passed. */
async function cleared(
	store: ReleaseStore,
	tool: ToolRelease,
	served: ToolRelease | undefined,
): Promise<boolean> {
	return (
		served?.build === tool.build || (await store.review(tool.id, tool.build))?.verdict === "passed"
	);
}

/** Staging's tools, where a tool not cleared keeps production's entry, or is left out without one. */
async function reviewedStaging(
	store: ReleaseStore,
	staging: ToolRelease[],
	production: ToolRelease[],
): Promise<Selection> {
	const served = new Map(production.map((tool) => [tool.id, tool]));
	const selection: Selection = { tools: [], held: [] };
	for (const tool of staging) {
		const current = served.get(tool.id);
		if (await cleared(store, tool, current)) selection.tools.push(tool);
		else {
			selection.held.push(tool.id);
			if (current !== undefined) selection.tools.push(current);
		}
	}
	return selection;
}

/** Production's tools, with each held tool that is cleared now taken from staging. */
async function releasedHeld(
	store: ReleaseStore,
	staging: ToolRelease[],
	production: ToolRelease[],
	held: string[],
): Promise<Selection> {
	const tools = new Map(production.map((tool) => [tool.id, tool]));
	const selection: Selection = { tools: [], held: [] };
	for (const id of held) {
		const tool = staging.find((entry) => entry.id === id);
		if (tool === undefined) continue;
		if (await cleared(store, tool, tools.get(id))) tools.set(id, tool);
		else selection.held.push(id);
	}
	selection.tools = [...tools.values()];
	return selection;
}

async function saveProduction(
	store: ReleaseStore,
	staging: Release,
	tools: ToolRelease[],
	now: Date,
): Promise<Release> {
	const release: Release = {
		id: await releaseId(now, tools),
		environment: "production",
		created_at: now.toISOString(),
		commit: staging.commit,
		origin: "promotion",
		from: staging.id,
		tools,
	};
	await store.saveRelease(release);
	await store.setCurrent("production", release.id);
	return release;
}

/**
 * A new staging release goes to production tool by tool: a tool's new build only once its security
 * review passed. While staging stays the same, later runs take only the held tools whose review has
 * passed since, and leave the rest of production as it is, so a rollback holds.
 */
async function promoteReviewed(
	store: ReleaseStore,
	staging: Release,
	now: Date,
): Promise<Promotion> {
	const [production, lastPromoted, held] = await Promise.all([
		store.current("production"),
		store.lastPromoted(),
		store.held(),
	]);
	if (lastPromoted === staging.id && held.length === 0)
		return { release: production, promoted: false, held };
	const current = production?.tools ?? [];
	const selection =
		lastPromoted === staging.id
			? await releasedHeld(store, staging.tools, current, held)
			: await reviewedStaging(store, staging.tools, current);
	const tools = sortTools(selection.tools);
	const promoted = !sameTools(tools, current);
	const release = promoted ? await saveProduction(store, staging, tools, now) : production;
	await store.setLastPromoted(staging.id);
	await store.setHeld(selection.held);
	return { release, promoted, held: selection.held };
}

/** How many staging releases back a scheduled promotion looks for the one that was reviewed: a day
 * of a merge every five minutes. */
const RELEASES_SEARCHED = 300;

/**
 * The newest staging release whose every new build has its review, or the current one when none has.
 * Staging is reviewed once in the hours before each scheduled promotion and may have moved on since, so what was
 * reviewed goes to production, and what came later waits for the next promotion.
 */
async function reviewedRelease(store: ReleaseStore, current: Release, now: Date): Promise<Release> {
	const [production, lastPromoted, ids] = await Promise.all([
		store.current("production"),
		store.lastPromoted(),
		store.latest("staging", RELEASES_SEARCHED, now),
	]);
	const served = production?.tools ?? [];
	const asked = new Map<string, Promise<boolean>>();
	const reviewed = (tool: ToolRelease): Promise<boolean> => {
		const key = `${tool.id}/${tool.build}`;
		const found = asked.get(key) ?? store.review(tool.id, tool.build).then((r) => r !== null);
		asked.set(key, found);
		return found;
	};
	for (const id of ids) {
		if (id > current.id) continue;
		if (lastPromoted !== null && id <= lastPromoted) break;
		const release = id === current.id ? current : await store.release("staging", id);
		if (release === null) continue;
		const changed = changedTools(release.tools, served);
		const reviews = await Promise.all(changed.map(reviewed));
		if (changed.length > 0 && reviews.every(Boolean)) return release;
	}
	return current;
}

/**
 * Promotes staging. The owner's promotion copies the current release to production as it is and
 * empties the held list; a scheduled one takes the release that was reviewed, and of it only what
 * the security reviews cleared.
 */
export async function promote(
	store: ReleaseStore,
	now: Date,
	scheduled: boolean,
): Promise<Promotion> {
	const staging = await store.current("staging");
	if (staging === null) return { release: null, promoted: false, held: [] };
	if (scheduled) return promoteReviewed(store, await reviewedRelease(store, staging, now), now);
	const release = await saveProduction(store, staging, sortTools(staging.tools), now);
	await store.setLastPromoted(staging.id);
	await store.setHeld([]);
	return { release, promoted: true, held: [] };
}

/** Points the environment at an earlier release: `target`, or the one before the current release. */
export async function rollback(
	store: ReleaseStore,
	environment: Environment,
	target?: string,
): Promise<Release> {
	const currentId = await store.currentId(environment);
	const chosen =
		target ?? (currentId === null ? undefined : await store.before(environment, currentId));
	// Reading a named release shows whether it exists, without listing the history for it.
	const release = chosen === undefined ? null : await store.release(environment, chosen);
	if (chosen === undefined || release === null)
		throw new Refusal(409, `No earlier ${environment} release to roll back to`);
	if (chosen === currentId) throw new Refusal(409, `${chosen} is already current`);
	await store.setCurrent(environment, chosen);
	return release;
}

export function isDue(schedule: Schedule, time: Date): boolean {
	return schedule.enabled && schedule.hours_utc.includes(time.getUTCHours());
}

/**
 * Runs from the hourly cron: promotes when the owner's schedule includes the hour of `time`. The
 * release is named from `now`, so it sorts after anything the owner did before the cron ran.
 * Returns whether production got a new release.
 */
export async function scheduledPromotion(
	store: ReleaseStore,
	time: Date,
	now: Date = time,
): Promise<boolean> {
	if (!isDue(await store.schedule(), time)) return false;
	return (await promote(store, now, true)).promoted;
}

export function scheduleProblem(value: unknown): string | null {
	const schedule = (value ?? {}) as Record<string, unknown>;
	if (typeof schedule.enabled !== "boolean") return "enabled must be true or false";
	const hours = schedule.hours_utc;
	const valid =
		Array.isArray(hours) &&
		hours.every((hour) => Number.isInteger(hour) && hour >= 0 && hour <= 23) &&
		new Set(hours).size === hours.length;
	if (!valid) return "hours_utc must list distinct whole hours from 0 to 23";
	if (Object.keys(schedule).length !== 2) return "only enabled and hours_utc are allowed";
	return null;
}
