import { afterEach, expect, it, vi } from "vitest";
import { percentOf, readProgress, stageOf, stages } from "./progress.ts";

afterEach(() => vi.unstubAllGlobals());

it.each([
	[0, 10, 0],
	[1, 1000, 1],
	[999, 1000, 99],
	[1000, 1000, 100],
	[0, 0, 0],
])("%d of %d is %d percent", (met, total, percent) => {
	expect(percentOf({ met, total })).toBe(percent);
});

it.each([
	["a page instead of an answer", () => new Response("<!doctype html>")],
	["a refusal", () => Response.json({}, { status: 503 })],
	["no projects", () => Response.json({})],
	["nothing counted yet", () => Response.json({ projects: { editor: { met: 0, total: 3 } } })],
	[
		"counts that make no sense",
		() => Response.json({ projects: { editor: { met: 9, total: 3 } } }),
	],
	[
		"no connection",
		() => {
			throw new TypeError("Failed to fetch");
		},
	],
])("knows no progress from %s", async (_, answer) => {
	vi.stubGlobal("fetch", async () => answer());
	expect(await readProgress("editor")).toBeNull();
	expect(await readProgress("constructor")).toBeNull();
});

it.each([
	[0, "Alpha"],
	[49.9, "Alpha"],
	[50, "Beta"],
	[89.9, "Beta"],
	[90, null],
	[100, null],
])("an app that is %d percent built is %s", (percent, stage) => {
	expect(stageOf({ met: percent * 10, total: 1000 })).toBe(stage);
});

it("knows the stage of every app with a plan, also of one that has nothing yet", async () => {
	expect(stages.of("editor")).toBeNull();
	const projects = {
		editor: { met: 0, total: 3 },
		slides: { met: 2, total: 3 },
		none: { met: 0, total: 0 },
	};
	vi.stubGlobal("fetch", async () => Response.json({ projects }));
	await stages.load();
	expect(["editor", "slides", "none", "other"].map(stages.of)).toEqual([
		"Alpha",
		"Beta",
		null,
		null,
	]);
});

it("asks again for the stages when there was no answer", async () => {
	vi.useFakeTimers();
	const answers = [
		Response.json({}, { status: 503 }),
		Response.json({ projects: { late: { met: 1, total: 9 } } }),
	];
	const ask = vi.fn(async () => answers.shift() ?? Response.json({}));
	vi.stubGlobal("fetch", ask);
	await stages.load();
	expect(stages.of("late")).toBeNull();
	await vi.advanceTimersByTimeAsync(5000);
	expect(stages.of("late")).toBe("Alpha");
	await vi.advanceTimersByTimeAsync(20_000);
	expect(ask).toHaveBeenCalledTimes(2);
	vi.useRealTimers();
});
