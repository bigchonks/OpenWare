import { COMMIT_A, COMMIT_B, files, idOf, MemoryBucket, toolEntry } from "@suite/platform/testing";
import { beforeEach, describe, expect, it } from "vitest";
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
});
