import type { Release } from "@openware/platform/release";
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
import type { Review } from "../src/reviews.ts";
import { ReleaseStore } from "../src/store.ts";
import { storeBuild } from "./helpers.ts";

let bucket: MemoryBucket;
let store: ReleaseStore;

async function stage(version: string, at: string, commit = COMMIT_A) {
	const build = await idOf(files(version));
	await storeBuild(store, { tool: "demo", build }, files(version), at);
	return (await publishStaging(store, commit, [toolEntry("demo", build, commit)], new Date(at)))
		.release;
}

/** Publishes a staging release of each tool at its version. */
async function stageTools(at: string, versions: Record<string, string>, commit = COMMIT_A) {
	const tools = [];
	for (const [tool, version] of Object.entries(versions)) {
		const buildFiles = files(`${tool} ${version}`);
		const build = await idOf(buildFiles);
		await storeBuild(store, { tool, build }, buildFiles, at);
		tools.push(toolEntry(tool, build, commit));
	}
	return (await publishStaging(store, commit, tools, new Date(at))).release;
}

const buildOf = async (tool: string, version: string) => idOf(files(`${tool} ${version}`));

const reviewOf = (tool: string, build: string, verdict: Review["verdict"]): Review => ({
	tool,
	build,
	verdict,
	severity: verdict === "passed" ? "none" : "high",
	findings: [],
	commit: COMMIT_A,
	from_commit: null,
	model: "test-model",
	note: "",
	reviewed_at: "2026-11-05T08:00:00.000Z",
});

async function review(tool: string, version: string, verdict: Review["verdict"]) {
	await store.saveReview(reviewOf(tool, await buildOf(tool, version), verdict));
}

const passAll = (release: Release) =>
	Promise.all(
		release.tools.map((tool) => store.saveReview(reviewOf(tool.id, tool.build, "passed"))),
	);

/** The build production serves for each tool, by tool id. */
async function productionBuilds(): Promise<Record<string, string>> {
	const tools = (await store.current("production"))?.tools ?? [];
	return Object.fromEntries(tools.map((tool) => [tool.id, tool.build]));
}

const nine = (day: number) => new Date(`2026-11-${String(day).padStart(2, "0")}T09:00:00Z`);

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
		await passAll(first);
		expect(await scheduledPromotion(store, new Date("2026-11-04T09:00:00Z"))).toBe(true);
		const second = await stage("v2", "2026-11-05T08:00:00Z", COMMIT_B);
		await passAll(second);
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
		await passAll(await stage("v2", "2026-11-05T09:00:30Z", COMMIT_B));
		const cron = new Date("2026-11-05T09:00:00Z");
		expect(await scheduledPromotion(store, cron, new Date("2026-11-05T09:00:40Z"))).toBe(true);

		await rollback(store, "production");
		expect((await store.current("production"))?.from).toBe(first.id);
	});

	it("does nothing without a staging release", async () => {
		expect(await scheduledPromotion(store, new Date("2026-11-05T09:00:00Z"))).toBe(false);
		expect(await store.current("production")).toBeNull();
		expect(await promote(store, nine(5), true)).toEqual({
			release: null,
			promoted: false,
			held: [],
		});
	});
});

