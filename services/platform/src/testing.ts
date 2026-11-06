import { type BuildFile, buildId, digestFiles } from "./build-id.ts";
import type { ToolRelease } from "./release.ts";
import type { Bucket } from "./store.ts";

/** An in-memory stand-in for an R2 bucket, with R2's sorted, paged listing. */
export class MemoryBucket implements Bucket {
	readonly objects = new Map<string, Uint8Array<ArrayBuffer>>();
	pageSize = 1000;

	async get(key: string) {
		const data = this.objects.get(key);
		if (data === undefined) return null;
		return {
			body: new Blob([data]).stream(),
			size: data.length,
			text: async () => new TextDecoder().decode(data),
		};
	}

	async head(key: string) {
		const data = this.objects.get(key);
		return data === undefined ? null : { size: data.length };
	}

	async put(key: string, value: ArrayBuffer | Uint8Array<ArrayBuffer> | string) {
		const data =
			typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
		this.objects.set(key, data);
	}

	async delete(key: string) {
		this.objects.delete(key);
	}

	async list({ prefix, cursor }: { prefix: string; cursor?: string }) {
		const keys = [...this.objects.keys()].filter((key) => key.startsWith(prefix)).sort();
		const start = cursor === undefined ? 0 : Number(cursor);
		const page = keys.slice(start, start + this.pageSize);
		const truncated = start + this.pageSize < keys.length;
		return {
			objects: page.map((key) => ({ key })),
			truncated,
			...(truncated ? { cursor: String(start + this.pageSize) } : {}),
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
