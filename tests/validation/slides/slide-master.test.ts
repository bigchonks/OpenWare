import { expect, test } from "vitest";
import {
	currentSlide,
	descendants,
	find,
	LAYOUTS,
	makeDeck,
	objectNamed,
	objectNames,
	openFile,
	openFixture,
	random,
	savePptx,
	slideAt,
	themeOf,
	word,
} from "./support.ts";
import {
	FONTS,
	hex,
	layoutParts,
	otherTheme,
	runColours,
	runFonts,
	savedMaster,
} from "./support-design.ts";

/** The layouts deck.pptx's slides 1 to 3 use, in order. */
const USED = ["Title Slide", "Title and Content", "Title Only"];

test("slides.slide-master.open", async () => {
	const values = random("slides.slide-master.open");
	const position = values.int(1, 3);
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: position });
	await tool.run("view.slide-master");
	const state = tool.state();
	expect(state.view).toBe("slide-master");
	expect(state.masterThumbnails).toEqual([
		"Openware Slide Master",
		...LAYOUTS.map((layout) => `${layout.name} Layout`),
	]);
	expect(state.masterSelection).toMatchObject({ master: 1, layout: USED[position - 1] });
	expect(state.status).toBe("Slide Master");
	expect(state.menus.slice(0, 2)).toEqual(["Slide Master", "File"]);
});

test("slides.slide-master.edit-master", async () => {
	const values = random("slides.slide-master.edit-master");
	const deck = makeDeck(values);
	const position = values.int(1, 3);
	const font = values.pick(FONTS.filter((each) => each !== "Inter"));
	const colour = hex(values);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: position });
	await tool.run("view.slide-master");
	await tool.run("master.select", { master: 1 });
	await tool.run("object.select", { objects: ["Title Placeholder 1"] });
	await tool.run("text.font", { font });
	await tool.run("text.font-colour", { colour });
	await tool.run("master.close");
	expect(tool.state().view).toBe("normal");
	expect(tool.state().current).toBe(position);
	for (const each of [1, 2, 3]) {
		const title = objectNamed(tool, "Title 1", each);
		expect(runFonts(title), `slide ${each}'s title`).toEqual([font]);
		expect(runColours(title), `slide ${each}'s title`).toEqual([colour]);
	}
	const pptx = await savePptx(tool);
	const style = find(savedMaster(pptx, 1).xml, "p:txStyles/p:titleStyle");
	const typefaces = descendants(style, "a:latin").map((latin) => latin.attributes.typeface);
	expect(typefaces).toContain(font);
	const rgb = descendants(style, "a:srgbClr").map((each) => each.attributes.val?.toUpperCase());
	expect(rgb).toContain(colour.slice(1));
});

test("slides.slide-master.edit-layout", async () => {
	const values = random("slides.slide-master.edit-layout");
	const deck = makeDeck(values);
	const position = values.int(1, 3);
	const layout = USED[position - 1] ?? "";
	const [x, y] = [values.int(0, 860), values.int(0, 470)];
	const drawn = {
		shape: "Rectangle",
		x,
		y,
		toX: x + values.int(20, 100),
		toY: y + values.int(20, 70),
	};
	const tool = await openFile(deck.file);
	await tool.run("view.slide-master");
	await tool.run("master.select", { master: 1, layout });
	const rectangle = String(await tool.run("shape.draw", drawn));
	await tool.run("master.close");
	for (const each of [1, 2, 3]) {
		const slide = slideAt(tool, each);
		if (each === position) expect(slide.graphics, `slide ${each}`).toContain(rectangle);
		else expect(slide.graphics, `slide ${each}`).not.toContain(rectangle);
		expect(objectNames(slide), `slide ${each}'s objects`).not.toContain(rectangle);
	}
	await tool.run("slide.new", { layout });
	expect(currentSlide(tool).layout).toBe(layout);
	expect(currentSlide(tool).graphics).toContain(rectangle);
});

test("slides.slide-master.insert-rename", async () => {
	const values = random("slides.slide-master.insert-rename");
	const after = values.pick(LAYOUTS).name;
	const name = word(
		values,
		LAYOUTS.map((layout) => layout.name),
	);
	const tool = await openFixture("deck.pptx");
	await tool.run("view.slide-master");
	await tool.run("master.select", { master: 1, layout: after });
	await tool.run("master.insert-layout");
	await tool.run("master.rename", { name });
	await tool.run("master.close");
	const layouts = tool.state().presentation.masters[0]?.layouts ?? [];
	const names = layouts.map((layout) => layout.name);
	expect(names).toHaveLength(12);
	expect(names[names.indexOf(after) + 1]).toBe(name);
	const added = layouts.find((layout) => layout.name === name);
	expect(added?.objects.map((object) => object.placeholder).sort()).toEqual([
		"dt",
		"ftr",
		"sldNum",
		"title",
	]);
	await tool.run("slide.new", { layout: name });
	expect(currentSlide(tool).layout).toBe(name);
});

test("slides.slide-master.delete", async () => {
	const values = random("slides.slide-master.delete");
	const used = values.pick(USED);
	const unused = values.pick(LAYOUTS.filter((layout) => !USED.includes(layout.name))).name;
	const tool = await openFixture("deck.pptx");
	await tool.run("view.slide-master");
	await tool.run("master.select", { master: 1, layout: used });
	expect(tool.state().disabled).toContain("master.delete");
	await tool.run("master.select", { master: 1, layout: unused });
	await tool.run("master.delete");
	expect(tool.state().presentation.masters[0]?.layouts.map((layout) => layout.name)).toEqual(
		LAYOUTS.map((layout) => layout.name).filter((name) => name !== unused),
	);
	const pptx = await savePptx(tool);
	expect(layoutParts(pptx)).toHaveLength(10);
	expect(savedMaster(pptx, 1).layouts.map((layout) => layout.name)).not.toContain(unused);
});

test("slides.slide-master.preserve", async () => {
	const values = random("slides.slide-master.preserve");
	const theme = otherTheme(values, "Openware");
	const tool = await openFixture("deck.pptx");
	await tool.run("view.slide-master");
	await tool.run("master.insert-master");
	expect(tool.state().presentation.masters.at(-1)).toMatchObject({
		name: "Custom Design",
		preserved: true,
	});
	await tool.run("master.close");
	await tool.run("design.theme", { theme: theme.name });
	const { masters } = tool.state().presentation;
	expect(masters).toHaveLength(2);
	expect(masters.map((master) => master.name)).not.toContain("Openware");
	const custom = masters.find((master) => master.name === "Custom Design");
	expect(custom?.layouts).toHaveLength(11);
	expect([1, 2, 3].map((position) => themeOf(tool, position).name)).toEqual([
		theme.name,
		theme.name,
		theme.name,
	]);
});
