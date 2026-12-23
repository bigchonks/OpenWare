import { expect, test } from "vitest";
import type { SlidesGreyscaleSetting } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	find,
	makeDeck,
	objectNamed,
	openFile,
	openFixture,
	random,
	savePptx,
	selectObjects,
	shapeNamed,
} from "./support.ts";
import { savedSlide } from "./support-design.ts";
import { printed } from "./support-files.ts";
import { boxAndCircle, expectPage, holds } from "./support-review.ts";

/** Each setting with the bwMode OOXML saves it as. */
const SETTINGS: readonly (readonly [SlidesGreyscaleSetting, string])[] = [
	["automatic", "auto"],
	["greyscale", "gray"],
	["light-greyscale", "ltGray"],
	["inverse-greyscale", "invGray"],
	["grey-with-white-fill", "grayWhite"],
	["black-with-greyscale-fill", "blackGray"],
	["black-with-white-fill", "blackWhite"],
	["black", "black"],
	["white", "white"],
	["dont-show", "hidden"],
];

test("slides.greyscale.view", async () => {
	const values = random("slides.greyscale.view");
	const deck = makeDeck(values);
	const [box] = deck.shapes;
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("view.colour-mode", { mode: "greyscale" });
	expect(tool.state().colourMode).toBe("greyscale");
	expect(tool.state().menus.slice(0, 2)).toEqual(["Greyscale", "File"]);
	const pptx = await savePptx(tool);
	const fill = shapeNamed(savedSlide(pptx, 3), box?.name ?? "").fill;
	expect(fill?.colour).toMatchObject({ kind: "scheme", value: "accent1" });
	await tool.run("view.colour-mode", { mode: "colour" });
	expect(tool.state().colourMode).toBe("colour");
	expect(tool.state().menus).not.toContain("Greyscale");
});

test("slides.greyscale.setting", async () => {
	const values = random("slides.greyscale.setting");
	const deck = makeDeck(values);
	const [box] = deck.shapes;
	const [setting, bwMode] = values.pick(SETTINGS.filter(([each]) => each !== "automatic"));
	const tool = await openFile(deck.file);
	await tool.run("view.colour-mode", { mode: "greyscale" });
	await selectObjects(tool, 3, box?.name ?? "");
	await tool.run("object.greyscale-setting", { setting });
	expect(objectNamed(tool, box?.name ?? "", 3).greyscale).toBe(setting);
	const pptx = await savePptx(tool);
	const saved = shapeNamed(savedSlide(pptx, 3), box?.name ?? "");
	expect(find(saved.xml, "p:spPr")?.attributes.bwMode).toBe(bwMode);
	expect(saved.fill?.colour).toMatchObject({ kind: "scheme", value: "accent1" });
});

test("slides.greyscale.black-and-white", async () => {
	const values = random("slides.greyscale.black-and-white");
	const deck = makeDeck(values);
	const [, circle] = deck.shapes;
	const name = circle?.name ?? "";
	const tool = await openFile(deck.file);
	await tool.run("view.colour-mode", { mode: "black-and-white" });
	expect(tool.state().menus.slice(0, 2)).toEqual(["Black and White", "File"]);
	await selectObjects(tool, 3, name);
	await tool.run("object.greyscale-setting", { setting: "dont-show" });
	await tool.run("view.colour-mode", { mode: "colour" });
	const shown = objectNamed(tool, name, 3);
	expect(shown.hidden).toBe(false);
	expect(shown.fill.colour?.hex).toBe("#EA580C");
	const pptx = await savePptx(tool);
	expect(find(shapeNamed(savedSlide(pptx, 3), name).xml, "p:spPr")?.attributes.bwMode).toBe(
		"hidden",
	);
});

test("slides.greyscale.print", async () => {
	const deck = makeDeck(random("slides.greyscale.print"));
	const [box] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	await tool.run("view.colour-mode", { mode: "greyscale" });
	await selectObjects(tool, 3, box.name);
	await tool.run("object.greyscale-setting", { setting: "dont-show" });
	await tool.run("view.colour-mode", { mode: "colour" });
	for (const colour of ["colour", "greyscale", "black-and-white"]) {
		const { pdf } = await printed(tool, { range: "current", colour });
		expect(pdf.pages).toHaveLength(1);
		expectPage(pdf, 0, [deck.titles[2] ?? ""]);
		expect(holds(pdf.pages[0], box.text), `${colour} holds ${box.text}`).toBe(colour === "colour");
	}
});

test("slides.greyscale.unavailable", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("view.outline");
	expect(tool.state().disabled).toContain("view.colour-mode");
});
