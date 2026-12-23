import { expect, test } from "vitest";
import { find, type Slides, savePptx, selectObjects, word } from "./support.ts";
import {
	boxOf,
	expectSettings,
	isOn,
	linkOf,
	openMade,
	savedShape,
	shapeIn,
	shapeLink,
} from "./support-text.ts";

/** Starts the show at the current slide, clicks `object` or moves the pointer onto it, and ends the show; resolves with the slide the editor then shows, the last one the show showed. */
async function showAfter(
	tool: Slides,
	event: "click" | "over",
	object: string,
): Promise<number | null> {
	await tool.run("show.from-current");
	await tool.run(event === "click" ? "show.click" : "show.hover", { object });
	await tool.run("show.end");
	return tool.state().current;
}

test("slides.actions.previous", async () => {
	const { deck, tool } = await openMade("slides.actions.previous");
	const box = boxOf(deck);
	await selectObjects(tool, 3, box.name);
	await tool.run("insert.action", {
		event: "click",
		action: "Hyperlink to",
		hyperlinkTo: "Previous Slide",
		highlight: true,
	});
	const link = shapeLink(await savedShape(tool, 3, box.name), "click");
	expect(link?.attributes.action).toBe("ppaction://hlinkshowjump?jump=previousslide");
	expect(isOn(link?.attributes.highlightClick), "highlightClick").toBe(true);
	expect(await showAfter(tool, "click", box.name)).toBe(2);
});

test("slides.actions.slide", async () => {
	const { values, deck, tool } = await openMade("slides.actions.slide");
	const box = boxOf(deck);
	const target = values.int(1, 2);
	await selectObjects(tool, 3, box.name);
	await tool.run("insert.action", { action: "Hyperlink to", hyperlinkTo: "Slide", slide: target });
	const pptx = await savePptx(tool);
	const link = shapeLink(shapeIn(pptx, 3, box.name), "click");
	expect(link?.attributes.action).toBe("ppaction://hlinksldjump");
	expect(linkOf(pptx, 3, link)?.target).toBe(pptx.slides[target - 1]?.path);
	expect(await showAfter(tool, "click", box.name)).toBe(target);
});

test("slides.actions.mouse-over", async () => {
	const { deck, tool } = await openMade("slides.actions.mouse-over");
	const box = boxOf(deck);
	await selectObjects(tool, 3, box.name);
	await tool.run("insert.action", {
		event: "over",
		action: "Hyperlink to",
		hyperlinkTo: "First Slide",
		playSound: true,
		sound: "Chime",
	});
	const shape = await savedShape(tool, 3, box.name);
	const hover = shapeLink(shape, "over");
	expect(hover?.attributes.action).toBe("ppaction://hlinkshowjump?jump=firstslide");
	expect(find(hover, "a:snd"), "a:snd in a:hlinkHover").toBeDefined();
	expect(shapeLink(shape, "click")).toBeUndefined();
	expect(await showAfter(tool, "over", box.name)).toBe(1);
});

test("slides.actions.none", async () => {
	const { values, deck, tool } = await openMade("slides.actions.none", { slides: 4 });
	const box = boxOf(deck);
	const url = `https://example.com/${word(values).toLowerCase()}`;
	await selectObjects(tool, 3, box.name);
	await tool.run("insert.action", {
		event: "click",
		action: "Hyperlink to",
		hyperlinkTo: "URL",
		url,
	});
	expect(shapeLink(await savedShape(tool, 3, box.name), "click")).toBeDefined();
	await tool.run("insert.action", { event: "click", action: "None" });
	expect(shapeLink(await savedShape(tool, 3, box.name), "click")).toBeUndefined();
	// A click on an empty part of slide 3 goes on to slide 4, the next one.
	expect(await showAfter(tool, "click", box.name)).toBe(4);
});

test("slides.actions.settings", async () => {
	const { values, deck, tool } = await openMade("slides.actions.settings");
	const hyperlinkTo = values.pick([
		"Previous Slide",
		"First Slide",
		"Last Slide",
		"Last Slide Viewed",
		"End Show",
	]);
	await selectObjects(tool, 3, boxOf(deck).name);
	await expectSettings(
		tool,
		"insert.action",
		{ action: "None", hyperlinkTo: "Next Slide", playSound: false, highlight: false },
		{ action: "Hyperlink to", hyperlinkTo, playSound: true, highlight: true },
	);
});
