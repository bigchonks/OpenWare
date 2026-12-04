import type { Release } from "@openware/platform/release";
import { COMMIT_A } from "@openware/platform/testing";
import { describe, expect, it } from "vitest";
import { RELEASE_CACHE_MS, type ReleaseCache, remembered } from "../src/site-release.ts";

const release = (id: string): Release => ({
	id,
	environment: "production",
	created_at: "2026-11-06T00:00:00Z",
	commit: COMMIT_A,
	origin: "build",
	from: null,
	tools: [],
});

/** A lookup that counts its calls and answers what `current` holds, and a clock to move. */
function site() {
	const state = { calls: 0, current: release("r1") as Release | null, now: 1_000_000 };
	const cache: ReleaseCache = new Map();
	const lookup = async () => {
		state.calls += 1;
		return state.current;
	};
	return { state, cache, lookup, now: () => state.now };
}

describe("a remembered release", () => {
	it("is looked up once for each environment until it is 10 seconds old", async () => {
		const { state, cache, lookup, now } = site();
		const current = remembered(lookup, cache, now);
		expect((await current("production"))?.id).toBe("r1");
		state.current = release("r2");
		state.now += RELEASE_CACHE_MS - 1;
		expect((await current("production"))?.id).toBe("r1");
		expect(state.calls).toBe(1);

		expect((await current("staging"))?.id).toBe("r2");
		state.now += 1;
		expect((await current("production"))?.id).toBe("r2");
		expect(state.calls).toBe(3);
	});

	it("is shared by every request that uses the same cache", async () => {
		const { state, cache, lookup, now } = site();
		await remembered(lookup, cache, now)("production");
		await remembered(lookup, cache, now)("production");
		expect(state.calls).toBe(1);
	});

	it("is asked for again while there is none", async () => {
		const { state, cache, lookup, now } = site();
		state.current = null;
		const current = remembered(lookup, cache, now);
		expect(await current("production")).toBeNull();
		state.current = release("r1");
		expect((await current("production"))?.id).toBe("r1");
		expect(state.calls).toBe(2);
	});
});
