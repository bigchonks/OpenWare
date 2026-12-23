import { type BuildFile, buildId, digestFiles } from "./build-id.ts";
import { type DownloadSystem, sha256Hex, type ToolRelease } from "./release.ts";
import type { Bucket, ByteRange } from "./store.ts";

/** An in-memory stand-in for an R2 bucket, with R2's sorted, paged listing. */
export class MemoryBucket implements Bucket {
	readonly objects = new Map<string, Uint8Array<ArrayBuffer>>();
	private readonly checksums = new Map<string, ArrayBuffer>();
	pageSize = 1000;

	async get(key: string, options?: { range: ByteRange }) {
		const stored = this.objects.get(key);
		if (stored === undefined) return null;
		const range = options?.range;
		const data =
			range === undefined ? stored : stored.slice(range.offset, range.offset + range.length);
		return {
			body: new Blob([data]).stream(),
			size: stored.length,
			text: async () => new TextDecoder().decode(data),
		};
	}

	async head(key: string) {
		const data = this.objects.get(key);
		if (data === undefined) return null;
		const sha256 = this.checksums.get(key);
		return { size: data.length, checksums: sha256 === undefined ? {} : { sha256 } };
	}

	/**
	 * Like R2, keeps what the key held before when a stream fails part-way or its bytes do not have
	 * the SHA-256 given. Answers the stored size.
	 */
	async put(
		key: string,
		value: ArrayBuffer | Uint8Array<ArrayBuffer> | ReadableStream | string,
		options: { sha256?: string } = {},
	) {
		const data =
			typeof value === "string"
				? new TextEncoder().encode(value)
				: new Uint8Array(
						value instanceof ReadableStream ? await new Response(value).arrayBuffer() : value,
					);
		if (options.sha256 !== undefined) {
			if ((await sha256Hex(data)) !== options.sha256)
				throw new Error("put: The SHA-256 checksum you specified did not match what we received.");
			this.checksums.set(key, await crypto.subtle.digest("SHA-256", data));
		}
		this.objects.set(key, data);
		return { size: data.length };
	}

	async delete(key: string) {
		this.objects.delete(key);
	}

	/** A cursor is the last key of the page before, so it and `startAfter` are both lower bounds. */
	async list(options: { prefix: string; cursor?: string; startAfter?: string }) {
		const after = [options.cursor, options.startAfter]
			.filter((bound) => bound !== undefined)
			.sort()
			.at(-1);
		const keys = [...this.objects.keys()]
			.filter((key) => key.startsWith(options.prefix) && (after === undefined || key > after))
			.sort();
		const page = keys.slice(0, this.pageSize);
		const next = keys.length > page.length ? page.at(-1) : undefined;
		return {
			objects: page.map((key) => ({ key })),
			truncated: next !== undefined,
			...(next === undefined ? {} : { cursor: next }),
		};
	}
}

export const COMMIT_A = "a".repeat(40);
export const COMMIT_B = "b".repeat(40);

const encode = (text: string) => new TextEncoder().encode(text);

/** A two-file build whose content, and so whose id, depends on `version`. */
export function files(version: string): BuildFile[] {
	return [
		{
			path: "index.html",
			data: encode(`<script src="assets/app.js"></script><!-- ${version} -->`),
		},
		{ path: "assets/app.js", data: encode(`console.log("${version}")`) },
	];
}

export { digestFiles };

export async function idOf(buildFiles: BuildFile[]): Promise<string> {
	return buildId(await digestFiles(buildFiles));
}

export function toolEntry(id: string, build: string, commit = COMMIT_A): ToolRelease {
	return {
		id,
		name: `Tool ${id}`,
		description: "A test tool",
		project: id,
		capabilities: ["ui.toast"],
		telemetry_events: [],
		build,
		commit,
	};
}

const DESKTOP_FILES: Record<DownloadSystem, string> = {
	windows: "demo-windows-x86_64.exe",
	linux: "demo-linux-x86_64.tar.gz",
};

/** A desktop tool's build: one download per system, whose content depends on `version`. */
export function desktopFiles(version: string): BuildFile[] {
	return Object.entries(DESKTOP_FILES).map(([os, path]) => ({
		path,
		data: encode(`${os} app ${version}`),
	}));
}

/** The release entry of a desktop tool whose build is `buildFiles`. */
export async function desktopEntry(id: string, buildFiles: BuildFile[]): Promise<ToolRelease> {
	const digests = await digestFiles(buildFiles);
	const downloads = Object.entries(DESKTOP_FILES).flatMap(([os, path]) => {
		const file = digests.find((digest) => digest.path === path);
		return file === undefined
			? []
			: [
					{
						os: os as DownloadSystem,
						arch: "x86_64" as const,
						file: path,
						size: file.size,
						sha256: file.sha256,
					},
				];
	});
	return { ...toolEntry(id, await buildId(digests)), capabilities: [], downloads };
}
