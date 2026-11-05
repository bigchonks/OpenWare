import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";

export type Handler = (request: Request) => Promise<Response>;

function toRequest(message: IncomingMessage, port: number): Request {
	const url = new URL(message.url ?? "/", `http://${message.headers.host ?? `127.0.0.1:${port}`}`);
	const headers = new Headers();
	for (const [name, value] of Object.entries(message.headers)) {
		if (typeof value === "string") headers.set(name, value);
		else if (Array.isArray(value)) headers.set(name, value.join(", "));
	}
	const hasBody = message.method !== "GET" && message.method !== "HEAD";
	return new Request(url, {
		method: message.method ?? "GET",
		headers,
		...(hasBody ? { body: Readable.toWeb(message) as ReadableStream, duplex: "half" } : {}),
	});
}

/** Adapts a fetch-style handler, as the Workers use, to Node's HTTP server. */
export function nodeListener(handler: Handler, port: number) {
	return async (message: IncomingMessage, reply: ServerResponse): Promise<void> => {
		try {
			const response = await handler(toRequest(message, port));
			reply.writeHead(response.status, Object.fromEntries(response.headers));
			reply.end(response.body === null ? undefined : Buffer.from(await response.arrayBuffer()));
		} catch (error) {
			reply.writeHead(500, { "Content-Type": "text/plain" }).end(String(error));
		}
	};
}
