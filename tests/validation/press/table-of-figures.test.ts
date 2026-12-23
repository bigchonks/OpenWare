import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	makeChapters,
	makeLine,
	openFile,
	openFixture,
	place,
	placeAtEnd,
	random,
	rangeAt,
	selectText,
	textAt,
	word,
} from "./support.ts";
import {
	captionOf,
	codesOf,
	listedAfter,
	textsInStyle,
	withAdditions,
} from "./support-references.ts";

const STYLE = "Table of Figures";

/** Five chapters with the captions Figure 1 and Figure 2 below the first Normal paragraphs of two of them. */
function makeCaptions(values: ReturnType<typeof random>) {
	const book = makeChapters(values);
	const second = values.int(2, 4);
	const chapters = [values.int(1, second - 1), second] as const;
	const [one, two] = [word(values), word(values)];
	const [first, last] = chapters.map((chapter) => 4 * chapter - 1) as [number, number];
	const file = withAdditions(book, {
		[first]: { after: [captionOf("Figure", 1, ` ${one}`)] },
		[last]: { after: [captionOf("Figure", 2, ` ${two}`)] },
	});
	// The captions' own numbers in the body: the first moves the second one down.
	return { file, chapters, names: [one, two], captions: [first + 1, last + 2], last: 22 };
}

test("press.table-of-figures.insert", async () => {
	const made = makeCaptions(random("press.table-of-figures.insert"));
	const tool = await openFile(made.file);
	await placeAtEnd(tool, made.last);
	await tool.run("reference.table-of-figures");
	expect(listedAfter(tool, made.last)).toEqual(
		made.names.map((name, index) => ({
			style: STYLE,
			text: `Figure ${index + 1} ${name}\t${made.chapters[index]}`,
		})),
	);
	expect(codesOf(tool, "TOC")).toEqual(['TOC \\h \\z \\c "Figure"']);
	for (const [index, caption] of made.captions.entries()) {
		await place(tool, made.last + 1 + index, 2);
		const page = made.chapters[index];
		expect(await tool.run("edit.open-link")).toMatchObject({ paragraph: caption, page });
	}
});

test("press.table-of-figures.no-label", async () => {
	const made = makeCaptions(random("press.table-of-figures.no-label"));
	const tool = await openFile(made.file);
	await placeAtEnd(tool, made.last);
	const args = { includeLabel: false, showPageNumbers: false };
	await tool.run("reference.table-of-figures", args);
	expect(listedAfter(tool, made.last).map(({ text }) => text)).toEqual(made.names);
	expect(codesOf(tool, "TOC")).toEqual(['TOC \\n \\h \\z \\a "Figure"']);
});

test("press.table-of-figures.update", async () => {
	const values = random("press.table-of-figures.update");
	const made = makeCaptions(values);
	const [one = "", two = ""] = made.names;
	const [tall, lock] = [word(values), word(values)];
	const [first, second] = made.chapters;
	const tool = await openFile(made.file);
	await placeAtEnd(tool, made.last);
	await tool.run("reference.table-of-figures");
	const caption = made.captions[1] ?? 0;
	await place(tool, caption, rangeAt(tool, caption, two).start);
	await tool.run("text.type", { text: `${tall} ` });
	await placeAtEnd(tool, 19);
	await tool.run("reference.caption", { label: "Figure", text: ` ${lock}` });
	expect(textAt(tool, 20)).toBe(`Figure 3 ${lock}`);
	await tool.run("reference.update-figures", { what: "Update page numbers only" });
	const old = [`Figure 1 ${one}\t${first}`, `Figure 2 ${two}\t${second}`];
	expect(textsInStyle(tool, STYLE)).toEqual(old);
	await tool.run("reference.update-figures", { what: "Update entire table" });
	expect(textsInStyle(tool, STYLE)).toEqual([
		old[0],
		`Figure 2 ${tall} ${two}\t${second}`,
		`Figure 3 ${lock}\t5`,
	]);
});

test("press.table-of-figures.empty", async () => {
	const line = makeLine(random("press.table-of-figures.empty"));
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	expect(tool.state().disabled).toContain("reference.update-figures");
	await tool.run("reference.table-of-figures", { label: "Table" });
	expect(textAt(tool, 2)).toBe("No table of figures entries found.");
	expect(tool.state().disabled).not.toContain("reference.update-figures");
});

test("press.table-of-figures.settings", async () => {
	const tool = await openFixture("report.docx");
	// Update Table of Figures opens only in a document that has one.
	await placeAtEnd(tool, 11);
	await tool.run("reference.table-of-figures");
	await selectText(tool, 3, "quick");
	await expectSettings(tool, "press.table-of-figures");
	expect(await dialogSettings(tool, "reference.table-of-figures")).toMatchObject({
		label: "Figure",
		leader: ".......",
		formats: "From template",
	});
});
