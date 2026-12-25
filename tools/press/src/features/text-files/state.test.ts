import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

async function open(name: string, content: string): Promise<void> {
	await session.open([{ name, bytes: new TextEncoder().encode(content) }]);
}

async function saved(format?: string): Promise<string> {
	const { bytes } = await session.save(format === undefined ? {} : { format });
	return new TextDecoder().decode(bytes);
}

/** The body's paragraphs: the style, the label and the text of each. */
function paragraphs() {
	return session.state().body.flatMap((block) => {
		if (block.kind === "table") return [];
		const text = block.runs.map((run) => run.text).join("");
		return [[block.style, block.list?.label ?? "", text]];
	});
}

const NOTES = [
	...[
		"# Plan",
		"",
		"Some **bold**, *italic* and ~~old~~ text with a [link](https://a.example/).",
		"",
	],
	...["- One", "    1. First", "    2. Second", "- Two", "", "> Said\\", "> twice", "", "---", ""],
	...[
		"| Region | Q1 |",
		"| --- | --- |",
		"| North \\| South | **10** |",
		"",
		"3\\. is no item in 2024-05",
		"",
		"2024-05 is no list",
		"",
	],
].join("\n");

test("Writes a Markdown file as it was read", async () => {
	await open("NOTES.MD", NOTES);
	expect(session.state().problem).toBeNull();
	expect(paragraphs().map(([style]) => style)).toEqual([
		...["Heading 1", "Normal", "List Paragraph", "List Paragraph", "List Paragraph"],
		...["List Paragraph", "Quote", "Normal", "Normal", "Normal"],
	]);
	expect(session.state().links).toMatchObject([{ address: "https://a.example/", paragraph: 2 }]);
	expect(await saved()).toBe(NOTES);
});

test("Numbers each list of a Markdown file from its own first number", async () => {
	await open("a.md", "3. a\n4. b\n\ntext\n\n1. c\n   - d\n   - e\n2. f\n");
	const labels = paragraphs().map(([, label]) => label);
	expect(labels).toEqual(["3.", "4.", "", "1.", "o", "o", "2."]);
});

test("Keeps HTML as text and code as it is", async () => {
	await open("a.md", "<b>x</b>\n\n```\n*a*\n  b\n```\n");
	expect(paragraphs()).toEqual([
		["Normal", "", "<b>x</b>"],
		["Normal", "", "*a*\v  b"],
	]);
});

test("Gives a paragraph after a table and in an empty file", async () => {
	await open("a.md", "|a|\n|-|\n\n|b|\n|-|");
	expect(session.state().body.map(({ kind }) => kind)).toEqual([
		...["table", "paragraph", "table", "paragraph"],
	]);
	for (const name of ["a.md", "a.txt"]) {
		await open(name, "");
		expect(paragraphs()).toEqual([["Normal", "", ""]]);
	}
});

test("Reads any line ending of a plain text and writes CR and LF, keeping tabs", async () => {
	await open("a.txt", "# a\r\n\tb\rc\n\nd\n");
	expect(paragraphs().map(([, , text]) => text)).toEqual(["# a", "\tb", "c", "", "d"]);
	expect(await saved()).toBe("# a\r\n\tb\r\nc\r\n\r\nd\r\n");
});

test("Writes labels, line breaks and tables as plain text", async () => {
	await open("a.md", "1. a\\\n   b\n\n| c | d |\n| - | - |\n| e | f |\n");
	expect(await saved("txt")).toBe("1.\ta\r\nb\r\nc\td\r\ne\tf\r\n\r\n");
	expect(session.state().document.name).toBe("a.txt");
});

test("Opens an ordinary document again after a text file", async () => {
	await open("a.txt", "a");
	const file = await session.save({ format: "docx" });
	expect(file.name).toBe("a.docx");
	await session.open([file]);
	expect(paragraphs()).toEqual([["Normal", "", "a"]]);
});
