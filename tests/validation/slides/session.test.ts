import { expect, test } from "vitest";
import type { SlidesState } from "../../../packages/tool-sdk/src/headless/index.ts";
import { platformOf, reopen, scratchReferences } from "../../harness/validation.ts";
import {
	expectFrame,
	makeDeck,
	newPresentation,
	numbers,
	objectNamed,
	openFile,
	type Pptx,
	png,
	random,
	savePptx,
	slideAt,
	slideNames,
	word,
} from "./support.ts";

// A session is reopened as the shell's sessions sidebar does it: a new session whose platform
// starts with the state the last one saved, and on the same device with the same scratch files.

/** What a saved presentation's slides hold: each one's layout, notes and objects with their text and frames. */
const slidesOf = (pptx: Pptx) =>
	pptx.slides.map((slide) => ({
		layout: slide.layout,
		hidden: slide.hidden,
		notes: slide.notes,
		shapes: slide.shapes.map((shape) => ({
			name: shape.name,
			text: shape.text?.text ?? null,
			frame: [shape.left, shape.top, shape.width, shape.height].map((value) => value.toFixed(1)),
		})),
	}));

test("slides.session.save", async () => {
	const deck = makeDeck(random("slides.session.save"));
	const tool = await newPresentation();
	const fresh = await platformOf(tool);
	await tool.open([deck.file]);
	const opened = await platformOf(tool);
	expect(opened.saves.length, "a save after opening").toBeGreaterThan(fresh.saves.length);
	expect(opened.saves.at(-1)?.title, "the title after opening").toBe(deck.file.name);
	await tool.run("slide.new");
	const added = await platformOf(tool);
	expect(added.saves.length, "a save after the new slide").toBeGreaterThan(opened.saves.length);
	expect(added.saves.at(-1)?.title, "the title after the new slide").toBe(deck.file.name);
	expect(added.state, "the new slide changed the saved state").not.toEqual(opened.state);
	const again = await reopen<SlidesState>(tool);
	expect(again.state().slides).toHaveLength(4);
	expect(slideNames(again)).toEqual(slideNames(tool));
});

test("slides.session.restore", async () => {
	const values = random("slides.session.restore");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const [box] = deck.shapes;
	if (box === undefined) throw new Error("The deck has a shape");
	const gone = values.pick(numbers(1, deck.titles.length).filter((position) => position !== 3));
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: gone });
	await tool.run("slide.delete");
	const names = deck.titles.filter((_, index) => index + 1 !== gone);
	expect(slideNames(tool)).toEqual(names);
	const before = await savePptx(tool);

	const again = await reopen<SlidesState>(tool);
	expect(again.state().problem).toBeNull();
	expect(slideNames(again)).toEqual(names);
	expectFrame(objectNamed(again, box.name, gone < 3 ? 2 : 3), box);
	expect(slidesOf(await savePptx(again))).toEqual(slidesOf(before));
});

test("slides.session.pictures", async () => {
	const values = random("slides.session.pictures");
	const deck = makeDeck(values);
	// Noise, so the file's bytes cannot shrink: a state holding them would be as large as they are.
	const [width, height] = [values.int(480, 640), values.int(360, 480)];
	const picture = {
		name: `${word(values, deck.titles).toLowerCase()}.png`,
		bytes: png(width, height, () => `#${values.int(0, 0xffffff).toString(16).padStart(6, "0")}`),
	};
	const slide = values.int(1, 3);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide });
	await tool.run("insert.pictures", { files: [picture] });
	const record = await platformOf(tool);
	const references = scratchReferences(record, picture);
	expect(references, "a scratch path holding the picture").not.toEqual([]);
	expect(
		JSON.stringify(record.state).length,
		"the state's size, which holds none of the picture's bytes",
	).toBeLessThan(picture.bytes.length / 2);

	const frame = { width: width * 0.75, height: height * 0.75 };
	const expected = { left: (960 - frame.width) / 2, top: (540 - frame.height) / 2, ...frame };
	const same = await reopen<SlidesState>(tool);
	const pictures = slideAt(same, slide).objects.filter((object) => object.kind === "picture");
	expect(pictures).toHaveLength(1);
	for (const shown of pictures) expectFrame(shown, expected);

	const scratch = Object.fromEntries(
		Object.entries(record.scratch).filter(([path]) => !references.includes(path)),
	);
	const elsewhere = await reopen<SlidesState>(tool, { scratch });
	expect(elsewhere.state().problem ?? "").toContain(picture.name);
});
