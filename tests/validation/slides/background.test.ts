import { expect, test } from "vitest";
import {
	dialogSettings,
	find,
	findAll,
	numberAt,
	objectNames,
	openFixture,
	png,
	random,
	savePptx,
	selectSlides,
	slideAt,
	word,
} from "./support.ts";
import {
	backgroundFill,
	blipSize,
	hex,
	ownBackground,
	rgbIn,
	savedSlide,
} from "./support-design.ts";

test("slides.background.solid", async () => {
	const values = random("slides.background.solid");
	const left = values.int(1, 3);
	const selected = [1, 2, 3].filter((position) => position !== left);
	const colour = hex(values);
	const transparency = values.int(1, 99);
	const tool = await openFixture("deck.pptx");
	await selectSlides(tool, ...selected);
	await tool.run("design.background-fill", { type: "solid", colour, transparency });
	expect(slideAt(tool, left).background.colour?.hex).toBe("#FFFFFF");
	const pptx = await savePptx(tool);
	for (const position of selected) {
		const fill = backgroundFill(ownBackground(savedSlide(pptx, position)), "a:solidFill");
		expect(rgbIn(fill), `slide ${position}'s background`).toBe(colour.slice(1));
		expect(numberAt(find(fill, "a:srgbClr/a:alpha"), "val")).toBe((100 - transparency) * 1000);
	}
	expect(ownBackground(savedSlide(pptx, left))).toBeUndefined();
});

test("slides.background.gradient", async () => {
	const values = random("slides.background.gradient");
	const position = values.int(1, 3);
	const angle = values.int(1, 359);
	const stops = [
		{ colour: hex(values), position: values.int(0, 40), transparency: 0 },
		{ colour: hex(values), position: values.int(60, 100), transparency: 0 },
	];
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: position });
	await tool.run("design.background-fill", {
		type: "gradient",
		gradient: { kind: "linear", angle, stops },
	});
	const pptx = await savePptx(tool);
	const gradient = backgroundFill(ownBackground(savedSlide(pptx, position)), "a:gradFill");
	expect(numberAt(find(gradient, "a:lin"), "ang")).toBe(angle * 60_000);
	const saved = findAll(gradient, "a:gsLst/a:gs").map((stop) => [
		numberAt(stop, "pos"),
		rgbIn(stop),
	]);
	expect(saved).toEqual(stops.map((stop) => [stop.position * 1000, stop.colour.slice(1)]));
});

test("slides.background.picture", async () => {
	const values = random("slides.background.picture");
	const [width, height] = [values.int(60, 480), values.int(40, 360)];
	const [left, right] = [hex(values), hex(values)];
	const picture = {
		name: `${word(values).toLowerCase()}.png`,
		bytes: png(width, height, (x) => (x < width / 2 ? left : right)),
	};
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 1 });
	await tool.run("design.background-fill", { type: "picture", files: [picture] });
	expect(objectNames(slideAt(tool, 1))).toEqual(["Title 1", "Subtitle 2"]);
	const pptx = await savePptx(tool);
	const slide = savedSlide(pptx, 1);
	const blipFill = backgroundFill(ownBackground(slide), "a:blipFill");
	expect(find(blipFill, "a:stretch"), "a:stretch").toBeDefined();
	expect(find(blipFill, "a:tile"), "a:tile").toBeUndefined();
	expect(blipSize(pptx, slide.path, blipFill)).toEqual({ width, height });
});

test("slides.background.pattern", async () => {
	const values = random("slides.background.pattern");
	const [foreground, background] = [hex(values), hex(values)];
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 1 });
	await tool.run("design.background-fill", {
		type: "pattern",
		pattern: "Wide upward diagonal",
		foreground,
		background,
	});
	const pptx = await savePptx(tool);
	const pattern = backgroundFill(ownBackground(savedSlide(pptx, 1)), "a:pattFill");
	expect(pattern?.attributes.prst).toBe("wdUpDiag");
	expect(rgbIn(find(pattern, "a:fgClr"))).toBe(foreground.slice(1));
	expect(rgbIn(find(pattern, "a:bgClr"))).toBe(background.slice(1));
});

test("slides.background.reset", async () => {
	const values = random("slides.background.reset");
	const position = values.int(1, 3);
	const colour = hex(values);
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: position });
	expect(tool.state().disabled).toContain("design.reset-background");
	await tool.run("design.background-fill", { type: "solid", colour });
	expect(slideAt(tool, position).background.colour?.hex).toBe(colour);
	await tool.run("design.reset-background");
	expect(tool.state().disabled).toContain("design.reset-background");
	expect(slideAt(tool, position).background.colour?.hex).toBe("#FFFFFF");
	const pptx = await savePptx(tool);
	expect(ownBackground(savedSlide(pptx, position))).toBeUndefined();
});

test("slides.background.settings", async () => {
	const values = random("slides.background.settings");
	const command = "design.background-fill";
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 1 });
	expect(await dialogSettings(tool, command)).toMatchObject({ type: "solid", transparency: 0 });
	const type = values.pick(["gradient", "picture", "texture", "pattern"]);
	expect((await dialogSettings(tool, command, { type })).type).toBe(type);
	const typed = values.int(1, 100);
	expect((await dialogSettings(tool, command, { transparency: typed })).transparency).toBe(typed);
	const transparency = values.int(1, 99);
	await tool.run(command, { type: "solid", colour: hex(values), transparency });
	expect(await dialogSettings(tool, command)).toMatchObject({ type: "solid", transparency });
});
