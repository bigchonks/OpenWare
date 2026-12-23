import { expect, test } from "vitest";
import type { SlideObject } from "../../../packages/tool-sdk/src/headless/index.ts";
import type { Random } from "../../harness/seed.ts";
import {
	expectFrame,
	expectNear,
	HARBOR,
	makeDeck,
	OPENWARE,
	objectNamed,
	objectNames,
	openFile,
	png,
	random,
	savePptx,
	selectObjects,
	slideAt,
	slideNames,
	TOLERANCE,
	textOf,
	themeOf,
	word,
	writePptx,
} from "./support.ts";
import {
	addedNames,
	boxAndCircle,
	isJpeg,
	isPng,
	phrase,
	pictureBytes,
	STEP,
} from "./support-review.ts";

/** A presentation in the Harbor theme with two Title and Content slides titled for the run, as other.pptx is. */
function otherDeck(values: Random, taken: readonly string[]) {
	const titles = [phrase(values, taken), phrase(values, taken)];
	const slides = titles.map((title) => ({
		layout: "Title and Content" as const,
		text: [[title], [word(values, taken)]],
	}));
	const file = {
		name: `${word(values, taken).toLowerCase()}.pptx`,
		bytes: writePptx({ theme: HARBOR, slides }),
	};
	return { file, titles };
}

/** Expects `object`'s centre to be the slide's, 480,270 pt, within about 1 pt. */
function expectCentred(object: SlideObject): void {
	expectNear(object.left + object.width / 2, 480, TOLERANCE.about, "centre x");
	expectNear(object.top + object.height / 2, 270, TOLERANCE.about, "centre y");
}

test("slides.paste-options.slide-source", async () => {
	const values = random("slides.paste-options.slide-source");
	const deck = makeDeck(values);
	const other = otherDeck(values, deck.titles);
	const tool = await openFile(other.file);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("edit.copy");
	await tool.open([deck.file]);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("edit.paste-keep-source");
	expect(slideNames(tool)).toEqual([...deck.titles, other.titles[0]]);
	expect(slideAt(tool, 4).layout).toBe("Title and Content");
	expect(themeOf(tool, 4).name).toBe("Harbor");
	expect([1, 2, 3].map((position) => themeOf(tool, position).name)).toEqual([
		"Openware",
		"Openware",
		"Openware",
	]);
	expect(tool.state().presentation.masters).toHaveLength(2);
});

test("slides.paste-options.slide-destination", async () => {
	const values = random("slides.paste-options.slide-destination");
	const deck = makeDeck(values);
	const other = otherDeck(values, deck.titles);
	const tool = await openFile(other.file);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("edit.copy");
	await tool.open([deck.file]);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("edit.paste");
	expect(slideNames(tool)[3]).toBe(other.titles[0]);
	expect(slideAt(tool, 4).layout).toBe("Title and Content");
	expect(themeOf(tool, 4).name).toBe("Openware");
	expect(tool.state().presentation.masters).toHaveLength(1);
});

test("slides.paste-options.object-colours", async () => {
	const values = random("slides.paste-options.object-colours");
	const deck = makeDeck(values);
	const [box] = boxAndCircle(deck);
	const other = otherDeck(values, [...deck.titles, ...deck.shapes.map((shape) => shape.name)]);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("edit.copy");
	await tool.open([other.file]);
	await tool.run("slide.select", { slide: 1 });
	const before = objectNames(slideAt(tool, 1));
	await tool.run("edit.paste");
	const [first] = addedNames(tool, 1, before);
	const firstFill = objectNamed(tool, first ?? "", 1).fill.colour;
	expect(firstFill?.theme).toBe("Accent 1");
	expect(firstFill?.hex).toBe(HARBOR.colours.accent1);
	await tool.run("edit.paste-keep-source");
	const [second] = addedNames(tool, 1, [...before, first ?? ""]);
	const secondFill = objectNamed(tool, second ?? "", 1).fill.colour;
	expect(secondFill?.hex).toBe(OPENWARE.colours.accent1);
	expect(secondFill?.theme).toBeNull();
});

