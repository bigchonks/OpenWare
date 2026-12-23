import { expect, test } from "vitest";
import { decodePng, type PngPixels } from "../../harness/office/pictures.ts";
import { type DocxObject, descendants, objectNamed, type Press, random } from "./support.ts";
import {
	expectSize,
	imageEffects,
	type MadeSubject,
	makeSubject,
	newWithPictures,
	openPicture,
	POINTS_PER_PIXEL,
	savePicture,
} from "./support-media.ts";

const ENDS = ["picture.mark-area", "picture.keep-changes", "picture.discard-changes"];

const removals = (object: DocxObject) =>
	imageEffects(object).filter((effect) => effect.name === "a14:backgroundRemoval");

/** A new document with `subject` inserted, selected and its background removed and kept. */
async function removed(subject: MadeSubject): Promise<Press> {
	const tool = await newWithPictures(subject.file);
	await tool.run("picture.remove-background");
	await tool.run("picture.keep-changes");
	return tool;
}

const frameOf = ({ size }: MadeSubject) => ({
	width: size * POINTS_PER_PIXEL,
	height: size * POINTS_PER_PIXEL,
});

/** Whether a saved picture has a pixel that is not opaque. */
function anyClear(pixels: PngPixels): boolean {
	for (let y = 0; y < pixels.height; y++) {
		for (let x = 0; x < pixels.width; x++) if (pixels.alpha(x, y) < 255) return true;
	}
	return false;
}

test("press.remove-background.automatic", async () => {
	const subject = makeSubject(random("press.remove-background.automatic"));
	const { size, outside, inside } = subject;
	const tool = await removed(subject);
	expectSize(objectNamed(tool, "Picture 1"), frameOf(subject));
	const { object, image } = await savePicture(tool);
	expect(image.info).toEqual({ format: "png", width: size, height: size });
	const pixels = decodePng(image.bytes);
	expect(pixels.alpha(outside, outside), "the background's alpha").toBe(0);
	expect(pixels.alpha(inside, inside), "the square's alpha").toBe(255);
	expect(pixels.colour(inside, inside), "the square's colour").toBe(subject.subject);
	expect(removals(object), "a14:backgroundRemoval").toHaveLength(1);
});

test("press.remove-background.marks", async () => {
	const values = random("press.remove-background.marks");
	const { tool, picture } = await openPicture(values);
	const { width, height } = picture.frame;
	const takesLeft = values.pick([true, false]);
	const [out, kept] = takesLeft ? [0, 0.5] : [0.5, 0];
	const y = height * values.float(0.3, 0.7);
	const mark = (half: number) => ({
		x: width * (half + 0.2),
		y,
		toX: width * (half + 0.3),
		toY: y,
	});
	await tool.run("picture.remove-background");
	await tool.run("picture.mark-area", { mark: "remove", ...mark(out) });
	await tool.run("picture.mark-area", { mark: "keep", ...mark(kept) });
	await tool.run("picture.keep-changes");
	const { object, image } = await savePicture(tool);
	const pixels = decodePng(image.bytes);
	const across = (half: number) => image.info.width * (half + 0.25);
	const middle = image.info.height / 2;
	expect(pixels.alpha(across(out), middle), "the half marked to remove").toBe(0);
	expect(pixels.alpha(across(kept), middle), "the half marked to keep").toBe(255);
	expect(pixels.colour(across(kept), middle), "its colour").toBe(
		takesLeft ? picture.right : picture.left,
	);
	const [removal] = removals(object);
	expect(descendants(removal, "a14:backgroundMark"), "a14:backgroundMark").toHaveLength(1);
	expect(descendants(removal, "a14:foregroundMark"), "a14:foregroundMark").toHaveLength(1);
});

test("press.remove-background.discard", async () => {
	const tool = await removed(makeSubject(random("press.remove-background.discard")));
	await tool.run("picture.remove-background");
	await tool.run("picture.discard-changes");
	const { object, image } = await savePicture(tool);
	expect(anyClear(decodePng(image.bytes)), "a transparent pixel").toBe(false);
	expect(removals(object), "a14:backgroundRemoval").toEqual([]);
});

test("press.remove-background.disabled", async () => {
	const { tool } = await openPicture(random("press.remove-background.disabled"));
	expect(tool.state().disabled).toEqual(expect.arrayContaining(ENDS));
	await tool.run("picture.remove-background");
	const { disabled } = tool.state();
	expect(ENDS.filter((command) => disabled.includes(command))).toEqual([]);
});

test("press.remove-background.reset", async () => {
	const subject = makeSubject(random("press.remove-background.reset"));
	const { outside } = subject;
	const tool = await removed(subject);
	await tool.run("picture.reset");
	const pixels = decodePng((await savePicture(tool)).image.bytes);
	expect(pixels.alpha(outside, outside), "the background's alpha").toBe(255);
	expect(pixels.colour(outside, outside), "the background's colour").toBe(subject.background);
	expectSize(objectNamed(tool, "Picture 1"), frameOf(subject));
});
