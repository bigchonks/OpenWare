import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { shownHeadings } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

/** Types a line for each of some texts, in the style of the level each is given with, or Normal. */
async function write(...lines: readonly (readonly [string, number?])[]): Promise<void> {
	for (const [at, [text, level]] of lines.entries()) {
		if (at > 0) await session.run("text.type", { text: "\n" });
		const style = level === undefined ? "Normal" : `Heading ${level}`;
		await session.run("style.apply", { style });
		await session.run("text.type", { text });
	}
}

const headings = () =>
	session.state().navigation.headings.map(({ text, level }) => `${level} ${text}`);

/** The body, each paragraph as its text and a table as the word. */
const body = () =>
	session
		.state()
		.body.map((block) =>
			block.kind === "table" ? "table" : block.runs.map((run) => run.text).join(""),
		);

const shown = () => shownHeadings().map(({ text }) => text);

const cursor = () => session.state().selection.cursor;

beforeEach(async () => {
	session = await createSession();
	await write(["A", 1], ["a"], ["B", 2], ["b"], ["C", 3], ["D", 1], ["d"]);
});

test("The pane opens on the tab used last, and another tab shows it", async () => {
	const pane = () => session.state().navigation;
	expect(pane()).toMatchObject({ shown: false, tab: "headings" });
	await session.run("view.navigation-pane", { tab: "pages" });
	expect(pane()).toMatchObject({ shown: true, tab: "pages" });
	await session.run("view.navigation-pane", { tab: "headings" });
	expect(pane()).toMatchObject({ shown: true, tab: "headings" });
	await session.run("view.navigation-pane");
	expect(pane()).toMatchObject({ shown: false, tab: "headings" });
	await session.run("edit.find-pane");
	expect(session.state().search.open).toBe(true);
	await session.run("edit.search", { text: "a" });
	expect(session.state().search.results).toHaveLength(2);
	await session.run("view.navigation-pane", { on: false });
	expect(pane()).toMatchObject({ shown: false, tab: "results" });
	expect(session.state().search).toEqual({ open: false, results: [] });
});

test("Collapsing hides the headings below one and changes no document", async () => {
	const { undo } = session.state();
	await session.run("view.navigation-expand", { heading: 2 });
	expect(shown()).toEqual(["A", "B", "D"]);
	await session.run("view.navigation-expand", { heading: 1, on: false });
	expect(shown()).toEqual(["A", "D"]);
	await session.run("view.navigation-expand", { heading: 1 });
	expect(shown()).toEqual(["A", "B", "D"]);
	await session.run("view.navigation-levels", { level: "all" });
	expect(shown()).toEqual(["A", "B", "C", "D"]);
	await session.run("view.navigation-levels", { level: 2 });
	expect(shown()).toEqual(["A", "B", "D"]);
	await session.run("view.navigation-levels", { level: 1 });
	expect(shown()).toEqual(["A", "D"]);
	expect(session.state().undo).toEqual(undo);
	await expect(session.run("view.navigation-levels", { level: 10 })).rejects.toThrow("1 to 9");
});

test("A heading moves down past another and after the last one", async () => {
	await session.run("outline.move-heading", { heading: 2, to: 4, where: "after" });
	expect(body()).toEqual(["A", "a", "D", "d", "B", "b", "C"]);
	expect(cursor()).toEqual({ in: null, paragraph: 5, offset: 0 });
	await session.run("outline.move-heading", { heading: 1, to: 2, where: "after" });
	expect(body()).toEqual(["D", "d", "B", "b", "C", "A", "a"]);
});

test("Dropping a heading on its own part or where it is changes nothing", async () => {
	const { undo } = session.state();
	await session.run("outline.move-heading", { heading: 1, to: 2 });
	await session.run("outline.move-heading", { heading: 1, to: 4 });
	await session.run("outline.move-heading", { heading: 2, to: 1, where: "after" });
	expect(session.state().undo).toEqual(undo);
	await expect(session.run("outline.move-heading", { heading: 1, to: 5 })).rejects.toThrow(
		"There is no heading 5.",
	);
});

test("A document goes on ending in a paragraph as its last heading goes", async () => {
	await session.run("text.place", { paragraph: 7, offset: 1 });
	await session.run("text.type", { text: "\n" });
	await session.run("text.place", { paragraph: 2 });
	await session.run("table.insert", { columns: 2, rows: 1 });
	await session.run("outline.move-heading", { heading: 4, to: 1 });
	expect(body().at(-1)).toBe("C");
	for (let left = 4; left > 0; left -= 1) {
		await session.run("outline.delete-heading", { heading: 1 }).catch(() => undefined);
	}
	expect(body()).toEqual([""]);
	expect(cursor()).toEqual({ in: null, paragraph: 1, offset: 0 });
	await session.run("edit.undo");
	expect(headings()).toContain("1 A");
});

test("New headings go before one, after all under it, and a level below it", async () => {
	await session.run("outline.new-heading", { heading: 2, where: "before" });
	await session.run("text.type", { text: "X" });
	await session.run("outline.new-heading", { heading: 3, where: "after" });
	await session.run("text.type", { text: "Y" });
	await session.run("outline.new-heading", { heading: 6, where: "sub" });
	await session.run("text.type", { text: "Z" });
	expect(headings()).toEqual(["1 A", "2 X", "2 B", "3 C", "2 Y", "1 D", "2 Z"]);
	expect(session.state().undo.slice(0, 2)).toEqual(["Typing", "New Subheading"]);
});

test("No heading goes above level 1 or below level 9", async () => {
	for (let level = 0; level < 9; level += 1) {
		await session.run("outline.demote-heading", { heading: 1 });
	}
	expect(headings()).toEqual(["7 A", "8 B", "9 C", "1 D"]);
	await session.run("outline.promote-heading", { heading: 4 });
	expect(headings()).toEqual(["7 A", "8 B", "9 C", "1 D"]);
	expect(session.state().undo.slice(0, 7)).toEqual([...Array(6).fill("Demote"), "Typing"]);
});

test("Deleting while changes are tracked leaves the text as deleted", async () => {
	await session.run("tracking.mode", { mode: "Reviewing" });
	await session.run("outline.delete-heading", { heading: 2 });
	expect(body()).toHaveLength(7);
	await session.run("tracking.accept-all");
	expect(body()).toEqual(["A", "a", "D", "d"]);
});

test("Viewing goes to headings and changes none", async () => {
	await session.run("tracking.mode", { mode: "Viewing" });
	const before = body();
	await session.run("outline.delete-heading", { heading: 1 });
	await session.run("outline.demote-heading", { heading: 1 });
	expect(body()).toEqual(before);
	await session.run("outline.go-to-heading", { heading: 3 });
	expect(cursor()).toEqual({ in: null, paragraph: 5, offset: 0 });
});
