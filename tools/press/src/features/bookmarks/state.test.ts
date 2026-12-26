import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

const run = (command: string, args = {}) => session.run(command, args);
const select = (start: number, end: number) =>
	run("text.select", { paragraph: 1, start, to: 1, end });
const marked = () =>
	session.state().bookmarks.map(({ name, start, end }) => ({ name, start, end }));

beforeEach(async () => {
	session = await createSession();
	await run("text.type", { text: "one two three" });
	await select(4, 7);
	await run("bookmark.add", { name: "Two" });
});

test("A name in use moves, also to a place without text, and Undo takes it back", async () => {
	await select(13, 13);
	await run("bookmark.add", { name: "TWO" });
	expect(marked()).toEqual([{ name: "TWO", start: 13, end: 13 }]);
	await run("edit.undo");
	expect(marked()).toEqual([{ name: "Two", start: 4, end: 7 }]);
});

test("A bookmark goes with the last of its text and comes back with Undo", async () => {
	await select(4, 6);
	await run("text.delete");
	expect(marked()).toEqual([{ name: "Two", start: 4, end: 5 }]);
	await select(4, 5);
	await run("text.delete");
	expect(marked()).toEqual([]);
	await run("edit.undo");
	expect(marked()).toEqual([{ name: "Two", start: 4, end: 5 }]);
});

test("A bookmark on a place stays when the text beside it is deleted", async () => {
	await select(3, 3);
	await run("bookmark.add", { name: "Here" });
	await select(0, 3);
	await run("text.delete");
	expect(marked()).toContainEqual({ name: "Here", start: 0, end: 0 });
});

test("A bookmark follows text that is cut and pasted", async () => {
	await select(3, 7);
	await run("edit.cut");
	expect(marked()).toEqual([]);
	await select(0, 0);
	await run("edit.paste");
	const [bookmark] = marked();
	await run("bookmark.go-to", { name: "two" });
	expect(bookmark?.name).toBe("Two");
	expect(session.state().selection.text).toBe("two");
});

test("Only text names a bookmark, and nothing changes otherwise", async () => {
	const steps = session.state().undo.length;
	for (const name of [undefined, 7, null, "", "x".repeat(41), "x".repeat(1_000_000)]) {
		await expect(run("bookmark.add", { name })).rejects.toThrow();
		await expect(run("bookmark.go-to", { name })).rejects.toThrow();
		await expect(run("bookmark.delete", { name })).rejects.toThrow();
	}
	await expect(run("bookmark.list", { sortBy: "Size" })).rejects.toThrow();
	expect(session.state().undo).toHaveLength(steps);
});

test("Hidden bookmarks are listed when they are asked for", async () => {
	await run("edit.copy-link-to-location");
	expect(await run("bookmark.list")).toEqual(["Two"]);
	expect(await run("bookmark.list", { hidden: true })).toHaveLength(2);
});

test("While Viewing a bookmark can be gone to and not changed", async () => {
	await run("tracking.mode", { mode: "Viewing" });
	const { disabled } = session.state();
	expect(disabled).toEqual(expect.arrayContaining(["bookmark.add", "bookmark.delete"]));
	expect(disabled).not.toContain("bookmark.go-to");
});

test("A bookmark follows text that is dragged elsewhere", async () => {
	await select(4, 7);
	await run("text.drag", { paragraph: 1, offset: 0 });
	await run("bookmark.go-to", { name: "Two" });
	expect(marked()).toHaveLength(1);
	expect(session.state().selection).toMatchObject({ text: "two", ranges: [{ start: 0 }] });
});
