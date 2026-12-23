import { expect, test } from "vitest";
import {
	dialogSettings,
	makeDeck,
	numbers,
	objectNames,
	openFile,
	random,
	savePptx,
	selectSlides,
	slideAt,
	slideNames,
} from "./support.ts";
import { expectSettings, inspect, makeExtra } from "./support-files.ts";

test("slides.inspect.find", async () => {
	const extra = makeExtra(random("slides.inspect.find"));
	const tool = await openFile(extra.file);
	const { properties, ...found } = await inspect(tool);
	expect(properties, "the document properties found").toBeGreaterThan(0);
	expect(found).toEqual(extra.found);
});

test("slides.inspect.objects", async () => {
	const extra = makeExtra(random("slides.inspect.objects"));
	const tool = await openFile(extra.file);
	await inspect(tool);
	await tool.run("file.inspect-remove", { kind: "offSlide" });
	await tool.run("file.inspect-remove", { kind: "invisible" });
	expect(objectNames(slideAt(tool, 3))).toEqual([
		"Title 1",
		...extra.deck.shapes.map((shape) => shape.name),
	]);
});

test("slides.inspect.notes", async () => {
	const extra = makeExtra(random("slides.inspect.notes"));
	const tool = await openFile(extra.file);
	await inspect(tool);
	await tool.run("file.inspect-remove", { kind: "notes" });
	expect(tool.state().slides.map((slide) => slide.notes)).toEqual(extra.notes.map(() => ""));
	const pptx = await savePptx(tool);
	const parts = pptx.paths.filter((path) => path.endsWith(".xml")).map((path) => pptx.text(path));
	for (const notes of extra.notes.filter((each) => each !== "")) {
		expect(
			parts.some((text) => text.includes(notes)),
			`the saved file holds ${notes}`,
		).toBe(false);
	}
});

test("slides.inspect.personal", async () => {
	const extra = makeExtra(random("slides.inspect.personal"));
	const tool = await openFile(extra.file);
	await inspect(tool);
	for (const kind of ["comments", "properties", "customXml"]) {
		await tool.run("file.inspect-remove", { kind });
	}
	expect((await dialogSettings(tool, "file.properties")).author, "the Author property").toBe("");
	const pptx = await savePptx(tool);
	expect(pptx.slides.map((slide) => slide.comments)).toEqual(pptx.slides.map(() => []));
	expect(pptx.paths.filter((path) => path.startsWith("customXml/"))).toEqual([]);
	expect(pptx.properties["dc:creator"] ?? "").toBe("");
});

test("slides.inspect.hidden", async () => {
	const values = random("slides.inspect.hidden");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const count = deck.titles.length;
	const hidden = values.shuffle(numbers(1, count)).slice(0, values.int(1, 2));
	const tool = await openFile(deck.file);
	await selectSlides(tool, ...hidden);
	await tool.run("slide.hide", { on: true });
	await inspect(tool);
	await tool.run("file.inspect-remove", { kind: "hiddenSlides" });
	expect(slideNames(tool)).toEqual(deck.titles.filter((_, index) => !hidden.includes(index + 1)));
});

test("slides.inspect.settings", async () => {
	const tool = await openFile(makeDeck(random("slides.inspect.settings")).file);
	await expectSettings(tool, "slides.inspect");
});
