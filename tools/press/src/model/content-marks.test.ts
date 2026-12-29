import { beforeEach, expect, test } from "vitest";
import { createSession } from "../headless.ts";
import { bookmarkBrackets, shadedAreas } from "./content-marks.ts";
import { hidesMargins, pageCrop } from "./page-crop.ts";
import { shownLayout } from "./shown-layout.ts";

let session: Awaited<ReturnType<typeof createSession>>;

const run = (command: string, args = {}) => session.run(command, args);
const lines = () => shownLayout().pages.flatMap(({ body }) => body.lines);

beforeEach(async () => {
	session = await createSession();
	await run("file.options", { showBookmarks: false, fieldShading: "When selected" });
	await run("text.type", { text: "one two three\nlast" });
});

test("Brackets stand round the text of bookmarks once they show", async () => {
	await run("text.select", { paragraph: 1, start: 4, to: 1, end: 7 });
	await run("bookmark.add", { name: "middle" });
	expect(lines().flatMap(bookmarkBrackets)).toEqual([]);
	await run("file.options", { showBookmarks: true });
	const brackets = lines().map(bookmarkBrackets);
	expect(brackets.map((each) => each.map(({ side }) => side))).toEqual([["start", "end"], []]);
	const [start, end] = brackets[0] ?? [];
	expect(end?.left).toBeGreaterThan(start?.left ?? 0);
});

test("Fields are shaded while the cursor is in them, always or never", async () => {
	const shaded = () => lines().map((line) => shadedAreas(line).length);
	await run("text.place", { paragraph: 2, offset: 0 });
	await run("insert.page-number", { position: "current", design: "Number" });
	await run("text.place", { paragraph: 1, offset: 0 });
	expect(shaded()).toEqual([0, 0]);
	await run("text.place", { paragraph: 2, offset: 0 });
	expect(shaded()).toEqual([0, 1]);
	await run("file.options", { fieldShading: "Never" });
	expect(shaded()).toEqual([0, 0]);
	await run("text.place", { paragraph: 1, offset: 0 });
	await run("file.options", { fieldShading: "Always" });
	expect(shaded()).toEqual([0, 1]);
});

test("Pages leave their margins out without white space, but not in other views", async () => {
	const [page] = shownLayout().pages;
	if (page === undefined) throw new Error("There is no page.");
	expect(pageCrop(page)).toEqual({ above: 0, below: 0 });
	await run("file.options", { showWhiteSpace: false });
	expect(pageCrop(page)).toEqual({ above: page.top, below: page.height - page.bottom });
	await run("view.draft");
	expect(hidesMargins()).toBe(false);
	await run("file.options", { showWhiteSpace: true });
});
