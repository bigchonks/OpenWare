import { expect, test } from "vitest";
import { makeDeck, newPresentation, openFile, random, unzip } from "./support.ts";
import {
	boxAndCircle,
	centre,
	clearOfText,
	colourAt,
	colourAtPoint,
	decodePng,
	exported,
	jpegSize,
	type Picture,
	stem,
} from "./support-review.ts";

/** Pixels per point for a 16:9 slide exported at 1280 x 720 px. */
const SCALE = 4 / 3;

/** How many pixels of two pictures of one size differ by more than `tolerance` in a channel. */
function differing(a: Picture, b: Picture, tolerance: number): number {
	let count = 0;
	for (let at = 0; at < a.rgba.length; at += 4) {
		const channels = [0, 1, 2, 3].map((c) =>
			Math.abs((a.rgba[at + c] ?? 0) - (b.rgba[at + c] ?? 0)),
		);
		if (Math.max(...channels) > tolerance) count++;
	}
	return count;
}

test("slides.export-images.png", async () => {
	const deck = makeDeck(random("slides.export-images.png"));
	const [box, circle] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	const file = await exported(tool, { format: "png", slides: "current" });
	expect(file.name).toBe(`${stem(deck)}.png`);
	const picture = decodePng(file.bytes);
	expect([picture.width, picture.height]).toEqual([1280, 720]);
	expect(colourAtPoint(picture, centre(circle), SCALE), "the second shape's centre").toBe(
		"#EA580C",
	);
	expect(colourAtPoint(picture, clearOfText(box), SCALE), "inside the first shape").toBe("#2563EB");
	expect(colourAt(picture, 20, 700), "the background").toBe("#FFFFFF");
});

test("slides.export-images.all", async () => {
	const deck = makeDeck(random("slides.export-images.all"));
	const tool = await openFile(deck.file);
	const file = await exported(tool, { format: "png" });
	expect(file.name).toBe(`${stem(deck)}.zip`);
	const files = unzip(file.bytes);
	expect([...files.keys()].sort()).toEqual(["Slide1.png", "Slide2.png", "Slide3.png"]);
	const pictures = ["Slide1.png", "Slide2.png", "Slide3.png"].map((name) =>
		decodePng(files.get(name) ?? new Uint8Array()),
	);
	for (const picture of pictures) expect([picture.width, picture.height]).toEqual([1280, 720]);
	await tool.run("slide.select", { slide: 3 });
	const alone = decodePng((await exported(tool, { format: "png", slides: "current" })).bytes);
	const third = pictures[2];
	if (third === undefined) throw new Error("There is no third picture");
	expect(differing(third, alone, 2), "pixels that differ from Just This One's").toBe(0);
});

test("slides.export-images.size", async () => {
	const deck = makeDeck(random("slides.export-images.size"));
	const [, circle] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	const file = await exported(tool, { format: "png", slides: "current", width: 1920 });
	const picture = decodePng(file.bytes);
	expect([picture.width, picture.height]).toEqual([1920, 1080]);
	expect(colourAtPoint(picture, centre(circle), 2), "the second shape's centre").toBe("#EA580C");
});

test("slides.export-images.jpeg", async () => {
	const deck = makeDeck(random("slides.export-images.jpeg"));
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	const file = await exported(tool, { format: "jpeg", slides: "current" });
	expect(file.name).toBe(`${stem(deck)}.jpg`);
	expect(jpegSize(file.bytes)).toEqual({ width: 1280, height: 720 });
});

test("slides.export-images.clean", async () => {
	const tool = await newPresentation();
	await tool.run("object.select", { objects: ["Title 1"] });
	const picture = decodePng((await exported(tool, { format: "png", slides: "current" })).bytes);
	expect([picture.width, picture.height]).toEqual([1280, 720]);
	const white = { width: 1280, height: 720, rgba: new Uint8Array(1280 * 720 * 4).fill(255) };
	expect(differing(picture, white, 0), "pixels that are not an opaque #FFFFFF").toBe(0);
});
