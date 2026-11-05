import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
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
