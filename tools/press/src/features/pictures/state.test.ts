import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

let session: Awaited<ReturnType<typeof createSession>>;

/** The head of a PNG picture of a size, and its end: all that Press reads of one. */
function png(width: number, height: number) {
	const bytes = new Uint8Array(45);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	bytes.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, width);
	view.setUint32(20, height);
	bytes.set([0x49, 0x45, 0x4e, 0x44], 37);
	return { name: "photo.png", bytes };
}

const LOGO = {
	name: "logo.svg",
	// In the realm of the tests, which jsdom's encoder is not.
	bytes: new Uint8Array(strToU8('<svg width="200" height="100"/>')),
};

const insert = (...files: object[]) => session.run("insert.pictures", { files });
const names = () => session.state().objects.map(({ name }) => name);
const drawn = () => session.state().objects[0];
const text = () => {
	const [block] = session.state().body;
	return block?.kind === "paragraph" ? block.runs.map((run) => run.text).join("") : "";
};

async function savedFiles(): Promise<Record<string, Uint8Array>> {
	return unzipSync((await session.save()).bytes);
}

async function documentXml(): Promise<string> {
	return strFromU8((await savedFiles())["word/document.xml"] ?? new Uint8Array());
}

/** Opens the document as it is saved with its text changed, and selects its picture. */
async function reopenWith(change: (xml: string) => string): Promise<void> {
	const files = await savedFiles();
	files["word/document.xml"] = strToU8(change(await documentXml()));
	await session.open([{ name: "changed.docx", bytes: zipSync(files) }]);
	await session.run("object.select", { objects: ["Picture 1"] });
}

beforeEach(async () => {
	session = await createSession();
});

test("Inserting several is one step of Undo, and Repeat puts them after those", async () => {
	await insert(png(40, 40), LOGO);
	expect(session.state().undo).toEqual(["Insert Picture"]);
	expect(session.state().menus).toContain("Picture");
	await session.run("edit.repeat");
	expect(names()).toEqual(["Picture 1", "Picture 2", "Picture 3", "Picture 4"]);
	await session.run("edit.undo");
	await session.run("edit.undo");
	expect(names()).toEqual([]);
	expect(session.state().menus).not.toContain("Picture");
});

test("The saved file opens with the same pictures", async () => {
	await insert(png(40, 40), LOGO);
	const before = session.state().objects;
	const { bytes } = await session.save();
	await session.open([{ name: "pictures.docx", bytes }]);
	expect(session.state().objects).toEqual(before);
});

test("A picture goes after the selected object and not over it", async () => {
	await session.run("text.type", { text: "ab" });
	await session.run("text.place", { paragraph: 1, offset: 1 });
	await insert(png(40, 40));
	await insert(LOGO);
	expect(text()).toBe("a\uFFFC\uFFFCb");
	expect(session.state().selection.objects).toEqual(["Picture 2"]);
});

test("A tall picture is as high as the page's text, and one in a cell as wide as that", async () => {
	await insert(png(400, 4000));
	expect(drawn()?.height).toBeCloseTo(841.9 - 144, 0);
	expect(session.state().pages).toHaveLength(1);
	await session.run("file.new", { unsaved: "discard" });
	await session.run("table.insert", { columns: 3, rows: 1 });
	await insert(png(4000, 400));
	expect(drawn()?.width).toBeLessThan(451.3 / 3);
	expect(drawn()?.width).toBeGreaterThan(120);
});

test("A picture goes into a header that the file has none of, related to that part", async () => {
	await session.run("header.edit");
	await insert(png(40, 40));
	expect(drawn()).toMatchObject({ kind: "picture", anchor: { in: { header: "primary" } } });
	const files = await savedFiles();
	const path = Object.keys(files).find((each) => /^word\/_rels\/header\d+\.xml\.rels$/.test(each));
	const relationships = files[path ?? ""] ?? new Uint8Array();
	expect(strFromU8(relationships)).toMatch(/word\/media\/image\d+\.png/);
});

