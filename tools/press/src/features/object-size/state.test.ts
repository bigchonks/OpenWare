import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

let session: Awaited<ReturnType<typeof createSession>>;

const NAME = "Rectangle 1";
const NOT_FLOATING = "Only a floating object can have a size relative to the page.";

const size = (args: object) => session.run("object.size", { ...args });
const drawn = () => session.state().objects[0];
const select = (name: string) => session.run("object.select", { objects: [name] });

async function documentXml(): Promise<string> {
	const files = unzipSync((await session.save()).bytes);
	return strFromU8(files["word/document.xml"] ?? new Uint8Array());
}

/** Opens the document as it is saved with its text changed. */
async function reopenWith(change: (xml: string) => string): Promise<void> {
	const files = unzipSync((await session.save()).bytes);
	files["word/document.xml"] = strToU8(change(await documentXml()));
	await session.open([{ name: "changed.docx", bytes: zipSync(files) }]);
}

beforeEach(async () => {
	session = await createSession();
	await session.run("shape.draw", { shape: "Rectangle", x: 100, y: 200, toX: 250, toY: 300 });
});

test("A size of its own takes the place of a relative one, and the saved file opens the same", async () => {
	await size({ relativeWidth: 50, widthRelativeTo: "left-margin", relativeHeight: 10 });
	expect(drawn()?.width).toBeCloseTo(36);
	expect(drawn()?.height).toBeCloseTo(84.19, 1);
	expect(await documentXml()).toContain('mc:Ignorable="wp14"');
	const before = session.state().objects;
	const { bytes } = await session.save();
	await session.open([{ name: "sized.docx", bytes }]);
	expect(session.state().objects).toEqual(before);
	await select(NAME);
	await size({ width: 90 });
	const xml = await documentXml();
	expect(xml).not.toContain("wp14:sizeRelH");
	expect(xml).toContain("wp14:sizeRelV");
});

test("The ratio stays locked until it is unlocked", async () => {
	await size({ lockAspectRatio: true });
	await size({ width: 300 });
	expect(drawn()).toMatchObject({ width: 300, height: 200 });
	await size({ lockAspectRatio: false, width: 150 });
	expect(drawn()).toMatchObject({ width: 150, height: 200 });
	expect(await documentXml()).not.toContain("noChangeAspect");
});

test("Sizing is one step of Undo, and nothing asked for is none", async () => {
	await size({});
	await size({ width: 90, rotation: 400 });
	expect(drawn()).toMatchObject({ width: 90, rotation: 40 });
	expect(session.state().undo).toEqual(["Size and Position", "Insert Shape"]);
	await session.run("edit.undo");
	expect(drawn()).toMatchObject({ width: 150, rotation: 0 });
});

test("What an object cannot have is a problem and changes nothing", async () => {
	const before = drawn();
	const tooLarge = "The size must be between 0 pt and 1584 pt.";
	await expect(size({ scaleWidth: 10_000 })).rejects.toThrow(tooLarge);
	await expect(size({ relativeWidth: 1e9 })).rejects.toThrow(tooLarge);
	await expect(size({ height: Number.NaN })).rejects.toThrow(tooLarge);
	const scale = "The scale must be between 1 and 10000 %.";
	await expect(size({ scaleHeight: 0 })).rejects.toThrow(scale);
	expect(drawn()).toEqual(before);
});

test("An object in a group is sized in the units of the group, and does not follow the page", async () => {
	// The group is drawn at half the size of what it holds.
	await reopenWith((xml) => {
		const [shape = ""] = /<wps:wsp>.*<\/wps:wsp>/s.exec(xml) ?? [];
		const names = '<wps:cNvPr id="9" name="Inner"/>';
		const frame = `<a:xfrm><a:off x="0" y="0"/><a:ext cx="1905000" cy="1270000"/><a:chOff x="0" y="0"/><a:chExt cx="3810000" cy="2540000"/></a:xfrm>`;
		const child = shape.replace("<wps:wsp>", `<wps:wsp>${names}`);
		const group = `<wpg:wgp xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup"><wpg:cNvGrpSpPr/><wpg:grpSpPr>${frame}</wpg:grpSpPr>${child}</wpg:wgp>`;
		return xml.replace(shape, group);
	});
	expect(drawn()?.children).toMatchObject([{ name: "Inner", width: 75, height: 50 }]);
	await select("Inner");
	await size({ width: 60 });
	// The frame of the group goes on enclosing what it holds.
	expect(drawn()).toMatchObject({ width: 60, height: 50 });
	expect(drawn()?.children).toMatchObject([{ name: "Inner", width: 60, height: 50 }]);
	await expect(size({ relativeWidth: 50 })).rejects.toThrow(NOT_FLOATING);
	await select(NAME);
	await size({ width: 300 });
	expect(drawn()?.children).toMatchObject([{ width: 300, height: 50 }]);
});
