import "fake-indexeddb/auto";
import { forceCloseDatabase } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearScratch, createScratch, listAllScratch } from "./scratch.ts";

const bytes = (...values: number[]) => new Uint8Array(values);

describe("createScratch", () => {
	it("reads back what was written and lists entries", async () => {
		const scratch = createScratch("reader");
		await scratch.write("docs/a.bin", bytes(1, 2, 3));
		expect(new Uint8Array((await scratch.read("docs/a.bin")) ?? new ArrayBuffer(0))).toEqual(
			bytes(1, 2, 3),
		);
		expect(await scratch.read("missing")).toBeNull();
		expect(await scratch.list()).toEqual([{ path: "docs/a.bin", size: 3 }]);
	});

	it("keeps each tool's files separate", async () => {
		await createScratch("one").write("same", bytes(1));
		expect(await createScratch("two").read("same")).toBeNull();
		expect(await createScratch("two").list()).toEqual([]);
	});

	it("enforces the quota, counting overwrites once", async () => {
		const scratch = createScratch("quota", 4);
		await scratch.write("a", bytes(1, 2, 3));
		await scratch.write("a", bytes(1, 2, 3, 4));
		await expect(scratch.write("b", bytes(1))).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
		expect(await scratch.usage()).toEqual({ used: 4, quota: 4 });
		expect(await scratch.read("b")).toBeNull();
	});

	it("refuses data larger than the quota before reading it", async () => {
		const scratch = createScratch("large", 4);
		const blob = new Blob([bytes(1, 2, 3, 4, 5)]);
		const read = vi.spyOn(blob, "arrayBuffer");
		await expect(scratch.write("a", blob)).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
		expect(read).not.toHaveBeenCalled();
		expect(await scratch.list()).toEqual([]);
	});

	it("limits the number of files, counting empty ones, but not replacing or deleting", async () => {
		const scratch = createScratch("counter", 100, 3);
		await scratch.write("a", bytes());
		await scratch.write("b", bytes());
		await scratch.write("c", bytes(1));
		await expect(scratch.write("d", bytes())).rejects.toMatchObject({
			code: "QUOTA_EXCEEDED",
			message: "Scratch storage holds at most 3 files",
		});
		expect(await scratch.read("d")).toBeNull();

		await scratch.write("a", bytes(1, 2));
		expect(await scratch.usage()).toEqual({ used: 3, quota: 100 });
		await scratch.delete("b");
		await scratch.write("d", bytes());
		expect((await scratch.list()).map((entry) => entry.path).sort()).toEqual(["a", "c", "d"]);
	});

	it("applies the file limit to concurrent writes", async () => {
		const scratch = createScratch("crowd", 100, 2);
		const results = await Promise.allSettled(
			[1, 2, 3, 4].map((n) => scratch.write(`f${n}`, bytes())),
		);
		expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(2);
		expect(await scratch.list()).toHaveLength(2);
	});

	it("frees space on delete", async () => {
		const scratch = createScratch("deleter", 2);
		await scratch.write("a", bytes(1, 2));
		await scratch.delete("a");
		await scratch.delete("a");
		await scratch.write("b", bytes(1, 2));
		expect(await scratch.list()).toEqual([{ path: "b", size: 2 }]);
	});

	it("applies the quota to concurrent writes", async () => {
		const scratch = createScratch("racer", 3);
		const results = await Promise.allSettled(
			[1, 2, 3, 4, 5].map((n) => scratch.write(`f${n}`, bytes(n))),
		);
		expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(3);
		expect((await scratch.usage()).used).toBe(3);
	});

	it("lists every tool's files and clears one tool", async () => {
		await createScratch("browse-a").write("x.pdf", bytes(1, 2));
		await createScratch("browse-b").write("y.pdf", bytes(1));
		const listed = (await listAllScratch()).filter((file) => file.tool.startsWith("browse-"));
		expect(listed).toEqual([
			{ tool: "browse-a", path: "x.pdf", size: 2 },
			{ tool: "browse-b", path: "y.pdf", size: 1 },
		]);
		await clearScratch("browse-a");
		expect(await createScratch("browse-a").list()).toEqual([]);
		expect(await createScratch("browse-b").list()).toHaveLength(1);
	});
});

describe("the storage connection", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	/** A fresh copy of the module, which holds the page's one connection, and what it opens. */
	async function freshScratch() {
		const opened: IDBDatabase[] = [];
		const open = indexedDB.open.bind(indexedDB);
		vi.spyOn(indexedDB, "open").mockImplementation((...args) => {
			const request = open(...args);
			request.addEventListener("success", () => opened.push(request.result));
			return request;
		});
		vi.resetModules();
		return { scratch: await import("./scratch.ts"), opened };
	}

	it("is opened again after the browser drops it", async () => {
		const { scratch, opened } = await freshScratch();
		const files = scratch.createScratch("dropped");
		await files.write("a", bytes(1));
		const [first] = opened;
		if (first === undefined) throw new Error("No connection was opened");
		// The library declares the parameter as the database class; it takes a connection.
		forceCloseDatabase(first as unknown as typeof IDBDatabase);

		expect(new Uint8Array((await files.read("a")) ?? new ArrayBuffer(0))).toEqual(bytes(1));
		await files.write("b", bytes(2));
		expect(await files.list()).toHaveLength(2);
		expect(opened).toHaveLength(2);
	});

	it("is opened again when a call finds it closed", async () => {
		const { scratch, opened } = await freshScratch();
		const files = scratch.createScratch("closed");
		await files.write("a", bytes(1));
		// Closed without an event, as a connection is that the page was not told about.
		opened[0]?.close();

		await files.write("b", bytes(2));
		expect((await files.list()).map((entry) => entry.path).sort()).toEqual(["a", "b"]);
		expect(opened).toHaveLength(2);
	});

	it("gives way when another tab clears the site's data, then starts empty", async () => {
		const { scratch } = await freshScratch();
		const files = scratch.createScratch("cleared");
		await files.write("a", bytes(1));

		const cleared = indexedDB.deleteDatabase("openware-scratch");
		await new Promise((resolve, reject) => {
			cleared.onsuccess = resolve;
			cleared.onerror = reject;
			cleared.onblocked = () => reject(new Error("The open connection blocked the delete"));
		});
		expect(await files.list()).toEqual([]);
		await files.write("b", bytes(2));
		expect(await scratch.listAllScratch()).toEqual([{ tool: "cleared", path: "b", size: 1 }]);
	});

	it("does not keep a failed open: the next call tries again", async () => {
		const { scratch } = await freshScratch();
		vi.mocked(indexedDB.open).mockImplementationOnce(() => {
			throw new DOMException("The operation is insecure.", "SecurityError");
		});
		await expect(scratch.listAllScratch()).rejects.toThrow("insecure");
		expect(Array.isArray(await scratch.listAllScratch())).toBe(true);
	});
});
