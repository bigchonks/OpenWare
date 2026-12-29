// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { focusedPart, paneSizes, sizeRange } from "./state.ts";

let session: ReturnType<typeof createSession>;

beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
});

it("gives the slide editor the width of the hidden thumbnail pane", async () => {
	const before = paneSizes();
	await session.run("view.thumbnails", { on: false });
	expect(paneSizes().thumbnails).toBe(0);
	expect(paneSizes().editor).toBe(before.editor + before.thumbnails);
});

it("moves the focus to the slide editor when the part that has it is hidden", async () => {
	await session.run("view.previous-pane");
	expect(focusedPart()).toBe("thumbnails");
	await session.run("view.thumbnails");
	expect(focusedPart()).toBe("slide-editor");
	await session.run("view.slide-sorter");
	expect(focusedPart()).toBe("slide-sorter");
});

it("refuses sizes that a pane cannot have, and changes nothing", async () => {
	const before = paneSizes();
	const { most } = sizeRange("notes");
	for (const size of [1e300, -1, 0, most + 1, Number.NaN, "200", null, undefined]) {
		await expect(session.run("view.pane-size", { pane: "notes", size })).rejects.toThrow();
	}
	await expect(session.run("view.pane-size", { pane: "editor", size: 200 })).rejects.toThrow();
	expect(paneSizes()).toEqual(before);
});
