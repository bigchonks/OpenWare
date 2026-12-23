import { expect, test } from "vitest";
import { find, objectNames, openFixture, png, random, savePptx, slideAt, word } from "./support.ts";
import {
	backgroundFill,
	backgrounds,
	blipSize,
	builtIn,
	expectBackgroundRef,
	hex,
	masterOf,
	ownBackground,
	rgbIn,
	savedMaster,
	savedSlide,
} from "./support-design.ts";

// Styles 1 to 4 are Background 1, Text 1, Background 2 and Text 2, and so are 5 to 8 and 9 to 12.
const STYLE_COLOURS = ["bg1", "tx1", "bg2", "tx2"];

test("slides.background-styles.style", async () => {
	const values = random("slides.background-styles.style");
	const style = values.int(2, 4);
	const { colours } = builtIn("Openware");
	const shown = [colours.light1, colours.dark1, colours.light2, colours.dark2][style - 1];
	const tool = await openFixture("deck.pptx");
	await tool.run("design.background-style", { style });
	expect(backgrounds(tool)).toEqual([shown, shown, shown]);
	expect(masterOf(tool, tool.state().current ?? 1).backgroundStyle).toBe(style);
	const pptx = await savePptx(tool);
	expect(pptx.masters).toHaveLength(1);
	expectBackgroundRef(ownBackground(savedMaster(pptx, 1)), 1001, STYLE_COLOURS[style - 1] ?? "");
	expect(pptx.slides.map(ownBackground)).toEqual([undefined, undefined, undefined]);
});

test("slides.background-styles.selected", async () => {
	const values = random("slides.background-styles.selected");
	const style = values.int(5, 12);
	const position = values.int(1, 3);
	const others = [1, 2, 3].filter((each) => each !== position);
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: position });
	await tool.run("design.background-style", { style, slides: "selected" });
	for (const other of others) {
		expect(slideAt(tool, other).background.colour?.hex, `slide ${other}`).toBe("#FFFFFF");
	}
	const pptx = await savePptx(tool);
	const index = 1001 + Math.floor((style - 1) / 4);
	expectBackgroundRef(
		ownBackground(savedSlide(pptx, position)),
		index,
		STYLE_COLOURS[(style - 1) % 4] ?? "",
	);
	for (const other of others) {
		expect(ownBackground(savedSlide(pptx, other)), `slide ${other}'s p:bg`).toBeUndefined();
	}
});

test("slides.background-styles.apply-all", async () => {
	const values = random("slides.background-styles.apply-all");
	const position = values.int(1, 3);
	const colour = hex(values);
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: position });
	await tool.run("design.background-fill", { type: "solid", colour });
	await tool.run("design.background-apply-all");
	await tool.run("slide.new");
	expect(backgrounds(tool)).toEqual([colour, colour, colour, colour]);
	const pptx = await savePptx(tool);
	const master = ownBackground(savedMaster(pptx, 1));
	expect(rgbIn(backgroundFill(master, "a:solidFill"))).toBe(colour.slice(1));
	expect(pptx.slides.map(ownBackground)).toEqual([undefined, undefined, undefined, undefined]);
});

test("slides.background-styles.hide-graphics", async () => {
	const values = random("slides.background-styles.hide-graphics");
	const position = values.int(1, 3);
	const [x, y] = [values.int(0, 800), values.int(0, 400)];
	const tool = await openFixture("deck.pptx");
	await tool.run("view.slide-master");
	await tool.run("master.select", { master: 1 });
	const drawn = {
		shape: "Rectangle",
		x,
		y,
		toX: x + values.int(20, 150),
		toY: y + values.int(20, 130),
	};
	const rectangle = String(await tool.run("shape.draw", drawn));
	await tool.run("master.close");
	const objects = objectNames(slideAt(tool, position));
	await tool.run("slide.select", { slide: position });
	await tool.run("design.hide-background-graphics", { on: true });
	for (const each of [1, 2, 3]) {
		const graphics = slideAt(tool, each).graphics;
		if (each === position) expect(graphics, `slide ${each}`).not.toContain(rectangle);
		else expect(graphics, `slide ${each}`).toContain(rectangle);
	}
	expect(objectNames(slideAt(tool, position))).toEqual(objects);
	const pptx = await savePptx(tool);
	expect(savedSlide(pptx, position).xml.attributes.showMasterSp).toBe("0");
});

test("slides.background-styles.set-as-background", async () => {
	const values = random("slides.background-styles.set-as-background");
	const [width, height] = [values.int(60, 600), values.int(40, 400)];
	const [left, right] = [hex(values), hex(values)];
	const picture = {
		name: `${word(values).toLowerCase()}.png`,
		bytes: png(width, height, (x) => (x < width / 2 ? left : right)),
	};
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture] });
	await tool.run("picture.set-as-background", { slides: "this" });
	expect(slideAt(tool, 1).objects).toEqual([]);
	const pptx = await savePptx(tool);
	const slide = savedSlide(pptx, 1);
	const blipFill = backgroundFill(ownBackground(slide), "a:blipFill");
	expect(find(blipFill, "a:stretch"), "a:stretch").toBeDefined();
	expect(blipSize(pptx, slide.path, blipFill)).toEqual({ width, height });
});
