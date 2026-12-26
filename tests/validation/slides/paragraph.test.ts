import { expect, test } from "vitest";
import { numberAt, problemAfter, selectObjects } from "./support.ts";
import {
	boxOf,
	CONTENT,
	editAt,
	inBody,
	inParagraph,
	isOn,
	nth,
	openMade,
	paragraphsIn,
	savedShape,
} from "./support-text.ts";

const EMU = 12_700;

/** The commands of slides.paragraph, which nothing selected disables. */
const PARAGRAPH_COMMANDS = [
	"paragraph.align-left",
	"paragraph.align-centre",
	"paragraph.align-right",
	"paragraph.justify",
	"paragraph.direction",
	"text.align-text",
	"paragraph.line-spacing",
	"format.paragraph",
];

test("slides.paragraph.right-key", async () => {
	const { values, deck, tool } = await openMade("slides.paragraph.right-key");
	await editAt(tool, 1, "Subtitle 2", values.int(0, deck.subtitle.length));
	await tool.run("paragraph.align-right");
	const paragraph = nth(paragraphsIn(await savedShape(tool, 1, "Subtitle 2")), 0, "paragraph");
	expect(paragraph.text).toBe(deck.subtitle);
	expect(paragraph.align).toBe("r");
	const { pressed } = tool.state();
	expect(pressed).toContain("Align Right");
	expect(pressed).not.toContain("Centre");
});

test("slides.paragraph.scope", async () => {
	const { values, deck, tool } = await openMade("slides.paragraph.scope");
	const [results = "", plans = ""] = deck.points;
	await editAt(tool, 2, CONTENT, results.length + 1 + values.int(0, plans.length));
	await tool.run("paragraph.align-centre");
	const centred = paragraphsIn(await savedShape(tool, 2, CONTENT));
	expect(centred.map((paragraph) => paragraph.text)).toEqual(deck.points);
	expect(centred.map((paragraph) => paragraph.align ?? "l")).toEqual(["l", "ctr", "l"]);
	await tool.run("select.none");
	await tool.run("paragraph.justify");
	const justified = paragraphsIn(await savedShape(tool, 2, CONTENT));
	expect(justified.map((paragraph) => paragraph.align)).toEqual(["just", "just", "just"]);
});

test("slides.paragraph.line-spacing", async () => {
	const { values, tool } = await openMade("slides.paragraph.line-spacing");
	const lines = values.pick([1.5, 2, 2.5, 3]);
	await selectObjects(tool, 2, CONTENT);
	await tool.run("paragraph.line-spacing", { lines });
	const paragraphs = paragraphsIn(await savedShape(tool, 2, CONTENT));
	expect(paragraphs).toHaveLength(3);
	const spacing = paragraphs.map((paragraph) =>
		numberAt(inParagraph(paragraph, "a:lnSpc/a:spcPct"), "val"),
	);
	expect(spacing).toEqual([1, 2, 3].map(() => lines * 100_000));
});

test("slides.paragraph.dialog", async () => {
	const { values, deck, tool } = await openMade("slides.paragraph.dialog");
	const [results = "", plans = ""] = deck.points;
	const beforeText = values.int(24, 72);
	const by = values.int(6, beforeText);
	const [before, after, at] = [values.int(1, 24), values.int(1, 24), values.int(20, 48)];
	await editAt(tool, 2, CONTENT, results.length + 1 + values.int(0, plans.length));
	await tool.run("format.paragraph", {
		beforeText,
		special: "Hanging",
		by,
		before,
		after,
		lineSpacing: "Exactly",
		at,
	});
	const [first, second, third] = paragraphsIn(await savedShape(tool, 2, CONTENT));
	if (first === undefined || second === undefined || third === undefined)
		throw new Error("Content Placeholder 2 was saved without its three paragraphs");
	expect(second.text).toBe(plans);
	expect([numberAt(inParagraph(second), "marL"), numberAt(inParagraph(second), "indent")]).toEqual([
		beforeText * EMU,
		-by * EMU,
	]);
	const points = ["a:spcBef", "a:spcAft", "a:lnSpc"].map((name) =>
		numberAt(inParagraph(second, `${name}/a:spcPts`), "val"),
	);
	expect(points).toEqual([before * 100, after * 100, at * 100]);
	for (const other of [first, third]) {
		const own = inParagraph(other);
		expect([own?.attributes.marL, own?.attributes.indent], other.text).toEqual([
			undefined,
			undefined,
		]);
		const spacing = ["a:spcBef", "a:spcAft", "a:lnSpc"].map((name) => inParagraph(other, name));
		expect(spacing, other.text).toEqual([undefined, undefined, undefined]);
	}
});

/** Positions of Align Text, a:bodyPr's anchor for each and whether it centres the text across too (anchorCtr). */
const POSITIONS = [
	["top", "t", false],
	["middle-centred", "ctr", true],
	["middle", "ctr", false],
	["bottom", "b", false],
] as const;

test("slides.paragraph.align-text", async () => {
	const { deck, tool } = await openMade("slides.paragraph.align-text");
	const box = boxOf(deck);
	await selectObjects(tool, 3, box.name);
	for (const [position, anchor, isCentred] of POSITIONS) {
		await tool.run("text.align-text", { position });
		const body = inBody(await savedShape(tool, 3, box.name))?.attributes;
		expect([body?.anchor, isOn(body?.anchorCtr)], position).toEqual([anchor, isCentred]);
	}
});

test("slides.paragraph.limits", async () => {
	const { values, deck, tool } = await openMade("slides.paragraph.limits");
	const box = boxOf(deck);
	await selectObjects(tool, 3, box.name);
	const before = values.int(1585, 9999);
	const problem = await problemAfter(tool, () => tool.run("format.paragraph", { before }));
	expect(problem).toContain("Before");
	expect(problem).toContain("1584");
	const kept = nth(paragraphsIn(await savedShape(tool, 3, box.name)), 0, "paragraph");
	expect(inParagraph(kept, "a:spcBef")).toBeUndefined();
	expect(kept.align).toBe("ctr");
	await tool.run("select.none");
	expect(tool.state().disabled).toEqual(expect.arrayContaining(PARAGRAPH_COMMANDS));
	await tool.run("paragraph.align-left").catch(() => undefined);
	const unchanged = nth(paragraphsIn(await savedShape(tool, 3, box.name)), 0, "paragraph");
	expect(unchanged.align).toBe("ctr");
	expect(unchanged.text).toBe(box.text);
});
