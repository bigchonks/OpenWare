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
	put(key: string, value: ArrayBuffer | Uint8Array<ArrayBuffer> | string): Promise<unknown>;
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

/** A build file to store: its bytes, or a blob that is read when its turn comes. */
export interface StoredFile {
	path: string;
	data: Uint8Array<ArrayBuffer> | Blob;
}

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

	/** Stores the files one at a time, then the record that makes the build exist. */
	async putBuild(
		tool: string,
		build: string,
		files: StoredFile[],
		record: BuildRecord,
	): Promise<void> {
		for (const file of files) {
			const data = file.data instanceof Blob ? await file.data.arrayBuffer() : file.data;
			await this.bucket.put(releaseKeys.buildFile(tool, build, file.path), data);
		}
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
