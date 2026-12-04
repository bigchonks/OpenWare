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

/**
 * Copies the current staging release to production. A scheduled promotion skips a staging release
 * that was already promoted, so a rollback holds until staging changes; an owner's promotion does not.
 */
export async function promote(
	store: ReleaseStore,
	now: Date,
	scheduled: boolean,
): Promise<{ release: Release | null; promoted: boolean }> {
	const staging = await store.current("staging");
	if (staging === null) return { release: null, promoted: false };
	if (scheduled && (await store.lastPromoted()) === staging.id)
		return { release: await store.current("production"), promoted: false };
	const release: Release = {
		...staging,
		id: await releaseId(now, staging.tools),
		environment: "production",
		created_at: now.toISOString(),
		origin: "promotion",
		from: staging.id,
	};
	await store.saveRelease(release);
	await store.setCurrent("production", release.id);
	await store.setLastPromoted(staging.id);
	return { release, promoted: true };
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
