import type { FileDigest } from "@openware/platform/build-id";
import {
	type Environment,
	type Release,
	releaseStamp,
	releaseTime,
} from "@openware/platform/release";
import {
	type Bucket,
	type BuildRecord,
	ReleaseReader,
	releaseKeys,
} from "@openware/platform/store";
import type { Review } from "./reviews.ts";

/** The R2 bucket API with writes, which only the release service has. */
export interface WritableBucket extends Bucket {
	/** With `sha256`, refuses a value whose bytes do not have that hash. */
	put(
		key: string,
		value: ReadableStream | Uint8Array<ArrayBuffer> | string,
		options?: { sha256?: string },
	): Promise<unknown>;
}

/** Hours (UTC) at which the hourly cron promotes staging to production. */
export interface Schedule {
	enabled: boolean;
	hours_utc: number[];
}

export const DEFAULT_SCHEDULE: Schedule = { enabled: true, hours_utc: [9] };

const SCHEDULE_KEY = "config/schedule.json";
const PROMOTED_KEY = "releases/production/promoted";
const HELD_KEY = "releases/production/held";
const reviewKey = (tool: string, build: string) => `reviews/${tool}/${build}.json`;
/** How far back the first, short listing of an environment's history reaches. */
const RECENT_MS = 30 * 24 * 3_600_000;
/** Workers open at most six connections at once. */
const HEADS_AT_ONCE = 6;
/** What R2 says of bytes that do not have the hash given: "The SHA-256 checksum you specified did not match". */
const WRONG_HASH = /checksum.*did not match/;

const hex = (bytes: ArrayBuffer): string =>
	Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * Reads and writes the releases bucket. On top of the layout the platform reads
 * (`releaseKeys`), it keeps the promotion schedule, the id of the staging release last promoted, the
 * tools the last scheduled promotion held back and the security reviews of staging builds.
 */
export class ReleaseStore extends ReleaseReader {
	private readonly bucket: WritableBucket;

	constructor(bucket: WritableBucket) {
		super(bucket);
		this.bucket = bucket;
	}

	/** Release ids for the environment, oldest first: all of them, or those made from `since` on. */
	async history(environment: Environment, since?: Date): Promise<string[]> {
		const prefix = releaseKeys.history(environment);
		const from = since === undefined ? {} : { startAfter: `${prefix}${releaseStamp(since)}` };
		const ids: string[] = [];
		let cursor: string | undefined;
		do {
			const page = await this.bucket.list({
				prefix,
				...from,
				...(cursor === undefined ? {} : { cursor }),
			});
			ids.push(...page.objects.map((object) => object.key.slice(prefix.length, -".json".length)));
			cursor = page.truncated ? page.cursor : undefined;
		} while (cursor !== undefined);
		return ids.sort();
	}

	/**
	 * The newest `count` release ids, newest first. The history only grows, so this lists the
	 * releases of the weeks before `now`, and all of them only when those are too few.
	 */
	async latest(environment: Environment, count: number, now: Date): Promise<string[]> {
		const recent = await this.history(environment, new Date(now.getTime() - RECENT_MS));
		const ids = recent.length >= count ? recent : await this.history(environment);
		return ids.slice(-count).reverse();
	}

	/** The id of the release made just before `id`, if there is one and `id` is a stored release. */
	async before(environment: Environment, id: string): Promise<string | undefined> {
		const made = releaseTime(id);
		if (made !== null) {
			const recent = await this.history(environment, new Date(made.getTime() - RECENT_MS));
			const index = recent.indexOf(id);
			if (index > 0) return recent[index - 1];
		}
		const all = await this.history(environment);
		const index = all.indexOf(id);
		return index > 0 ? all[index - 1] : undefined;
	}

	async saveRelease(release: Release): Promise<void> {
		await this.bucket.put(
			releaseKeys.release(release.environment, release.id),
			JSON.stringify(release),
		);
	}

	async setCurrent(environment: Environment, id: string): Promise<void> {
		await this.bucket.put(releaseKeys.current(environment), id);
	}

	lastPromoted(): Promise<string | null> {
		return this.text(PROMOTED_KEY);
	}

	async setLastPromoted(id: string): Promise<void> {
		await this.bucket.put(PROMOTED_KEY, id);
	}

	/** The ids of the tools whose new build the last scheduled promotion did not take. */
	async held(): Promise<string[]> {
		return (await this.json<string[]>(HELD_KEY)) ?? [];
	}

	async setHeld(tools: string[]): Promise<void> {
		await this.bucket.put(HELD_KEY, JSON.stringify(tools));
	}

	review(tool: string, build: string): Promise<Review | null> {
		return this.json<Review>(reviewKey(tool, build));
	}

	/** Stores a review, in place of any earlier review of the same build. */
	async saveReview(review: Review): Promise<void> {
		await this.bucket.put(reviewKey(review.tool, review.build), JSON.stringify(review));
	}

	buildRecord(tool: string, build: string): Promise<BuildRecord | null> {
		return this.json<BuildRecord>(releaseKeys.buildRecord(tool, build));
	}

	async hasBuild(tool: string, build: string): Promise<boolean> {
		return (await this.bucket.head(releaseKeys.buildRecord(tool, build))) !== null;
	}

	/** Stores one file of a build that has no record yet. False when its bytes do not have `sha256`. */
	async putBuildFile(
		{ tool, build, path }: { tool: string; build: string; path: string },
		body: ReadableStream | Uint8Array<ArrayBuffer>,
		sha256: string,
	): Promise<boolean> {
		try {
			await this.bucket.put(releaseKeys.buildFile(tool, build, path), body, { sha256 });
			return true;
		} catch (error) {
			if (error instanceof Error && WRONG_HASH.test(error.message)) return false;
			throw error;
		}
	}

	private async holds(key: string, { sha256, size }: FileDigest): Promise<boolean> {
		const stored = await this.bucket.head(key);
		const checksum = stored?.checksums?.sha256;
		return checksum !== undefined && hex(checksum) === sha256 && stored?.size === size;
	}

	/** The listed files that are not stored, or not with the hash and size listed. */
	async missingFiles(tool: string, build: string, files: FileDigest[]): Promise<string[]> {
		const missing: string[] = [];
		for (let from = 0; from < files.length; from += HEADS_AT_ONCE) {
			const batch = files.slice(from, from + HEADS_AT_ONCE);
			const held = await Promise.all(
				batch.map((file) => this.holds(releaseKeys.buildFile(tool, build, file.path), file)),
			);
			missing.push(...batch.filter((_, index) => !held[index]).map((file) => file.path));
		}
		return missing;
	}

	/** Stores the record that makes a build exist, once all its files are stored. */
	async putBuildRecord(tool: string, build: string, record: BuildRecord): Promise<void> {
		await this.bucket.put(releaseKeys.buildRecord(tool, build), JSON.stringify(record));
	}

	async schedule(): Promise<Schedule> {
		return (await this.json<Schedule>(SCHEDULE_KEY)) ?? DEFAULT_SCHEDULE;
	}

	async setSchedule(schedule: Schedule): Promise<void> {
		await this.bucket.put(SCHEDULE_KEY, JSON.stringify(schedule));
	}

	async setDisabledTools(tools: string[]): Promise<void> {
		await this.bucket.put(releaseKeys.disabled, JSON.stringify({ tools: [...tools].sort() }));
	}
}
