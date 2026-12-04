import {
	COMMIT_A,
	COMMIT_B,
	files,
	idOf,
	MemoryBucket,
	toolEntry,
} from "@openware/platform/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isDue, promote, publishStaging, rollback, scheduledPromotion } from "../src/operations.ts";
import { ReleaseStore } from "../src/store.ts";

let bucket: MemoryBucket;
let store: ReleaseStore;

async function stage(version: string, at: string, commit = COMMIT_A) {
	const build = await idOf(files(version));
	await store.putBuild("demo", build, files(version), { created_at: at, files: [] });
	return (await publishStaging(store, commit, [toolEntry("demo", build, commit)], new Date(at)))
		.release;
}

beforeEach(() => {
	bucket = new MemoryBucket();
	store = new ReleaseStore(bucket);
});

describe("scheduled promotion", () => {
	it("is due only in the owner's hours", () => {
		const schedule = { enabled: true, hours_utc: [9] };
		expect(isDue(schedule, new Date("2026-11-05T09:00:00Z"))).toBe(true);
		expect(isDue(schedule, new Date("2026-11-05T10:00:00Z"))).toBe(false);
		expect(isDue({ ...schedule, enabled: false }, new Date("2026-11-05T09:00:00Z"))).toBe(false);
	});

	it("promotes once per staging release, and holds a rollback until staging changes", async () => {
		const first = await stage("v1", "2026-11-04T12:00:00Z");
		expect(await scheduledPromotion(store, new Date("2026-11-04T09:00:00Z"))).toBe(true);
		const second = await stage("v2", "2026-11-05T08:00:00Z", COMMIT_B);
		expect(await scheduledPromotion(store, new Date("2026-11-05T08:00:00Z"))).toBe(false);
		expect(await scheduledPromotion(store, new Date("2026-11-05T09:00:00Z"))).toBe(true);
		expect((await store.current("production"))?.from).toBe(second.id);

		await rollback(store, "production");
		expect((await store.current("production"))?.from).toBe(first.id);
		expect(await scheduledPromotion(store, new Date("2026-11-06T09:00:00Z"))).toBe(false);
		expect((await store.current("production"))?.from).toBe(first.id);

		expect((await promote(store, new Date("2026-11-06T10:00:00Z"), false)).promoted).toBe(true);
		expect((await store.current("production"))?.from).toBe(second.id);
	});

	it("rolls back past a scheduled promotion that runs after an owner's promotion", async () => {
		const first = await stage("v1", "2026-11-05T09:00:10Z");
		await promote(store, new Date("2026-11-05T09:00:20Z"), false);
		await stage("v2", "2026-11-05T09:00:30Z", COMMIT_B);
		const cron = new Date("2026-11-05T09:00:00Z");
		expect(await scheduledPromotion(store, cron, new Date("2026-11-05T09:00:40Z"))).toBe(true);

		await rollback(store, "production");
		expect((await store.current("production"))?.from).toBe(first.id);
	});

	it("does nothing without a staging release", async () => {
		expect(await scheduledPromotion(store, new Date("2026-11-05T09:00:00Z"))).toBe(false);
		expect(await store.current("production")).toBeNull();
	});
});

describe("history", () => {
	it("lists every release in creation order across listing pages", async () => {
		bucket.pageSize = 2;
		for (const [index, hour] of ["01", "02", "03", "04", "05"].entries()) {
			await stage(`v${index}`, `2026-11-05T${hour}:00:00Z`);
		}
		const history = await store.history("staging");
		expect(history).toHaveLength(5);
		expect([...history].sort()).toEqual(history);
		expect(await store.currentId("staging")).toBe(history.at(-1));
	});

	it("lists the releases made from a time on, across listing pages", async () => {
		bucket.pageSize = 2;
		const ids: string[] = [];
		for (const [index, hour] of ["01", "02", "03", "04", "05"].entries())
			ids.push((await stage(`v${index}`, `2026-11-05T${hour}:00:00Z`)).id);
		expect(await store.history("staging", new Date("2026-11-05T02:00:00Z"))).toEqual(ids.slice(1));
		expect(await store.history("staging", new Date("2026-11-05T02:00:01Z"))).toEqual(ids.slice(2));
		expect(await store.history("staging", new Date("2026-11-06T00:00:00Z"))).toEqual([]);
		expect(await store.history("production", new Date("2026-11-05T00:00:00Z"))).toEqual([]);
	});
});

describe("a long history", () => {
	/** One release a day for `days` days, the last on 5 November 2026. Returns their ids. */
	async function daily(days: number): Promise<string[]> {
		const ids: string[] = [];
		const last = Date.parse("2026-11-05T08:00:00Z");
		for (let day = days - 1; day >= 0; day--) {
			const at = new Date(last - day * 86_400_000).toISOString();
			ids.push((await stage(`day ${day}`, at)).id);
		}
		return ids;
	}
	const NOW = new Date("2026-11-05T12:00:00Z");
	const listings = (list: { mock: { calls: [{ startAfter?: string }][] } }) =>
		list.mock.calls.map(([options]) => (options.startAfter === undefined ? "all" : "recent"));

	it("gives its newest releases from a listing of the last weeks alone", async () => {
		const ids = await daily(40);
		const list = vi.spyOn(bucket, "list");
		expect(await store.latest("staging", 20, NOW)).toEqual(ids.slice(-20).reverse());
		expect(listings(list)).toEqual(["recent"]);
	});

	it("gives older releases too when the last weeks hold too few", async () => {
		const old = await stage("old", "2026-01-01T08:00:00Z");
		const ids = [old.id, ...(await daily(3))];
		const list = vi.spyOn(bucket, "list");
		expect(await store.latest("staging", 20, NOW)).toEqual([...ids].reverse());
		expect(listings(list)).toEqual(["recent", "all"]);
		expect(await store.latest("staging", 2, NOW)).toEqual(ids.slice(-2).reverse());
		expect(await store.latest("production", 20, NOW)).toEqual([]);
	});

	it("rolls back one step without listing all of it", async () => {
		const ids = await daily(40);
		const list = vi.spyOn(bucket, "list");
		expect((await rollback(store, "staging")).id).toBe(ids.at(-2));
		expect(listings(list)).toEqual(["recent"]);
	});

	it("rolls back to a release made long before the current one", async () => {
		const old = await stage("old", "2026-01-01T08:00:00Z");
		await stage("new", "2026-11-05T08:00:00Z", COMMIT_B);
		expect((await rollback(store, "staging")).id).toBe(old.id);
		expect(await store.currentId("staging")).toBe(old.id);
		await expect(rollback(store, "staging")).rejects.toThrow("No earlier staging release");
	});

	it("rolls back to a named release without listing any of it", async () => {
		const [first, second] = await daily(2);
		const list = vi.spyOn(bucket, "list");
		expect((await rollback(store, "staging", first)).id).toBe(first);
		expect(list).not.toHaveBeenCalled();
		await expect(rollback(store, "staging", first)).rejects.toThrow("is already current");
		await expect(rollback(store, "staging", "20260101T000000Z-00000000")).rejects.toThrow(
			"No earlier staging release to roll back to",
		);
		await expect(rollback(store, "production")).rejects.toThrow("No earlier production release");
		expect(await store.currentId("staging")).toBe(first);
		expect((await rollback(store, "staging", second)).id).toBe(second);
	});
});
