import type { Environment, Release } from "@suite/platform/release";
import { type Bucket, type BuildRecord, ReleaseReader, releaseKeys } from "@suite/platform/store";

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

/**
 * Reads and writes the releases bucket. On top of the layout the platform reads
 * (`releaseKeys`), it keeps the promotion schedule and the id of the staging release last promoted.
 */
export class ReleaseStore extends ReleaseReader {
	private readonly bucket: WritableBucket;

	constructor(bucket: WritableBucket) {
		super(bucket);
		this.bucket = bucket;
	}

	/** Release ids for the environment, oldest first. */
	async history(environment: Environment): Promise<string[]> {
		const prefix = releaseKeys.history(environment);
		const ids: string[] = [];
		let cursor: string | undefined;
		do {
			const page = await this.bucket.list(cursor === undefined ? { prefix } : { prefix, cursor });
			ids.push(...page.objects.map((object) => object.key.slice(prefix.length, -".json".length)));
			cursor = page.truncated ? page.cursor : undefined;
		} while (cursor !== undefined);
		return ids.sort();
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

	buildRecord(tool: string, build: string): Promise<BuildRecord | null> {
		return this.json<BuildRecord>(releaseKeys.buildRecord(tool, build));
	}

	async hasBuild(tool: string, build: string): Promise<boolean> {
		return (await this.bucket.head(releaseKeys.buildRecord(tool, build))) !== null;
	}

	async putBuild(
		tool: string,
		build: string,
		files: { path: string; data: Uint8Array<ArrayBuffer> }[],
		record: BuildRecord,
	): Promise<void> {
		for (const file of files) {
			await this.bucket.put(releaseKeys.buildFile(tool, build, file.path), file.data);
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
