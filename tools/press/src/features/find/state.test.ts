import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

async function type(text: string): Promise<void> {
	await session.run("text.type", { text });
}

function texts(): string[] {
	return session
		.state()
		.body.flatMap((block) =>
			block.kind === "paragraph" ? [block.runs.map((run) => run.text).join("")] : [],
		);
}

function selected() {
	return session.state().selection.ranges[0];
}

test("Replaces paragraph marks and puts them back, however many", async () => {
	await type("one\ntwo\nthree\nfour");
	expect(await session.run("edit.replace-all", { findWhat: "^p", replaceWith: ", " })).toBe(3);
	expect(texts()).toEqual(["one, two, three, four"]);
	expect(await session.run("edit.replace-all", { findWhat: ", ", replaceWith: "^p" })).toBe(3);
	expect(texts()).toEqual(["one", "two", "three", "four"]);
	expect(session.state().undo).toEqual(["Replace All", "Replace All", "Typing"]);
	await session.run("edit.undo");
	expect(texts()).toEqual(["one, two, three, four"]);
});

test("Replaces matches that share paragraphs, keeping what stands between them", async () => {
	await type("a1\n2b1\n2c 1");
	expect(await session.run("edit.replace-all", { findWhat: "1^p2", replaceWith: "x^py" })).toBe(2);
	expect(texts()).toEqual(["ax", "ybx", "yc 1"]);
	const { cursor } = session.state().selection;
	expect(cursor).toEqual({ in: null, paragraph: 3, offset: 4 });
});

test("Replaces text in the selected cells alone", async () => {
	await session.run("table.insert", { columns: 2, rows: 2 });
	for (const column of [1, 2]) {
		await session.run("text.place", { in: { table: 1, row: 1, column } });
		await type("red red");
	}
	await session.run("text.place", { in: { table: 1, row: 1, column: 2 } });
	await session.run("table.select", { unit: "cell" });
	const args = { findWhat: "red", replaceWith: "blue" };
	await expect(session.run("edit.replace-all", args)).rejects.toThrow("rest of the document");
	expect(session.state().problem).toBeNull();
	expect(await session.run("edit.replace-all", { ...args, rest: false })).toBe(2);
	const [table] = session.state().body;
	const cells = table?.kind === "table" ? (table.rows[0]?.cells ?? []) : [];
	const shown = cells.map(({ blocks: [block] }) =>
		block?.kind === "paragraph" ? block.runs.map((run) => run.text).join("") : "",
	);
	expect(shown).toEqual(["red red", "blue blue"]);
});

test("The selection keeps its text while others before it change", async () => {
	await type("cat dog cat bird");
	await session.run("text.select", { paragraph: 1, start: 12, end: 16 });
	await session.run("edit.replace-all", { findWhat: "cat", replaceWith: "horse", rest: true });
	expect(session.state().selection.text).toBe("bird");
});

test("Replace leaves the cursor after the last replacement and does not find it again", async () => {
	await type("an ant");
	await session.run("text.place", {});
	await session.run("edit.find", { findWhat: "ant" });
	await session.run("edit.replace", { findWhat: "ant", replaceWith: "giant" });
	expect(texts()).toEqual(["an giant"]);
	expect(selected()).toMatchObject({ start: 8, end: 8 });
	await session.run("edit.find-again");
	expect(selected()).toMatchObject({ start: 5, end: 8 });
});

test("The pane searches for the selected text, follows edits and goes round", async () => {
	expect(session.state().disabled).toEqual(
		expect.arrayContaining(["edit.search-next", "edit.search-previous", "edit.find-again"]),
	);
	await type("up^ down up^");
	await session.run("text.select", { paragraph: 1, start: 0, end: 3 });
	await session.run("edit.find-pane");
	expect(session.state().search).toMatchObject({
		open: true,
		results: [{ start: 0 }, { start: 9 }],
	});
	expect(selected()).toMatchObject({ start: 0, end: 3 });
	await session.run("edit.search-previous");
	expect(selected()).toMatchObject({ start: 9, end: 12 });
	await type("over");
	expect(session.state().search.results).toHaveLength(1);
	expect(await session.run("edit.search", { text: "" })).toBe(0);
	expect(session.state().search.results).toEqual([]);
});

test("Viewing finds text and replaces none", async () => {
	await type("one");
	await session.run("text.place", {});
	await session.run("tracking.mode", { mode: "Viewing" });
	expect(session.state().disabled).toEqual(
		expect.arrayContaining(["edit.replace", "edit.replace-all"]),
	);
	await session.run("edit.replace-all", { findWhat: "one", replaceWith: "two" });
	expect(texts()).toEqual(["one"]);
	await session.run("edit.find", { findWhat: "ONE" });
	expect(session.state().selection.text).toBe("one");
});
