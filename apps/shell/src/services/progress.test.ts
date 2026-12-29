import { afterEach, expect, it, vi } from "vitest";
import { percentOf, readProgress } from "./progress.ts";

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
