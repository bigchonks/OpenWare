import type { FileDigest } from "./build-id.ts";
import type { Environment, Release } from "./release.ts";

/** A run of bytes inside a file. */
export interface ByteRange {
	offset: number;
	length: number;
}

/** The read part of the R2 bucket API. The platform never writes to the bucket. */
export interface Bucket {
	/** `size` is the whole object's, also when `range` asks for a part of it. */
	get(
		key: string,
		options?: { range: ByteRange },
	): Promise<{ body: ReadableStream; size: number; text(): Promise<string> } | null>;
	/** `checksums` holds the SHA-256 the object was stored with, when it was given one. */
	head(key: string): Promise<{ size: number; checksums?: { sha256?: ArrayBuffer } } | null>;
	/** Keys in order. `startAfter` leaves out that key and every key before it. */
	list(options: {
		prefix: string;
		cursor?: string;
		startAfter?: string;
	}): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }>;
}

export interface FileBody {
	/** The file's bytes, or only those of the range that was asked for. */
	body: ReadableStream | Uint8Array<ArrayBuffer>;
	/** The size of the whole file. */
	size: number;
}

/** What serving the shell and the tools needs; the local server implements it from the working tree. */
export interface ReleaseSource {
	current(environment: Environment): Promise<Release | null>;
	disabledTools(): Promise<string[]>;
	/** `range` must lie inside the file. */
	buildFile(tool: string, build: string, path: string, range?: ByteRange): Promise<FileBody | null>;
	/** The size of a build file, without opening it. */
	buildFileSize(tool: string, build: string, path: string): Promise<number | null>;
}

export interface BuildRecord {
	created_at: string;
	files: FileDigest[];
}

/**
 * Layout of the releases bucket, written by the release service and read by the platform:
 *   builds/<tool>/<build>/files/<path>   build output, never changed once stored
 *   builds/<tool>/<build>/build.json     written last; a build exists once this does
 *   releases/<env>/history/<id>.json     every release ever made for the environment
 *   releases/<env>/current               id of the release the environment serves
 *   config/disabled.json                 turned-off tools
 */
export const releaseKeys = {
	build: (tool: string, build: string) => `builds/${tool}/${build}`,
	buildFile: (tool: string, build: string, path: string) => `builds/${tool}/${build}/files/${path}`,
	buildRecord: (tool: string, build: string) => `builds/${tool}/${build}/build.json`,
	history: (environment: Environment) => `releases/${environment}/history/`,
	release: (environment: Environment, id: string) => `releases/${environment}/history/${id}.json`,
	current: (environment: Environment) => `releases/${environment}/current`,
	disabled: "config/disabled.json",
};

/** Reads releases and builds from the bucket. */
export class ReleaseReader implements ReleaseSource {
	protected readonly reader: Bucket;

	constructor(bucket: Bucket) {
		this.reader = bucket;
	}

	protected async json<T>(key: string): Promise<T | null> {
		const object = await this.reader.get(key);
		return object === null ? null : (JSON.parse(await object.text()) as T);
	}

	protected async text(key: string): Promise<string | null> {
		const object = await this.reader.get(key);
		return object === null ? null : (await object.text()).trim();
	}

	release(environment: Environment, id: string): Promise<Release | null> {
		return this.json<Release>(releaseKeys.release(environment, id));
	}

	currentId(environment: Environment): Promise<string | null> {
		return this.text(releaseKeys.current(environment));
	}

	async current(environment: Environment): Promise<Release | null> {
		const id = await this.currentId(environment);
		return id === null ? null : this.release(environment, id);
	}

	async disabledTools(): Promise<string[]> {
		return (await this.json<{ tools: string[] }>(releaseKeys.disabled))?.tools ?? [];
	}

	async buildFile(
		tool: string,
		build: string,
		path: string,
		range?: ByteRange,
	): Promise<FileBody | null> {
		const key = releaseKeys.buildFile(tool, build, path);
		const object = await (range === undefined
			? this.reader.get(key)
			: this.reader.get(key, { range }));
		return object === null ? null : { body: object.body, size: object.size };
	}

	async buildFileSize(tool: string, build: string, path: string): Promise<number | null> {
		return (await this.reader.head(releaseKeys.buildFile(tool, build, path)))?.size ?? null;
	}
}