describe("security reviews in a scheduled promotion", () => {
	it("takes a passed build, keeps production's build for a held one, and waits for a new tool", async () => {
		await stageTools("2026-11-04T08:00:00Z", { alpha: "v1", beta: "v1" });
		await promote(store, new Date("2026-11-04T08:30:00Z"), false);
		const staging = await stageTools("2026-11-05T08:00:00Z", {
			alpha: "v2",
			beta: "v2",
			gamma: "v1",
		});
		await review("alpha", "v2", "passed");
		await review("beta", "v2", "held");

		const outcome = await promote(store, nine(5), true);
		expect(outcome).toMatchObject({ promoted: true, held: ["beta", "gamma"] });
		expect(outcome.release).toMatchObject({
			environment: "production",
			origin: "promotion",
			from: staging.id,
			commit: staging.commit,
		});
		expect(await productionBuilds()).toEqual({
			alpha: await buildOf("alpha", "v2"),
			beta: await buildOf("beta", "v1"),
		});
		expect(await store.held()).toEqual(["beta", "gamma"]);
		expect(await store.lastPromoted()).toBe(staging.id);
	});

	it("takes each held tool once its review passes, until none is held", async () => {
		await stageTools("2026-11-04T08:00:00Z", { alpha: "v1", beta: "v1" });
		await promote(store, new Date("2026-11-04T08:30:00Z"), false);
		await stageTools("2026-11-05T08:00:00Z", { alpha: "v2", beta: "v2", gamma: "v1" });
		await review("alpha", "v2", "passed");
		await review("beta", "v2", "held");
		expect(await scheduledPromotion(store, nine(5))).toBe(true);
		const before = await store.currentId("production");

		expect(await scheduledPromotion(store, nine(6))).toBe(false);
		expect(await store.currentId("production")).toBe(before);
		expect(await store.held()).toEqual(["beta", "gamma"]);

		await review("gamma", "v1", "passed");
		expect(await scheduledPromotion(store, nine(7))).toBe(true);
		expect(await productionBuilds()).toEqual({
			alpha: await buildOf("alpha", "v2"),
			beta: await buildOf("beta", "v1"),
			gamma: await buildOf("gamma", "v1"),
		});
		expect(await store.held()).toEqual(["beta"]);

		await review("beta", "v2", "passed");
		expect(await scheduledPromotion(store, nine(8))).toBe(true);
		expect((await productionBuilds()).beta).toBe(await buildOf("beta", "v2"));
		expect(await store.held()).toEqual([]);
		expect(await scheduledPromotion(store, nine(9))).toBe(false);
	});

	it("keeps a rollback of the other tools when it later takes a held tool", async () => {
		await stageTools("2026-11-04T08:00:00Z", { alpha: "v1", beta: "v1" });
		await promote(store, new Date("2026-11-04T08:30:00Z"), false);
		await stageTools("2026-11-05T08:00:00Z", { alpha: "v2", beta: "v2" });
		await review("alpha", "v2", "passed");
		expect(await scheduledPromotion(store, nine(5))).toBe(true);
		expect((await productionBuilds()).alpha).toBe(await buildOf("alpha", "v2"));

		await rollback(store, "production");
		expect((await productionBuilds()).alpha).toBe(await buildOf("alpha", "v1"));
		await review("beta", "v2", "passed");
		expect(await scheduledPromotion(store, nine(6))).toBe(true);
		expect(await productionBuilds()).toEqual({
			alpha: await buildOf("alpha", "v1"),
			beta: await buildOf("beta", "v2"),
		});
		expect(await store.held()).toEqual([]);
	});

	it("makes no release while every new build waits, and promotes once a review passes", async () => {
		const staging = await stageTools("2026-11-05T08:00:00Z", { alpha: "v1" });
		expect(await promote(store, nine(5), true)).toEqual({
			release: null,
			promoted: false,
			held: ["alpha"],
		});
		expect(await store.current("production")).toBeNull();
		expect(await store.lastPromoted()).toBe(staging.id);

		await review("alpha", "v1", "held");
		expect(await scheduledPromotion(store, nine(6))).toBe(false);
		await review("alpha", "v1", "passed");
		expect(await scheduledPromotion(store, nine(7))).toBe(true);
		expect((await store.current("production"))?.tools).toEqual(staging.tools);
	});

	it("takes a changed entry whose build production serves, and drops tools staging left", async () => {
		await stageTools("2026-11-04T08:00:00Z", { alpha: "v1", beta: "v1" });
		await promote(store, new Date("2026-11-04T08:30:00Z"), false);
		const staging = await stageTools("2026-11-05T08:00:00Z", { alpha: "v1" }, COMMIT_B);
		expect(await scheduledPromotion(store, nine(5))).toBe(true);
		expect((await store.current("production"))?.tools).toEqual(staging.tools);
		expect(await store.held()).toEqual([]);
	});

	it("makes no release when nothing it may take changed, but remembers what it held", async () => {
		await stageTools("2026-11-04T08:00:00Z", { alpha: "v1" });
		await promote(store, new Date("2026-11-04T08:30:00Z"), false);
		const before = await store.currentId("production");
		const staging = await stageTools("2026-11-05T08:00:00Z", { alpha: "v2" });
		expect(await scheduledPromotion(store, nine(5))).toBe(false);
		expect(await store.currentId("production")).toBe(before);
		expect(await store.lastPromoted()).toBe(staging.id);
		expect(await store.held()).toEqual(["alpha"]);
	});

	it("takes the release that was reviewed when staging has moved on since", async () => {
		const reviewed = await stageTools("2026-11-05T08:00:00Z", { alpha: "v1", beta: "v1" });
		await stageTools("2026-11-05T08:20:00Z", { alpha: "v2", beta: "v1" });
		await stageTools("2026-11-05T08:40:00Z", { alpha: "v3", beta: "v2" });
		await review("alpha", "v1", "passed");
		await review("beta", "v1", "held");

		const outcome = await promote(store, nine(5), true);
		expect(outcome).toMatchObject({ promoted: true, held: ["beta"] });
		expect(outcome.release?.from).toBe(reviewed.id);
		expect(await productionBuilds()).toEqual({ alpha: await buildOf("alpha", "v1") });
		expect(await store.lastPromoted()).toBe(reviewed.id);

		await review("alpha", "v3", "passed");
		await review("beta", "v2", "passed");
		expect(await scheduledPromotion(store, nine(6))).toBe(true);
		expect(await productionBuilds()).toEqual({
			alpha: await buildOf("alpha", "v3"),
			beta: await buildOf("beta", "v2"),
		});
	});

	it("never goes back to a release from before the last promotion", async () => {
		const first = await stageTools("2026-11-05T08:00:00Z", { alpha: "v1" });
		await review("alpha", "v1", "passed");
		await stageTools("2026-11-05T08:20:00Z", { alpha: "v2" });
		await promote(store, new Date("2026-11-05T08:30:00Z"), false);
		await stageTools("2026-11-05T08:40:00Z", { alpha: "v3" });
		expect(await scheduledPromotion(store, nine(5))).toBe(false);
		expect((await store.current("production"))?.from).not.toBe(first.id);
		expect(await store.held()).toEqual(["alpha"]);
	});

	it("leaves the owner's promotion as it was: staging as it is, and nothing held", async () => {
		const staging = await stageTools("2026-11-05T08:00:00Z", { alpha: "v1", beta: "v1" });
		await review("alpha", "v1", "passed");
		await review("beta", "v1", "held");
		await scheduledPromotion(store, nine(5));
		expect(await store.held()).toEqual(["beta"]);

		const outcome = await promote(store, new Date("2026-11-05T10:00:00Z"), false);
		expect(outcome).toMatchObject({ promoted: true, held: [] });
		expect((await store.current("production"))?.tools).toEqual(staging.tools);
		expect(await store.held()).toEqual([]);
		expect(await scheduledPromotion(store, nine(6))).toBe(false);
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
