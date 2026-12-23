import { expect, test } from "vitest";
import {
	blocksIn,
	dialogSettings,
	expectCursor,
	expectSettings,
	find,
	newDocument,
	numberAt,
	openFixture,
	paragraphAt,
	paragraphsIn,
	placeAtEnd,
	random,
	saveDocx,
	tableAt,
	tableCount,
	textAt,
	textOf,
	textsIn,
	word,
} from "./support.ts";
import { hasValue, openLine, runDisabled, stretches, typeEach } from "./support-text.ts";

test("press.autocorrect.typing", async () => {
	const { values, text, tool } = await openLine("press.autocorrect.typing");
	const quoted = word(values);
	await placeAtEnd(tool, 1);
	await typeEach(tool, " ", '"', quoted, '"', " ", "(c)", " ", "teh", " ", "1/2", " ", "1st", " ");
	const expected = `${text} \u201C${quoted}\u201D © the ½ 1st `;
	expect(textAt(tool, 1)).toBe(expected);
	const saved = paragraphAt(await saveDocx(tool), 1);
	expect(saved.text).toBe(expected);
	const end = expected.length - 1;
	expect(stretches(saved, hasValue("w:vertAlign", "superscript"))).toEqual([[end - 2, end]]);
});

test("press.autocorrect.capitals", async () => {
	const { values, text, tool } = await openLine("press.autocorrect.capitals");
	const [next, the] = [word(values), word(values)];
	const day = values.pick(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
	const twoCapitals = the.slice(0, 2).toUpperCase() + the.slice(2);
	await placeAtEnd(tool, 1);
	await typeEach(tool, "\n", next.toLowerCase(), " ", day.toLowerCase(), " ", twoCapitals, " ");
	expect(textsIn(tool)).toEqual([text, `${next} ${day} ${the} `]);
	await tool.run("edit.undo");
	expect(textsIn(tool)).toEqual([text, `${next} ${day} ${twoCapitals} `]);
});

test("press.autocorrect.dashes-links", async () => {
	const values = random("press.autocorrect.dashes-links");
	const [north, south] = [word(values), word(values).toLowerCase()];
	const address = `www.${word(values).toLowerCase()}.com`;
	const tool = await newDocument();
	await typeEach(tool, `${north}--${south}`, " ", address, " ");
	expect(textsIn(tool)).toEqual([`${north}\u2014${south} ${address} `]);
	const { links } = await saveDocx(tool);
	expect(links.map((link) => [link.text, link.target])).toEqual([[address, `http://${address}`]]);
});

test("press.autocorrect.layout", async () => {
	const values = random("press.autocorrect.layout");
	const [one, two] = [word(values), word(values)];
	const tool = await newDocument();
	await typeEach(tool, "*", " ", one, "\n", two, "\n", "\n", "---", "\n", "+---+---+", "\n");
	const cursor = { table: 1, row: 1, column: 1 };
	expectCursor(tool, 1, 0, cursor);
	expect(tableCount(tool)).toBe(1);
	expect(tableAt(tool, 1).rows.map((row) => row.cells.length)).toEqual([2]);
	const blocks = blocksIn(tool);
	const before = blocks.slice(
		0,
		blocks.findIndex((block) => block.kind === "table"),
	);
	expect(before.map((block) => (block.kind === "paragraph" ? textOf(block) : "a table"))).toEqual([
		one,
		two,
		"",
	]);
	for (const number of [1, 2]) {
		expect(paragraphAt(tool, number).list).toMatchObject({ label: "\u2022", level: 1 });
	}
	expect(paragraphAt(tool, 3).list).toBeNull();
	const borders = paragraphsIn(await saveDocx(tool)).map((paragraph) =>
		find(paragraph.properties["w:pBdr"], "w:bottom"),
	);
	expect(borders[2]?.attributes["w:val"]).toBe("single");
	expect(numberAt(borders[2], "w:sz")).toBe(6);
});

test("press.autocorrect.options", async () => {
	const values = random("press.autocorrect.options");
	const [reply, short, now] = [
		word(values),
		word(values).toLowerCase(),
		word(values).toLowerCase(),
	];
	const long = [1, 2, 3].map(() => word(values).toLowerCase()).join(" ");
	const tool = await newDocument();
	await tool.run("review.autocorrect-options", {
		smartQuotes: false,
		addReplacement: { replace: short, with: long },
	});
	await typeEach(tool, reply, " ", short, " ");
	expect(textsIn(tool)).toEqual([`${reply} ${long} `]);
	await tool.run("text.undo-autocorrect");
	expect(textsIn(tool)).toEqual([`${reply} ${short} `]);
	await typeEach(tool, '"', now, '"');
	expect(textsIn(tool)).toEqual([`${reply} ${short} "${now}"`]);
	expect(tool.state().disabled).toContain("text.undo-autocorrect");
	await runDisabled(tool, "text.undo-autocorrect");
	expect(textsIn(tool)).toEqual([`${reply} ${short} "${now}"`]);
});

test("press.autocorrect.settings", async () => {
	const tool = await openFixture("fox.docx");
	await expectSettings(tool, "press.autocorrect");
	expect(await dialogSettings(tool, "review.autocorrect-options")).toMatchObject({
		smartQuotes: true,
		boldItalic: false,
		headingStyles: false,
		mathOutside: false,
	});
});
