import { expect, it, vi } from "vitest";
import { countProgress, progressFrom } from "../src/progress.ts";
import { serveSite } from "../src/site-handler.ts";
import { CONFIGS } from "./helpers.ts";

const criteria = (...met: boolean[]) => ({ criteria: met.map((each) => ({ id: "x", met: each })) });
const SPEC = {
	projects: {
		editor: { features: [criteria(true, true), criteria(false)] },
		empty: { features: [] },
		odd: { features: "none" },
	},
};
const COUNTED = { projects: { editor: { met: 2, total: 3 } } };

it("counts the criteria of every project that has some", () => {
	expect(countProgress(SPEC)).toEqual(COUNTED);
	expect(() => countProgress({})).toThrow("lists no projects");
});

it("asks the coordinator every five minutes and keeps its last answer while it is away", async () => {
	let time = 0;
	const ask = vi.fn(async () => Response.json(SPEC));
	const progress = progressFrom("https://coordinator.example/v1/spec", ask, () => time);
	expect(await progress()).toEqual(COUNTED);
	time = 299_000;
	await progress();
	expect(ask).toHaveBeenCalledTimes(1);
	ask.mockResolvedValue(new Response(null, { status: 502 }));
	time = 301_000;
	expect(await progress()).toEqual(COUNTED);
	expect(ask).toHaveBeenCalledTimes(2);
});

it("is served to the shell, and says so when it is not known", async () => {
	const answer = (progress?: () => Promise<typeof COUNTED>) =>
		serveSite(new Request("http://app.localhost:4173/releases/progress.json"), {
			source: {} as never,
			configs: CONFIGS,
			assets: async () => new Response("<!doctype html>"),
			...(progress === undefined ? {} : { progress }),
		});
	const known = await answer(async () => COUNTED);
	expect([known.status, await known.json()]).toEqual([200, COUNTED]);
	expect(known.headers.get("Cache-Control")).toBe("public, max-age=300");
	expect((await answer()).status).toBe(404);
	const failed = await answer(async () => Promise.reject(new Error("away")));
	expect(failed.status).toBe(503);
});
