import { expect, test } from "vitest";
import type { SlideObject } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	descendants,
	find,
	makeDeck,
	openFile,
	random,
	type Slides,
	savePptx,
	slideAt,
	slideNames,
} from "./support.ts";
import { showOf } from "./support-show.ts";

/** The zooms on the slide at `position`, back to front. */
function zoomsOn(tool: Slides, position: number): SlideObject[] {
	return slideAt(tool, position).objects.filter((object) => object.kind === "zoom");
}

test("slides.zoom-links.slide", async () => {
	const values = random("slides.zoom-links.slide");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const [current = 1, target = 2] = values.shuffle(deck.titles.map((_, index) => index + 1));
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: current });
	expect(tool.state().disabled).toContain("insert.section-zoom");
	await tool.run("insert.slide-zoom", { slides: [target] });
	const zooms = zoomsOn(tool, current);
	expect(zooms).toHaveLength(1);
	expect(zooms[0]?.zoom).toMatchObject({ kind: "slide", slide: target, returnToZoom: false });
	const pptx = await savePptx(tool);
	const slide = pptx.slides[current - 1];
	const links = descendants(slide?.xml, "mc:Fallback")
		.flatMap((fallback) => descendants(fallback, "p:pic"))
		.map((picture) => find(picture, "p:nvPicPr/p:cNvPr/a:hlinkClick")?.attributes["r:id"])
		.map((id) => pptx.relationships(slide?.path ?? "").find((each) => each.id === id)?.target);
	expect(links, "the slides the picture fallbacks link to").toEqual([
		pptx.slides[target - 1]?.path,
	]);
});

test("slides.zoom-links.show", async () => {
	const values = random("slides.zoom-links.show");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const last = deck.titles.length;
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("insert.slide-zoom", { slides: [last] });
	const zoom = zoomsOn(tool, 1)[0]?.name ?? "";
	await tool.run("show.from-beginning");
	await tool.run("show.click", { object: zoom });
	expect(showOf(tool)).toMatchObject({ slide: last, screen: "slide" });
	await tool.run("show.next");
	expect(showOf(tool).screen).toBe("end");
	await tool.run("show.end");
	await tool.run("slide.select", { slide: 1 });
	await tool.run("object.select", { objects: [zoom] });
	await tool.run("show.zoom-return", { on: true });
	expect(zoomsOn(tool, 1)[0]?.zoom?.returnToZoom).toBe(true);
	await tool.run("show.from-beginning");
	await tool.run("show.click", { object: zoom });
	expect(showOf(tool).slide).toBe(last);
	await tool.run("show.next");
	expect(showOf(tool)).toMatchObject({ slide: 1, screen: "slide" });
	await tool.run("show.next");
	expect(showOf(tool)).toMatchObject({ slide: 2, screen: "slide" });
});

test("slides.zoom-links.summary", async () => {
	const values = random("slides.zoom-links.summary");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	// Two slides side by side, after the first: the first chosen one's section holds it alone.
	const first = values.int(2, deck.titles.length - 1);
	const tool = await openFile(deck.file);
	await tool.run("insert.summary-zoom", { slides: [first, first + 1] });
	expect(tool.state().slides).toHaveLength(deck.titles.length + 1);
	expect(zoomsOn(tool, first)).toHaveLength(2);
	expect(slideNames(tool).slice(first, first + 2)).toEqual(deck.titles.slice(first - 1, first + 1));
	const sections = [first, first + 1, first + 2].map((position) => slideAt(tool, position).section);
	expect(sections[1], "the old first chosen slide's section").not.toBeNull();
	expect(sections[1], "the old first chosen slide starts a section").not.toBe(sections[0]);
	expect(sections[2], "the old second chosen slide's section").not.toBeNull();
	expect(sections[2], "the old second chosen slide starts a section").not.toBe(sections[1]);
	await tool.run("slide.select", { slide: first });
	await tool.run("show.from-current");
	await tool.run("show.click", { object: zoomsOn(tool, first)[0]?.name ?? "" });
	expect(showOf(tool)).toMatchObject({ slide: first + 1, screen: "slide" });
	await tool.run("show.next");
	expect(showOf(tool)).toMatchObject({ slide: first, screen: "slide" });
});
