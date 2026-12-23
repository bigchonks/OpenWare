import { expect, test } from "vitest";
import { expectNear, makeDeck, openFile, random, TOLERANCE } from "./support.ts";
import { changedSpec, exported, readGif, remade, stem } from "./support-review.ts";

// The tests package cannot decode a GIF's pixels, so these read the frames' sizes, counts and
// timings from the file's headers; what a frame shows is left to the owner's narrowing of the
// criteria (see parts/H-tests.md).

/** Each GIF Quality's picture size for a 16:9 slide. */
const QUALITY = {
	"extra-large": [1920, 1080],
	large: [1280, 720],
	medium: [853, 480],
	small: [427, 240],
} as const;

const delays = (gif: ReturnType<typeof readGif>) => gif.frames.map((frame) => frame.delay);

test("slides.export-gif.default", async () => {
	const deck = makeDeck(random("slides.export-gif.default"));
	const tool = await openFile(deck.file);
	const file = await exported(tool, { format: "gif" });
	expect(file.name).toBe(`${stem(deck)}.gif`);
	const gif = readGif(file.bytes);
	expect([gif.width, gif.height]).toEqual([853, 480]);
	expect(gif.loops, "loops forever").toBe(0);
	expect(delays(gif)).toEqual([1, 1, 1]);
});

test("slides.export-gif.quality", async () => {
	const values = random("slides.export-gif.quality");
	const quality = values.pick(["large", "small"] as const);
	const seconds = values.int(150, 400) / 100;
	const deck = makeDeck(values);
	const tool = await openFile(deck.file);
	const gif = readGif((await exported(tool, { format: "gif", quality, seconds })).bytes);
	expect([gif.width, gif.height]).toEqual([...QUALITY[quality]]);
	expect(delays(gif)).toEqual([seconds, seconds, seconds]);
});

test("slides.export-gif.range", async () => {
	const values = random("slides.export-gif.range");
	const count = values.int(4, 6);
	const first = values.int(2, count - 1);
	const last = values.int(first + 1, count);
	const deck = makeDeck(values, { slides: count });
	const tool = await openFile(deck.file);
	const gif = readGif((await exported(tool, { format: "gif", first, last })).bytes);
	expect(gif.frames).toHaveLength(last - first + 1);
});

test("slides.export-gif.transparent", async () => {
	const deck = makeDeck(random("slides.export-gif.transparent"));
	const tool = await openFile(deck.file);
	const gif = readGif((await exported(tool, { format: "gif", transparent: true })).bytes);
	expect(gif.frames).toHaveLength(3);
	// An encoder may make later frames' unchanged pixels transparent on its own, but the first
	// frame has a transparent colour only when the background is left transparent.
	expect(gif.frames[0]?.transparent, "frame 1 has a transparent colour").toBe(true);
	expect(gif.frames[2]?.transparent, "frame 3 has a transparent colour").toBe(true);
});

test("slides.export-gif.hidden", async () => {
	const made = makeDeck(random("slides.export-gif.hidden"));
	const deck = remade(
		made,
		changedSpec(made, (slide, position) => (position === 2 ? { ...slide, hidden: true } : slide)),
	);
	const tool = await openFile(deck.file);
	const gif = readGif((await exported(tool, { format: "gif" })).bytes);
	expect(gif.frames).toHaveLength(2);
});

test("slides.export-gif.transition", async () => {
	const values = random("slides.export-gif.transition");
	const fade = values.int(4, 15) / 10;
	const transition = `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" Requires="p14"><p:transition spd="slow" p14:dur="${fade * 1000}"><p:fade/></p:transition></mc:Choice><mc:Fallback><p:transition spd="slow"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>`;
	const made = makeDeck(values);
	const deck = remade(
		made,
		changedSpec(made, (slide, position) => (position === 2 ? { ...slide, transition } : slide)),
	);
	const tool = await openFile(deck.file);
	const gif = readGif((await exported(tool, { format: "gif" })).bytes);
	const total = delays(gif).reduce((sum, delay) => sum + delay, 0);
	expectNear(total, 3 + fade, (3 + fade) * TOLERANCE.share, "the GIF's length in seconds");
	expect(gif.frames.length).toBeGreaterThan(3);
	expectNear(gif.frames[0]?.delay, 1, 0.01, "slide 1's frame");
});
