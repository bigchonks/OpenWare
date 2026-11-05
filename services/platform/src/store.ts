import type { FileDigest } from "./build-id.ts";
import type { Environment, Release } from "./release.ts";

/** The part of the R2 bucket API the platform uses. */
export interface Bucket {
	get(key: string): Promise<{ body: ReadableStream; size: number; text(): Promise<string> } | null>;
	head(key: string): Promise<{ size: number } | null>;
	put(key: string, value: ArrayBuffer | Uint8Array<ArrayBuffer> | string): Promise<unknown>;
	list(options: {
		prefix: string;
		cursor?: string;
	}): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }>;
}

export interface FileBody {
	body: ReadableStream | Uint8Array<ArrayBuffer>;
	size: number;
}

/** What serving the shell and the tools needs; the local server implements it from the working tree. */
export interface ReleaseSource {
	current(environment: Environment): Promise<Release | null>;
	disabledTools(): Promise<string[]>;
	buildFile(tool: string, build: string, path: string): Promise<FileBody | null>;
}

export interface BuildRecord {
	created_at: string;
	files: FileDigest[];
}

/** Hours (UTC) at which the hourly cron promotes staging to production. */
export interface Schedule {
	enabled: boolean;
	hours_utc: number[];
}

export const DEFAULT_SCHEDULE: Schedule = { enabled: true, hours_utc: [9] };

const buildPrefix = (tool: string, build: string) => `builds/${tool}/${build}`;
const historyPrefix = (environment: Environment) => `releases/${environment}/history/`;

/**
 * Layout of the releases bucket:
 *   builds/<tool>/<build>/files/<path>   build output, never changed once stored
 *   builds/<tool>/<build>/build.json     written last; a build exists once this does
 *   releases/<env>/history/<id>.json     every release ever made for the environment
 *   releases/<env>/current               id of the release the environment serves
 *   releases/production/promoted         id of the staging release last promoted
 *   config/schedule.json, config/disabled.json
 */
export class ReleaseStore implements ReleaseSource {
	private readonly bucket: Bucket;

	constructor(bucket: Bucket) {
		this.bucket = bucket;
	}

	private async json<T>(key: string): Promise<T | null> {
		const object = await this.bucket.get(key);
		return object === null ? null : (JSON.parse(await object.text()) as T);
	}

	private async text(key: string): Promise<string | null> {
		const object = await this.bucket.get(key);
		return object === null ? null : (await object.text()).trim();
	}

	release(environment: Environment, id: string): Promise<Release | null> {
		return this.json<Release>(`${historyPrefix(environment)}${id}.json`);
	}

	currentId(environment: Environment): Promise<string | null> {
		return this.text(`releases/${environment}/current`);
	}

	async current(environment: Environment): Promise<Release | null> {
		const id = await this.currentId(environment);
		return id === null ? null : this.release(environment, id);
	}

	/** Release ids for the environment, oldest first. */
	async history(environment: Environment): Promise<string[]> {
		const prefix = historyPrefix(environment);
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
			`${historyPrefix(release.environment)}${release.id}.json`,
			JSON.stringify(release),
		);
	}

	async setCurrent(environment: Environment, id: string): Promise<void> {
		await this.bucket.put(`releases/${environment}/current`, id);
	}

	lastPromoted(): Promise<string | null> {
		return this.text("releases/production/promoted");
	}

	async setLastPromoted(id: string): Promise<void> {
		await this.bucket.put("releases/production/promoted", id);
	}

	buildRecord(tool: string, build: string): Promise<BuildRecord | null> {
		return this.json<BuildRecord>(`${buildPrefix(tool, build)}/build.json`);
	}

	async hasBuild(tool: string, build: string): Promise<boolean> {
		return (await this.bucket.head(`${buildPrefix(tool, build)}/build.json`)) !== null;
	}

	async putBuild(
		tool: string,
		build: string,
		files: { path: string; data: Uint8Array<ArrayBuffer> }[],
		record: BuildRecord,
	): Promise<void> {
		for (const file of files) {
			await this.bucket.put(`${buildPrefix(tool, build)}/files/${file.path}`, file.data);
		}
		await this.bucket.put(`${buildPrefix(tool, build)}/build.json`, JSON.stringify(record));
	}

	async buildFile(tool: string, build: string, path: string): Promise<FileBody | null> {
		const object = await this.bucket.get(`${buildPrefix(tool, build)}/files/${path}`);
		return object === null ? null : { body: object.body, size: object.size };
	}

	async schedule(): Promise<Schedule> {
		return (await this.json<Schedule>("config/schedule.json")) ?? DEFAULT_SCHEDULE;
	}

	async setSchedule(schedule: Schedule): Promise<void> {
		await this.bucket.put("config/schedule.json", JSON.stringify(schedule));
	}

	async disabledTools(): Promise<string[]> {
		return (await this.json<{ tools: string[] }>("config/disabled.json"))?.tools ?? [];
	}

	async setDisabledTools(tools: string[]): Promise<void> {
		await this.bucket.put("config/disabled.json", JSON.stringify({ tools: [...tools].sort() }));
	}
}