test("A tracked picture is an insertion", async () => {
	await session.run("tracking.track-changes");
	await insert(png(40, 40));
	expect(session.state().changes).toHaveLength(1);
	expect(session.state().selection.objects).toEqual(["Picture 1"]);
});

test("Arguments that hold no files are problems that change nothing", async () => {
	for (const args of [{}, { files: [] }, { files: 4 }, { files: [null] }]) {
		await expect(session.run("insert.pictures", args)).rejects.toThrow();
	}
	const damaged = insert(png(40, 40), { name: "cut.png", bytes: png(40, 40).bytes.slice(0, 30) });
	await expect(damaged).rejects.toThrow("Press cannot open cut.png.");
	expect(names()).toEqual([]);
	expect(session.state().undo).toEqual([]);
});

test("Change Picture keeps the look of the picture and loses its crop", async () => {
	await insert(png(400, 200));
	await reopenWith((xml) =>
		xml
			.replace("<a:stretch>", '<a:srcRect l="25000"/><a:stretch>')
			.replace('name="Picture 1"', 'name="Picture 1" descr="A hill"')
			.replace("</pic:spPr>", '<a:ln w="12700"><a:solidFill/></a:ln></pic:spPr>'),
	);
	await session.run("picture.change", { files: [LOGO] });
	const xml = await documentXml();
	expect(xml).not.toContain("a:srcRect");
	expect(xml).toContain('descr="A hill"');
	expect(xml).toContain('<a:ln w="12700">');
	expect(xml).toContain("asvg:svgBlip");
	expect(session.state().undo).toEqual(["Change Picture"]);
});

test("Reset Picture leaves the crop, and Reset Picture & Size takes that and the rotation", async () => {
	await insert(png(400, 200));
	await reopenWith((xml) =>
		xml
			.replace("<a:stretch>", '<a:srcRect l="50000"/><a:stretch>')
			.replace(/(<a:blip [^>]*)\/>/, "$1><a:grayscl/></a:blip>")
			.replace("</pic:spPr>", "<a:effectLst/></pic:spPr>"),
	);
	await session.run("object.size", { rotation: 90 });
	await session.run("picture.reset");
	const reset = await documentXml();
	expect(reset).not.toMatch(/a:grayscl|a:effectLst/);
	expect(reset).toContain('<a:srcRect l="50000"/>');
	expect(drawn()).toMatchObject({ rotation: 90, width: 300 });
	await session.run("picture.reset-size");
	expect(await documentXml()).not.toContain("a:srcRect");
	expect(drawn()).toMatchObject({ rotation: 0, width: 300, height: 150 });
});

test("The commands are disabled where they have nothing to act on", async () => {
	expect(session.state().disabled).toEqual(
		expect.arrayContaining(["picture.change", "picture.reset", "picture.reset-size"]),
	);
	await insert(png(40, 40), LOGO);
	expect(session.state().disabled).toContain("picture.change");
	expect(session.state().disabled).not.toContain("picture.reset");
});

test("New pictures get the text wrapping that the options have, side by side", async () => {
	await session.run("file.options", { pastePictures: "Square" });
	await insert(png(40, 40), LOGO);
	const [first, second] = session.state().objects;
	expect([first?.wrapping, second?.wrapping]).toEqual(["square", "square"]);
	expect(second?.left).toBeCloseTo((first?.left ?? 0) + (first?.width ?? 0));
	expect(session.state().selection.objects).toEqual(["Picture 1", "Picture 2"]);
	await session.run("file.options", { pastePictures: "Behind text" });
	await session.run("edit.paste", { files: [png(10, 10)] });
	expect(session.state().objects.map(({ wrapping }) => wrapping)).toContain("behind");
	await session.run("edit.undo");
	await session.run("edit.undo");
	expect(names()).toEqual([]);
});
