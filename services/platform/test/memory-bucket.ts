import type { Bucket } from "../src/store.ts";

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
