import { expect, test } from "vitest";
import {
	currentSlide,
	dialogSettings,
	expectFrame,
	LAYOUTS,
	makeDeck,
	objectNamed,
	openFile,
	openFixture,
	random,
	savePptx,
	slideAt,
	textOf,
} from "./support.ts";
import { savedMaster } from "./support-design.ts";

/** The layouts deck.pptx's slides 1 to 3 use, in order. */
const USED = ["Title Slide", "Title and Content", "Title Only"];

/** Master Layout's settings in the dialog's order, with the master placeholder each keeps. */
const MASTER_PLACEHOLDERS = [
	["title", "Title Placeholder 1"],
	["text", "Text Placeholder 2"],
	["date", "Date Placeholder 3"],
	["footer", "Footer Placeholder 4"],
	["slideNumber", "Slide Number Placeholder 5"],
] as const;

/** The commands that act on a selected layout only. */
const LAYOUT_COMMANDS = [
	"master.insert-placeholder",
	"master.title",
	"master.footers",
	"master.hide-background-graphics",
];

const layoutPlaceholders = (tool: Awaited<ReturnType<typeof openFixture>>) =>
	(tool.state().presentation.masters[0]?.layouts ?? []).map((layout) =>
		layout.objects.map((object) => object.placeholder),
	);

test("slides.master-layouts.master-layout", async () => {
	const values = random("slides.master-layouts.master-layout");
	const keys = MASTER_PLACEHOLDERS.map(([key]) => key);
	const cleared = values.shuffle(keys).slice(0, values.int(1, 4));
	const settings = Object.fromEntries(keys.map((key) => [key, !cleared.includes(key)]));
	const tool = await openFixture("deck.pptx");
	await tool.run("view.slide-master");
	await tool.run("master.select", { master: 1 });
	const layouts = layoutPlaceholders(tool);
	await tool.run("master.master-layout", settings);
	const master = tool.state().presentation.masters[0];
	expect(master?.objects.map((object) => object.name)).toEqual(
		MASTER_PLACEHOLDERS.filter(([key]) => !cleared.includes(key)).map(([, name]) => name),
	);
	expect(layoutPlaceholders(tool)).toEqual(layouts);
	expect(await dialogSettings(tool, "master.master-layout")).toMatchObject(settings);
});

test("slides.master-layouts.insert-placeholder", async () => {
	const values = random("slides.master-layouts.insert-placeholder");
	const position = values.int(1, 3);
	const layout = USED[position - 1] ?? "";
	const [left, top] = [values.int(20, 500), values.int(20, 300)];
	const frame = {
		left,
		top,
		width: values.int(60, 940 - left),
		height: values.int(40, 520 - top),
	};
	const tool = await openFixture("deck.pptx");
	await tool.run("view.slide-master");
	await tool.run("master.select", { master: 1, layout });
	await tool.run("master.insert-placeholder", {
		kind: "picture",
		x: frame.left,
		y: frame.top,
		width: frame.width,
		height: frame.height,
	});
	await tool.run("master.close");
	await tool.run("slide.select", { slide: 3 });
	await tool.run("slide.new", { layout });
	const added = currentSlide(tool).objects.find((object) => object.placeholder === "pic");
	expect(added, "the new slide's picture placeholder").toBeDefined();
	if (added !== undefined) {
		expectFrame(added, frame);
		expect(textOf(added)).toBe("");
	}
	const before = slideAt(tool, position).objects.map((object) => object.placeholder);
	expect(before).not.toContain("pic");
	await tool.run("slide.select", { slide: position });
	await tool.run("slide.reset");
	const reset = slideAt(tool, position).objects.find((object) => object.placeholder === "pic");
	expect(reset, `slide ${position}'s picture placeholder after Reset`).toBeDefined();
	if (reset !== undefined) expectFrame(reset, frame);
});

test("slides.master-layouts.title-footers", async () => {
	const values = random("slides.master-layouts.title-footers");
	const deck = makeDeck(values);
	const tool = await openFile(deck.file);
	await tool.run("view.slide-master");
	await tool.run("master.select", { master: 1, layout: "Title and Content" });
	await tool.run("master.title", { on: false });
	await tool.run("master.footers", { on: false });
	const layout = tool
		.state()
		.presentation.masters[0]?.layouts.find((each) => each.name === "Title and Content");
	expect(layout?.objects.map((object) => object.placeholder)).toEqual(["obj"]);
	await tool.run("master.close");
	await tool.run("slide.select", { slide: 3 });
	await tool.run("slide.new", { layout: "Title and Content" });
	const placeholders = currentSlide(tool).objects.map((object) => object.placeholder);
	for (const kind of ["title", "dt", "ftr", "sldNum"]) expect(placeholders).not.toContain(kind);
	expect(textOf(objectNamed(tool, "Title 1", 2))).toBe(deck.titles[1]);
});

test("slides.master-layouts.hide-graphics", async () => {
	const values = random("slides.master-layouts.hide-graphics");
	const position = values.int(1, 3);
	const layout = USED[position - 1] ?? "";
	const [x, y] = [values.int(0, 800), values.int(0, 400)];
	const drawn = {
		shape: "Rectangle",
		x,
		y,
		toX: x + values.int(20, 150),
		toY: y + values.int(20, 130),
	};
	const tool = await openFixture("deck.pptx");
	await tool.run("view.slide-master");
	await tool.run("master.select", { master: 1 });
	const rectangle = String(await tool.run("shape.draw", drawn));
	await tool.run("master.select", { master: 1, layout });
	await tool.run("master.hide-background-graphics", { on: true });
	const hiding = tool.state().presentation.masters[0]?.layouts.find((each) => each.name === layout);
	expect(hiding?.graphics).not.toContain(rectangle);
	for (const each of [1, 2, 3]) {
		const graphics = slideAt(tool, each).graphics;
		if (each === position) expect(graphics, `slide ${each}`).not.toContain(rectangle);
		else expect(graphics, `slide ${each}`).toContain(rectangle);
	}
	const pptx = await savePptx(tool);
	const saved = savedMaster(pptx, 1).layouts.find((each) => each.name === layout);
	expect(saved?.xml.attributes.showMasterSp).toBe("0");
});

test("slides.master-layouts.master-selected", async () => {
	const values = random("slides.master-layouts.master-selected");
	const layout = values.pick(LAYOUTS).name;
	const tool = await openFixture("deck.pptx");
	await tool.run("view.slide-master");
	await tool.run("master.select", { master: 1 });
	expect(tool.state().disabled).toEqual(expect.arrayContaining(LAYOUT_COMMANDS));
	expect(tool.state().disabled).not.toContain("master.master-layout");
	await tool.run("master.select", { master: 1, layout });
	expect(tool.state().disabled).toContain("master.master-layout");
	for (const command of LAYOUT_COMMANDS) expect(tool.state().disabled).not.toContain(command);
});

test("slides.master-layouts.settings", async () => {
	const values = random("slides.master-layouts.settings");
	const command = "master.master-layout";
	const keys = MASTER_PLACEHOLDERS.map(([key]) => key);
	const tool = await openFixture("deck.pptx");
	await tool.run("view.slide-master");
	await tool.run("master.select", { master: 1 });
	expect(await dialogSettings(tool, command)).toMatchObject(
		Object.fromEntries(keys.map((key) => [key, true])),
	);
	const changed = Object.fromEntries(keys.map((key) => [key, false]));
	expect(await dialogSettings(tool, command, changed)).toMatchObject(changed);
	const deleted = values.pick(keys);
	await tool.run(command, { [deleted]: false });
	expect((await dialogSettings(tool, command))[deleted]).toBe(false);
});
