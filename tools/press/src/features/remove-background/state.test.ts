import { strFromU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { pngFile } from "../../model/png-file.ts";
import { readPixels } from "../../model/read-pixels.ts";

let session: Awaited<ReturnType<typeof createSession>>;

const WHITE = [255, 255, 255, 255];
const RED = [255, 0, 0, 255];

/** The pixels along a side of the picture, a red square on white from its fourth pixel to its ninth. */
const SIDE = 12;
const isRed = (at: number) => at >= 3 && at < 9;

/** The points of a pixel in a picture of 96 pixels in an inch. */
const POINTS = 0.75;

async function subject(): Promise<Uint8Array> {
	const pixels = Array.from({ length: SIDE * SIDE }, (_, pixel) =>
		isRed(pixel % SIDE) && isRed(Math.floor(pixel / SIDE)) ? RED : WHITE,
	);
	return pngFile({ width: SIDE, height: SIDE, data: Uint8ClampedArray.from(pixels.flat()) });
}

const problem = () => session.state().problem;
const undone = () => session.state().undo;
const isOn = () => !session.state().disabled.includes("picture.keep-changes");
const attempt = (id: string, args: Record<string, unknown>) =>
	session.run(id, args).catch(() => undefined);

/** Clicks a pixel of the picture to keep or remove what is there. */
const click = (mark: string, column: number, row: number) =>
	session.run("picture.mark-area", {
		mark,
		x: (column + 0.5) * POINTS,
		y: (row + 0.5) * POINTS,
	});

async function savedFiles() {
	return unzipSync((await session.save()).bytes);
}

async function documentXml(): Promise<string> {
	return strFromU8((await savedFiles())["word/document.xml"] ?? new Uint8Array());
}

/** The opacity of a pixel in the image that the saved picture shows. */
async function opacity(column: number, row: number): Promise<number | undefined> {
	const files = await savedFiles();
	const [, id] = /<a:blip [^>]*r:embed="([^"]*)"/.exec(await documentXml()) ?? [];
	const relationships = strFromU8(files["word/_rels/document.xml.rels"] ?? new Uint8Array());
	const own = relationships.split("<Relationship ").find((each) => each.includes(`Id="${id}"`));
	const [, path = ""] = /Target="\/?([^"]*)"/.exec(own ?? "") ?? [];
	const pixels = await readPixels(files[path] ?? new Uint8Array(), { most: SIDE });
	return pixels?.data[(row * SIDE + column) * 4 + 3];
}

async function removeBackground(): Promise<void> {
	await session.run("picture.remove-background");
	await session.run("picture.keep-changes");
}

beforeEach(async () => {
	session = await createSession();
	await session.run("insert.pictures", {
		files: [{ name: "subject.png", bytes: await subject() }],
	});
});

test("Keeping is one step of Undo, and starting and marking are none", async () => {
	const steps = undone().length;
	await session.run("picture.remove-background");
	await click("remove", 5, 5);
	expect(undone()).toHaveLength(steps);
	await session.run("picture.keep-changes");
	expect(undone()).toHaveLength(steps + 1);
	expect(undone()[0]).toBe("Remove Background");
	expect(isOn()).toBe(false);
	expect(await opacity(5, 5)).toBe(0);
	await session.run("edit.undo");
	expect(await opacity(0, 0)).toBe(255);
});

test("A later mark wins over an earlier one", async () => {
	await session.run("picture.remove-background");
	await click("keep", 0, 0);
	await click("remove", 5, 5);
	await click("keep", 5, 5);
	await click("remove", 11, 11);
	await session.run("picture.keep-changes");
	expect(await opacity(0, 0)).toBe(0);
	expect(await opacity(5, 5)).toBe(255);
	expect(await documentXml()).toContain(
		'<a14:backgroundRemoval t="25000" b="75000" l="25000" r="75000"><a14:foregroundMark',
	);
});

test("Starting again goes on from what was kept, and keeping that is no step", async () => {
	await session.run("picture.remove-background");
	await click("keep", 0, 0);
	await click("remove", 5, 5);
	await session.run("picture.keep-changes");
	const [steps, xml] = [undone().length, await documentXml()];
	await removeBackground();
	expect(undone()).toHaveLength(steps);
	expect(await documentXml()).toBe(xml);
	await session.run("picture.remove-background");
	await click("keep", 5, 5);
	await session.run("picture.keep-changes");
	expect(await documentXml()).not.toContain("a14:backgroundRemoval");
	expect(await opacity(5, 5)).toBe(255);
});

test("Discarding changes nothing where no background was removed before", async () => {
	const before = await documentXml();
	await session.run("picture.remove-background");
	await session.run("picture.discard-changes");
	expect(isOn()).toBe(false);
	expect(await documentXml()).toBe(before);
});

test("Corrections stay beside a removed background, and both come back when the file is opened again", async () => {
	await session.run("picture.corrections", { brightness: 20 });
	await removeBackground();
	await session.run("picture.corrections", { contrast: 40 });
	const { bytes } = await session.save();
	await session.open([{ name: "again.docx", bytes: zipSync(unzipSync(bytes)) }]);
	await session.run("object.select", { objects: ["Picture 1"] });
	expect(session.state().objects[0]?.picture?.brightness).toBe(20);
	expect(await opacity(0, 0)).toBe(0);
	await session.run("picture.remove-background");
	await session.run("picture.discard-changes");
	expect(await opacity(0, 0)).toBe(255);
	expect(await documentXml()).toContain('bright="20000" contrast="40000"');
});

test("Another picture in its place has its own background", async () => {
	await removeBackground();
	await session.run("picture.change", {
		files: [{ name: "other.png", bytes: await subject() }],
	});
	expect(await opacity(0, 0)).toBe(255);
	expect(await documentXml()).not.toContain("a14:backgroundRemoval");
});

test("Selecting something else and cropping end it without a change", async () => {
	const before = await documentXml();
	await session.run("picture.remove-background");
	await session.run("picture.crop-mode", { on: true });
	expect(isOn()).toBe(false);
	await session.run("picture.remove-background");
	expect(isOn()).toBe(true);
	await session.run("select.none");
	expect(isOn()).toBe(false);
	expect(await documentXml()).toBe(before);
});

test("A mark that is no mark or is outside the picture is a problem", async () => {
	await session.run("picture.remove-background");
	await attempt("picture.mark-area", { mark: "erase", x: 1, y: 1 });
	expect(problem()).toBe("mark must be one of keep, remove.");
	for (const args of [{}, { x: 1e9, y: 1 }, { x: 1, y: "1" }, { x: 1, y: 1, toX: -5 }]) {
		await attempt("picture.mark-area", { mark: "keep", ...args });
		expect(problem()).toBe("Click a point inside the picture.");
	}
	expect(isOn()).toBe(true);
});
