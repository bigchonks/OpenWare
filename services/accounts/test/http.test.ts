import { describe, expect, it } from "vitest";
import {
	contentLength,
	HttpError,
	readJson,
	readLimited,
	sessionCookie,
	sessionToken,
	stringField,
} from "../src/http.ts";

const withCookie = (cookie: string) =>
	new Request("https://app.example/api/me", { headers: { Cookie: cookie } });

describe("session cookie", () => {
	it("uses the __Host- prefix and the root path over HTTPS", () => {
		expect(sessionCookie("abc", 60, true)).toBe(
			"__Host-openware_session=abc; Path=/; HttpOnly; SameSite=Lax; Max-Age=60; Secure",
		);
		expect(sessionCookie(null, 0, false)).toBe(
			"openware_session=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0",
		);
	});

	it("over HTTPS ignores a cookie without the prefix, as a sibling subdomain could set", () => {
		expect(sessionToken(withCookie("openware_session=planted"), true)).toBeNull();
		expect(sessionToken(withCookie("theme=dark; __Host-openware_session=mine"), true)).toBe("mine");
	});

	it("trusts no session cookie when the request carries two", () => {
		const doubled = withCookie("openware_session=planted; openware_session=mine");
		expect(sessionToken(doubled, false)).toBeNull();
		expect(sessionToken(withCookie("openware_session=mine"), false)).toBe("mine");
	});
});

/** A body of `chunks` pieces of `size` bytes each, counting the pieces that were read. */
function streamed(chunks: number, size: number, headers: Record<string, string> = {}) {
	const sent = { chunks: 0 };
	const body = new ReadableStream<Uint8Array>(
		{
			pull(controller) {
				if (sent.chunks === chunks) return controller.close();
				sent.chunks += 1;
				controller.enqueue(new Uint8Array(size).fill(0x20));
			},
		},
		{ highWaterMark: 0 },
	);
	const init: RequestInit & { duplex: "half" } = {
		method: "POST",
		headers: { "Content-Type": "application/json", ...headers },
		body,
		duplex: "half",
	};
	return { request: new Request("https://app.example/api/telemetry", init), sent };
}

const refusal = () => new HttpError(413, "INVALID_REQUEST", "Too large");

describe("request bodies", () => {
	it("are read whole up to the limit, across pieces", async () => {
		const { request } = streamed(5, 20_000);
		const read = await readLimited(request, 100_000, refusal);
		expect(read.byteLength).toBe(100_000);
		expect(read.every((byte) => byte === 0x20)).toBe(true);

		const empty = new Request("https://app.example/api/files", { method: "POST" });
		expect((await readLimited(empty, 10, refusal)).byteLength).toBe(0);
	});

	it("stop being read once they pass the limit", async () => {
		const { request, sent } = streamed(100, 1000);
		await expect(readLimited(request, 2500, refusal)).rejects.toMatchObject({ status: 413 });
		expect(sent.chunks).toBe(3);
	});

	it("are refused unread when they declare more than the limit", async () => {
		const { request, sent } = streamed(1, 10, { "Content-Length": "2501" });
		await expect(readLimited(request, 2500, refusal)).rejects.toMatchObject({ status: 413 });
		expect(sent.chunks).toBe(0);
		expect(contentLength(request)).toBe(2501);
		expect(contentLength(streamed(1, 10, { "Content-Length": "1e3" }).request)).toBeNull();
		expect(contentLength(streamed(1, 10).request)).toBeNull();
	});

	it("as JSON are limited to 64 KB of bytes, without reading the rest", async () => {
		const { request, sent } = streamed(1000, 1024);
		await expect(readJson(request)).rejects.toMatchObject({ status: 413 });
		expect(sent.chunks).toBe(65);

		const padded = streamed(63, 1024);
		await expect(readJson(padded.request)).rejects.toMatchObject({ status: 400 });
		expect(padded.sent.chunks).toBe(63);
	});

	it("as JSON hold no NUL in a string field", () => {
		expect(stringField({ name: "Ada" }, "name")).toBe("Ada");
		expect(() => stringField({ name: "A\u0000" }, "name")).toThrow(HttpError);
		expect(() => stringField({ name: "" }, "name")).toThrow(HttpError);
	});
});
