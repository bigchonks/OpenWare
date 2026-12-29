import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { S3Settings } from "../src/object-store.ts";

type Outcome = [status: number, body?: string | Buffer];

const SIGNED = /Credential=access\/\d+\/decentralized\/s3\/aws4_request, .*Signature=\w{64}/;

/** The part of S3 that user files need, with S3's answers, on a port of this computer. */
export class S3Server {
	readonly objects = new Map<string, Buffer>();
	/** Answers to give before any real one, oldest first. */
	readonly failures: number[] = [];
	readonly requests: string[] = [];
	settings!: S3Settings;
	private readonly server = createServer((request, response) => {
		this.answer(request, response).catch((error: unknown) => response.destroy(error as Error));
	});

	async start(): Promise<this> {
		await new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", resolve));
		const { port } = this.server.address() as AddressInfo;
		this.settings = {
			endpoint: `http://127.0.0.1:${port}`,
			region: "decentralized",
			bucket: "files",
			accessKey: "access",
			secretKey: "secret",
		};
		return this;
	}

	stop(): void {
		this.server.closeAllConnections();
		this.server.close();
	}

	private async answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
		const url = new URL(request.url ?? "/", this.settings.endpoint);
		this.requests.push(`${request.method} ${url.pathname}${url.search}`);
		const chunks: Buffer[] = [];
		for await (const chunk of request) chunks.push(chunk as Buffer);
		const [status, body = ""] = this.outcome(request, url, Buffer.concat(chunks));
		response.writeHead(status).end(body);
	}

	private outcome(request: IncomingMessage, url: URL, body: Buffer): Outcome {
		const failure = this.failures.shift();
		if (failure !== undefined) return [failure, "<Code>SlowDown</Code>"];
		if (!SIGNED.test(request.headers.authorization ?? "")) return [403];
		const [, bucket, ...rest] = url.pathname.split("/");
		if (bucket !== "files") return [404, "<Code>NoSuchBucket</Code>"];
		if (url.searchParams.has("list-type")) return this.list(url.searchParams);
		if (url.searchParams.has("delete")) return this.deleteAll(request, body);
		return this.object(request, rest.join("/"), body);
	}

	private list(query: URLSearchParams): Outcome {
		const prefix = query.get("prefix") ?? "";
		const names = [...this.objects.keys()].filter((key) => key.startsWith(prefix)).sort();
		const listed = names
			.slice(0, Number(query.get("max-keys")))
			.map((key) => `<Contents><Key>${key}</Key></Contents>`);
		return [200, `<ListBucketResult>${listed.join("")}</ListBucketResult>`];
	}

	private deleteAll(request: IncomingMessage, body: Buffer): Outcome {
		if (request.headers["content-md5"] !== createHash("md5").update(body).digest("base64"))
			return [400];
		for (const [, key] of body.toString().matchAll(/<Key>([^<]*)<\/Key>/g))
			this.objects.delete(key as string);
		return [200, "<DeleteResult/>"];
	}

	private object(request: IncomingMessage, name: string, body: Buffer): Outcome {
		if (request.method === "PUT") {
			// S3 takes no upload of unknown length.
			if (request.headers["content-length"] === undefined) return [411];
			this.objects.set(name, body);
			return [200];
		}
		if (request.method === "DELETE") {
			this.objects.delete(name);
			return [204];
		}
		const found = this.objects.get(name);
		return found === undefined ? [404, "<Code>NoSuchKey</Code>"] : [200, found];
	}
}
