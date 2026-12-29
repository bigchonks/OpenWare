import { MemoryBucket } from "@openware/platform/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fileSettings } from "../src/config.ts";
import { masterKey } from "../src/file-cipher.ts";
import { BucketStore, type ObjectStore, S3Store } from "../src/object-store.ts";
import { fileName, UserFiles, workSessionName } from "../src/user-files.ts";
import { S3Server } from "./s3-server.ts";

const server = new S3Server();
const bucket = new MemoryBucket();
const text = async (stream: ReadableStream | null) =>
	stream === null ? null : new Response(stream).text();
const stream = (contents: string) => new Blob([contents]).stream();

beforeAll(async () => {
	await server.start();
});
afterAll(() => server.stop());
beforeEach(() => {
	server.objects.clear();
	server.failures.length = 0;
	server.requests.length = 0;
	bucket.objects.clear();
});

const STORES: [string, () => ObjectStore, () => Map<string, unknown>][] = [
	["S3", () => new S3Store(server.settings), () => server.objects],
	["an R2 bucket", () => new BucketStore(bucket), () => bucket.objects],
];

describe.each(STORES)("files in %s", (_, make, objects) => {
	it("are written, read, replaced and deleted", async () => {
		const store = make();
		await store.put("users/a/1", stream("one"), 3);
		await store.put("users/a/1", stream("three"), 5);
		expect(await text(await store.get("users/a/1"))).toBe("three");
		await store.delete("users/a/1");
		await store.delete("users/a/1");
		expect(await store.get("users/a/1")).toBeNull();
	});

	it("of one account go all at once, and nobody else's", async () => {
		const files = new UserFiles(make(), await masterKey(new Uint8Array(32)));
		await files.put(fileName("a", "1"), new TextEncoder().encode("one"), 3);
		await files.put(workSessionName("a", "2"), new Uint8Array(0), 0);
		await files.put(fileName("ab", "3"), new TextEncoder().encode("other"), 5);
		await files.deleteAccount("a");
		await files.deleteAccount("a");
		expect([...objects().keys()]).toEqual(["users/ab/3"]);
		expect(await text(await files.get(fileName("ab", "3")))).toBe("other");
	});
});

describe("files in S3", () => {
	it("goes through every page of an account's files", async () => {
		for (let at = 0; at < 2300; at++) server.objects.set(`users/a/${at}`, Buffer.from("x"));
		await new S3Store(server.settings).deleteAll("users/a/");
		expect(server.objects.size).toBe(0);
		expect(server.requests.filter((request) => request.startsWith("POST"))).toHaveLength(3);
	});

	it("asks again when the storage fails in passing, and gives up after three times", async () => {
		const store = new S3Store(server.settings);
		server.objects.set("users/a/1", Buffer.from("one"));
		server.failures.push(503, 500);
		expect(await text(await store.get("users/a/1"))).toBe("one");
		server.failures.push(503, 503, 503);
		await expect(store.get("users/a/1")).rejects.toThrow("503");
	});

	it("sends a small file again when storing it fails in passing", async () => {
		const store = new S3Store(server.settings);
		server.failures.push(503, 500);
		await store.put("users/a/1", stream("one"), 3);
		expect(server.objects.get("users/a/1")?.toString()).toBe("one");
	});

	it("sends a large file on as it arrives, and says so when it was not stored", async () => {
		const store = new S3Store(server.settings);
		const size = 9 * 1024 * 1024;
		const large = () => new Blob([new Uint8Array(size)]).stream();
		await store.put("users/a/1", large(), size);
		expect(server.objects.get("users/a/1")).toHaveLength(size);
		server.failures.push(503);
		await expect(store.put("users/a/2", large(), size)).rejects.toThrow("503");
		expect(server.objects.has("users/a/2")).toBe(false);
	});

	it("does not take a missing bucket for a missing file", async () => {
		const store = new S3Store({ ...server.settings, bucket: "gone" });
		await expect(store.get("users/a/1")).rejects.toThrow("no bucket");
	});
});

describe("the settings of the user files", () => {
	const FILES_KEY = btoa("k".repeat(32));
	const FILES_BUCKET = { endpoint: "https://s3.example", region: "auto", bucket: "files" };
	const keys = { FILES_ACCESS_KEY: "a", FILES_SECRET_KEY: "s" };

	it("name the bucket, or leave the files in the local one", () => {
		expect(fileSettings({ FILES_KEY })).toEqual({ key: new Uint8Array(32).fill(107) });
		expect(fileSettings({ FILES_KEY, FILES_BUCKET, ...keys }).s3).toEqual({
			...FILES_BUCKET,
			accessKey: "a",
			secretKey: "s",
		});
	});

	it("are refused with a part missing", () => {
		expect(() => fileSettings({})).toThrow("FILES_KEY");
		expect(() => fileSettings({ FILES_KEY, FILES_BUCKET, FILES_ACCESS_KEY: "a" })).toThrow(
			"secretKey",
		);
	});
});
