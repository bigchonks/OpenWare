import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

let session: Awaited<ReturnType<typeof createSession>>;

/** A picture of 300 x 150 pt. */
const LOGO = {
	name: "logo.svg",
	bytes: new Uint8Array(strToU8('<svg width="400" height="200"/>')),
};

const drawn = () => session.state().objects[0];
const problem = () => session.state().problem;

async function documentXml(): Promise<string> {
	const files = unzipSync((await session.save()).bytes);
	return strFromU8(files["word/document.xml"] ?? new Uint8Array());
}

/** Opens the document as it is saved with its text changed, and selects its picture. */
async function reopenWith(change: (xml: string) => string): Promise<void> {
	const files = unzipSync((await session.save()).bytes);
	files["word/document.xml"] = strToU8(change(await documentXml()));
	await session.open([{ name: "changed.docx", bytes: zipSync(files) }]);
	await session.run("object.select", { objects: ["Picture 1"] });
}

beforeEach(async () => {
	session = await createSession();
	await session.run("insert.pictures", { files: [LOGO] });
});

test("A crop is one step of Undo, stands after the image and can be repeated", async () => {
	await session.run("picture.crop", { left: 60, top: 15 });
	expect(drawn()).toMatchObject({ width: 240, height: 135 });
	expect(session.state().undo[0]).toBe("Crop");
	expect(await documentXml()).toMatch(
		/<a:blip [^>]*(\/>|>.*<\/a:blip>)<a:srcRect l="20000" t="10000"\/>/,
	);
	await session.run("edit.repeat");
	expect(drawn()).toMatchObject({ width: 180, height: 120 });
	await session.run("edit.undo");
	await session.run("edit.undo");
	expect(drawn()).toMatchObject({ width: 300, picture: { pictureWidth: 300, offsetX: 0 } });
});

test("A crop that moves no edge changes nothing", async () => {
	const { undo } = session.state();
	await session.run("picture.crop");
	await session.run("picture.crop-fill");
	expect(session.state().undo).toEqual(undo);
});

test("What a crop keeps of a floating picture stays where it is", async () => {
	await session.run("arrange.wrap", { style: "square" });
	const { left = 0, top = 0 } = drawn() ?? {};
	await session.run("picture.crop", { left: 50, bottom: 30 });
	expect(drawn()?.left).toBeCloseTo(left + 50, 1);
	expect(drawn()?.top).toBeCloseTo(top, 1);
	await session.run("picture.crop-position", { cropLeft: 100, cropTop: 90 });
	expect(drawn()?.left).toBeCloseTo(100, 1);
	expect(drawn()?.top).toBeCloseTo(90, 1);
	expect(drawn()?.width).toBeCloseTo(250, 1);
});

test("A mirrored picture is cropped at the edge that shows", async () => {
	await session.run("arrange.flip-horizontal");
	await session.run("picture.crop", { left: 60 });
	expect(await documentXml()).toContain('<a:srcRect r="20000"/>');
	expect(drawn()?.picture?.offsetX).toBeCloseTo(-30, 1);
});

test("The pane moves and scales the picture inside its frame", async () => {
	await session.run("picture.crop-position", { offsetX: 30, pictureWidth: 600 });
	expect(drawn()).toMatchObject({ width: 300, height: 150 });
	expect(drawn()?.picture?.pictureWidth).toBeCloseTo(600, 1);
	expect(drawn()?.picture?.offsetX).toBeCloseTo(30, 1);
	expect(await documentXml()).toContain('<a:srcRect l="20000" r="30000"/>');
});

test("Crop mode ends with another selection and with a picture that cannot change", async () => {
	const isCropping = () => drawn()?.picture?.cropping;
	await session.run("picture.crop-mode");
	expect(isCropping()).toBe(true);
	await session.run("select.none");
	await session.run("object.select", { objects: ["Picture 1"] });
	expect(isCropping()).toBe(false);
	await session.run("picture.aspect-ratio", { ratio: "16:9" });
	expect(isCropping()).toBe(true);
	await session.run("picture.crop-mode");
	expect(isCropping()).toBe(false);
});

test("Several pictures take a shape together, and none is cropped then", async () => {
	await session.run("insert.pictures", { files: [LOGO] });
	await session.run("object.select", { objects: ["Picture 1", "Picture 2"] });
	expect(session.state().disabled).toContain("picture.crop");
	await session.run("picture.crop-to-shape", { shape: "Heart" });
	expect((await documentXml()).match(/prst="heart"/g)).toHaveLength(2);
	await expect(session.run("picture.crop-to-shape", { shape: "Line" })).rejects.toThrow(
		"There is no shape named Line.",
	);
});

test("Lengths that no crop can have are problems that change nothing", async () => {
	const before = await documentXml();
	for (const args of [{ left: 300 }, { right: -1500 }, { top: Number.NaN }, { bottom: "9" }]) {
		await expect(session.run("picture.crop", args)).rejects.toThrow();
		expect(problem()).not.toBeNull();
	}
	for (const args of [{ pictureWidth: 0 }, { cropHeight: -4 }, { offsetX: 1e9 }, { cropTop: 1 }]) {
		await expect(session.run("picture.crop-position", args)).rejects.toThrow();
	}
	expect(await documentXml()).toBe(before);
});

test("A file whose crop leaves nothing, or goes on for ever, shows its picture", async () => {
	const crops = ['<a:srcRect l="70000" r="40000"/>', '<a:srcRect l="-9e300" t="x"/>'];
	for (const crop of crops) {
		await reopenWith((xml) =>
			xml.replace(/<a:srcRect[^>]*>/, "").replace("<a:stretch", `${crop}<a:stretch`),
		);
		expect(drawn()?.width).toBeCloseTo(300, 1);
		expect(Number.isFinite(drawn()?.picture?.pictureWidth)).toBe(true);
		await session.save({ format: "pdf" });
	}
});
