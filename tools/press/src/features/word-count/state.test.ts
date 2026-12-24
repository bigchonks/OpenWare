import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const COUNT = "review.word-count";

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

test("An empty document has a page and nothing else", async () => {
	expect(await session.run(COUNT)).toEqual({
		...{ pages: 1, words: 0, characters: 0, charactersWithSpaces: 0 },
		...{ paragraphs: 0, lines: 0 },
	});
	expect(session.state().wordCount).toBe("0 words");
});

test("Counts the document, its cells among it, then what is selected", async () => {
	await session.run("text.type", { text: "One two\n\nthree" });
	await session.run("table.insert", { columns: 2, rows: 1 });
	await session.run("text.type", { text: "four" });
	expect(await session.run(COUNT)).toEqual({
		...{ pages: 1, words: 4, characters: 15, charactersWithSpaces: 16 },
		...{ paragraphs: 3, lines: 3 },
	});
	await session.run("text.select", { paragraph: 1, start: 4, to: 3, end: 2 });
	expect(await session.run(COUNT)).toMatchObject({ words: 2, characters: 5, paragraphs: 2 });
	expect(session.state().wordCount).toBe("2 of 4 words");
});

test("One word reads as one, and an undone edit counts as before", async () => {
	await session.run("text.type", { text: "Alone" });
	expect(session.state().wordCount).toBe("1 word");
	await session.run("edit.undo");
	expect(session.state().wordCount).toBe("0 words");
});

test("Selecting the mark of a paragraph alone selects no word", async () => {
	await session.run("text.type", { text: "One\ntwo" });
	await session.run("text.select", { paragraph: 1, start: 3, to: 2, end: 0 });
	expect(await session.run(COUNT)).toMatchObject({ pages: 1, words: 0, lines: 0 });
	expect(session.state().wordCount).toBe("0 of 2 words");
});

test("The last choice of what counts is kept, and a wrong one changes nothing", async () => {
	const shown = () => session.run("dialog.settings", { command: COUNT });
	await session.run(COUNT, { includeNotes: false });
	await session.run(COUNT);
	expect(await shown()).toEqual({ includeNotes: false });
	await expect(session.run(COUNT, { includeNotes: 9e99 })).rejects.toThrow("includeNotes");
	expect(await shown()).toEqual({ includeNotes: false });
});
