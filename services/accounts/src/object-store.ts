import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";

/** Where sealed files are kept, by name. */
export interface ObjectStore {
	get(name: string): Promise<ReadableStream<Uint8Array> | null>;
	put(name: string, contents: ReadableStream<Uint8Array>, size: number): Promise<void>;
	delete(name: string): Promise<void>;
	deleteMany(names: string[]): Promise<void>;
	/** Deletes every object whose name starts with `prefix`. */
	deleteAll(prefix: string): Promise<void>;
}

/** An S3 bucket, such as one on Hippius, and the access key to it. */
export interface S3Settings {
	endpoint: string;
	region: string;
	bucket: string;
	accessKey: string;
	secretKey: string;
}

const TRIES = 3;
const PAUSE_MS = 250;
/** How long the storage may take to start answering. */
const ANSWER_MS = 20_000;
/** S3 lists and deletes at most this many objects at a time. */
const PAGE = 1000;
/** What is at most this large is held whole while it is stored, so that it can be sent again. */
const HELD = 8 * 1024 * 1024;
/** Every name is made of ids, so none needs escaping in XML. */
const NAME = /^[a-z0-9/-]+$/;

const passing = (status: number) => status === 429 || status >= 500;

export class S3Store implements ObjectStore {
	private readonly client: AwsClient;
	private readonly bucket: string;

	constructor({ endpoint, region, bucket, accessKey, secretKey }: S3Settings) {
		this.client = new AwsClient({
			accessKeyId: accessKey,
			secretAccessKey: secretKey,
			service: "s3",
			region,
			retries: 0,
		});
		this.bucket = `${endpoint}/${bucket}`;
	}

	/** Sends a request that may be sent again, and does so when the storage fails in passing. */
	private async call(path: string, init: RequestInit = {}): Promise<Response> {
		for (let attempt = 1; ; attempt++) {
			const slow = new AbortController();
			const timer = setTimeout(
				() => slow.abort(new Error("The storage did not answer")),
				ANSWER_MS,
			);
			try {
				const response = await this.client.fetch(`${this.bucket}${path}`, {
					...init,
					signal: slow.signal,
				});
				if (!passing(response.status) || attempt === TRIES) return response;
				await response.body?.cancel();
			} catch (error) {
				if (attempt === TRIES) throw error;
			} finally {
				clearTimeout(timer);
			}
			await new Promise((resolve) => setTimeout(resolve, PAUSE_MS * attempt));
		}
	}

	async get(name: string): Promise<ReadableStream<Uint8Array> | null> {
		const response = await this.call(`/${name}`);
		if (response.status === 404) {
			const reason = await response.text();
			// A bucket that is gone or misnamed is a failure, not a file that does not exist.
			if (reason.includes("NoSuchKey")) return null;
			throw new Error(`The storage has no bucket: ${reason}`);
		}
		await succeeded(response, "read");
		return response.body as ReadableStream<Uint8Array>;
	}

	async put(name: string, contents: ReadableStream<Uint8Array>, size: number): Promise<void> {
		const response =
			size <= HELD
				? await this.call(`/${name}`, {
						method: "PUT",
						body: await new Response(contents).arrayBuffer(),
					})
				: await this.client.fetch(`${this.bucket}/${name}`, {
						method: "PUT",
						body: known(contents, size),
						headers: { "Content-Length": String(size) },
						// Node asks for this with a stream; the Workers runtime ignores it.
						duplex: "half",
					} as RequestInit);
		await succeeded(response, "write");
		await response.body?.cancel();
	}

	async delete(name: string): Promise<void> {
		const response = await this.call(`/${name}`, { method: "DELETE" });
		if (response.status !== 404) await succeeded(response, "delete");
		await response.body?.cancel();
	}

	async deleteMany(names: string[]): Promise<void> {
		for (let at = 0; at < names.length; at += PAGE)
			await this.deletePage(names.slice(at, at + PAGE));
	}

	async deleteAll(prefix: string): Promise<void> {
		let before = "";
		for (;;) {
			const query = new URLSearchParams({ "list-type": "2", prefix, "max-keys": String(PAGE) });
			const listed = await this.call(`?${query}`);
			await succeeded(listed, "list");
			const names = [...(await listed.text()).matchAll(/<Key>([^<]*)<\/Key>/g)].map(
				(match) => match[1] as string,
			);
			if (names.length === 0) return;
			const unexpected = names.find((name) => !NAME.test(name) || !name.startsWith(prefix));
			if (unexpected !== undefined) throw new Error(`Unexpected object ${unexpected}`);
			if (names.join() === before) throw new Error(`The storage keeps the objects of ${prefix}`);
			before = names.join();
			await this.deletePage(names);
		}
	}

	private async deletePage(names: string[]): Promise<void> {
		const objects = names.map((name) => `<Object><Key>${name}</Key></Object>`).join("");
		const body = `<Delete><Quiet>true</Quiet>${objects}</Delete>`;
		const response = await this.call("?delete", {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/xml",
				"Content-MD5": createHash("md5").update(body).digest("base64"),
			},
		});
		await succeeded(response, "delete");
		const answer = await response.text();
		if (answer.includes("<Error>")) throw new Error(`The storage kept objects: ${answer}`);
	}
}

async function succeeded(response: Response, what: string): Promise<void> {
	if (!response.ok)
		throw new Error(`The storage failed to ${what}: ${response.status} ${await response.text()}`);
}

/** The stream with its length known, which the Workers runtime needs to send it on. */
function known(contents: ReadableStream<Uint8Array>, size: number): ReadableStream<Uint8Array> {
	const { FixedLengthStream } = globalThis as unknown as {
		FixedLengthStream?: new (size: number) => TransformStream<Uint8Array, Uint8Array>;
	};
	return FixedLengthStream === undefined
		? contents
		: contents.pipeThrough(new FixedLengthStream(size));
}

/** The R2 calls the local stack's files need. */
export interface Bucket {
	get(name: string): Promise<{ body: ReadableStream } | null>;
	put(name: string, contents: ReadableStream): Promise<unknown>;
	delete(name: string): Promise<unknown>;
	list(options: { prefix: string }): Promise<{ objects: { key: string }[] }>;
}

/** An R2 bucket, for the local stack and tests: the hosted service keeps user files in S3. */
export class BucketStore implements ObjectStore {
	private readonly bucket: Bucket;

	constructor(bucket: Bucket) {
		this.bucket = bucket;
	}

	async get(name: string): Promise<ReadableStream<Uint8Array> | null> {
		return (await this.bucket.get(name))?.body ?? null;
	}

	async put(name: string, contents: ReadableStream<Uint8Array>, size: number): Promise<void> {
		await this.bucket.put(name, known(contents, size));
	}

	async delete(name: string): Promise<void> {
		await this.bucket.delete(name);
	}

	async deleteMany(names: string[]): Promise<void> {
		for (const name of names) await this.bucket.delete(name);
	}

	async deleteAll(prefix: string): Promise<void> {
		for (;;) {
			const { objects } = await this.bucket.list({ prefix });
			if (objects.length === 0) return;
			await this.deleteMany(objects.map(({ key }) => key));
		}
	}
}