test("slides.paste-options.picture", async () => {
	const deck = makeDeck(random("slides.paste-options.picture"));
	const [box] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	const boxBefore = objectNamed(tool, box.name, 3);
	await tool.run("edit.copy");
	const before = objectNames(slideAt(tool, 3));
	await tool.run("edit.paste-picture");
	await tool.run("edit.paste-special", { as: "Picture (JPEG)" });
	const pictures = addedNames(tool, 3, before).map((name) => objectNamed(tool, name, 3));
	expect(pictures.map((picture) => picture.kind)).toEqual(["picture", "picture"]);
	pictures.forEach((picture, index) => {
		const offset = (index + 1) * STEP;
		expect(picture.name).toMatch(/^Picture \d+$/);
		expectFrame(
			picture,
			{ ...box, left: box.left + offset, top: box.top + offset },
			TOLERANCE.about,
		);
	});
	expect(objectNamed(tool, box.name, 3)).toEqual(boxBefore);
	const saved = await savePptx(tool);
	const slide = saved.slides[2];
	if (slide === undefined) throw new Error("The saved presentation has no slide 3");
	const [first, second] = pictures.map((picture) => pictureBytes(saved, slide, picture.name));
	expect(isPng(first ?? new Uint8Array()), "the first picture is a PNG").toBe(true);
	expect(isJpeg(second ?? new Uint8Array()), "the second picture is a JPEG").toBe(true);
});

test("slides.paste-options.text-only", async () => {
	const deck = makeDeck(random("slides.paste-options.text-only"));
	const [box, circle] = boxAndCircle(deck);
	const title = deck.titles[0] ?? "";
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.select", { start: 0, end: title.length });
	await tool.run("edit.copy");
	await tool.run("slide.select", { slide: 3 });
	await tool.run("text.edit", { object: box.name });
	const size = objectNamed(tool, box.name, 3).text?.paragraphs[0]?.end.size;
	expect(size).not.toBe(60);
	await tool.run("edit.paste-text-only");
	const pasted = objectNamed(tool, box.name, 3);
	expect(textOf(pasted)).toBe(`${box.text}${title}`);
	const runs = pasted.text?.paragraphs.flatMap((paragraph) => paragraph.runs) ?? [];
	expect(runs.map((run) => run.size)).toEqual(runs.map(() => size));
	const before = objectNames(slideAt(tool, 3));
	await tool.run("object.select", { objects: [circle.name] });
	await tool.run("edit.paste-text-only");
	const added = addedNames(tool, 3, before).map((name) => objectNamed(tool, name, 3));
	expect(added.map((object) => [object.kind, textOf(object)])).toEqual([["text-box", title]]);
	const [textBox] = added;
	if (textBox === undefined) throw new Error("No text box was added");
	expectCentred(textBox);
	const sizes = (textBox.text?.paragraphs ?? []).flatMap((each) =>
		each.runs.map((run) => run.size),
	);
	expect(sizes).not.toHaveLength(0);
	expect(sizes).toEqual(sizes.map(() => 18));
});

test("slides.paste-options.other-app", async () => {
	const values = random("slides.paste-options.other-app");
	const deck = makeDeck(values);
	const [width, height] = [values.int(160, 1000), values.int(120, 640)];
	const photo = {
		name: `${word(values).toLowerCase()}.png`,
		bytes: png(width, height, (x) => (x < width / 2 ? "#FF0000" : "#0000FF")),
	};
	const hello = word(values);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	const before = objectNames(slideAt(tool, 3));
	await tool.run("edit.paste", { files: [photo] });
	const [picture] = addedNames(tool, 3, before).map((name) => objectNamed(tool, name, 3));
	expect(picture?.kind).toBe("picture");
	const [ptWidth, ptHeight] = [width * 0.75, height * 0.75];
	expectFrame(picture ?? { left: 0, top: 0, width: 0, height: 0 }, {
		left: 480 - ptWidth / 2,
		top: 270 - ptHeight / 2,
		width: ptWidth,
		height: ptHeight,
	});
	const withPicture = objectNames(slideAt(tool, 3));
	await tool.run("edit.paste", { text: hello });
	const added = addedNames(tool, 3, withPicture).map((name) => objectNamed(tool, name, 3));
	expect(added.map((object) => [object.kind, textOf(object)])).toEqual([["text-box", hello]]);
	const [textBox] = added;
	if (textBox !== undefined) expectCentred(textBox);
});
