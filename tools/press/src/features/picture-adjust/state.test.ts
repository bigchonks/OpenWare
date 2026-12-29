import { strFromU8, strToU8, unzipSync, zipSync, zlibSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

let session: Awaited<ReturnType<typeof createSession>>;

const [RED, BLUE] = [
	[255, 0, 0],
	[0, 0, 255],
];

function chunk(name: string, data: Uint8Array): number[] {
	const view = new DataView(new ArrayBuffer(4));
	view.setUint32(0, data.length);
	return [...new Uint8Array(view.buffer), ...strToU8(name), ...data, 0, 0, 0, 0];
}

/** A PNG picture of 8 x 4 pixels, red on its left half and blue on its right. */
function halves(): Uint8Array {
	const row = [0, ...Array.from({ length: 8 }, (_, x) => (x < 4 ? RED : BLUE) ?? []).flat()];
	const header = Uint8Array.of(0, 0, 0, 8, 0, 0, 0, 4, 8, 2, 0, 0, 0);
	const pixels = zlibSync(Uint8Array.from([...row, ...row, ...row, ...row]));
	const start = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
	return Uint8Array.from([
		...start,
		...chunk("IHDR", header),
		...chunk("IDAT", pixels),
		...chunk("IEND", new Uint8Array()),
	]);
}

const problem = () => session.state().problem;
const picture = () => session.state().objects[0]?.picture;

async function documentXml(): Promise<string> {
	const files = unzipSync((await session.save()).bytes);
	return strFromU8(files["word/document.xml"] ?? new Uint8Array());
}

beforeEach(async () => {
	session = await createSession();
	await session.run("insert.pictures", { files: [{ name: "halves.png", bytes: halves() }] });
});

test("Corrections are one step of Undo, and setting what is set already is none", async () => {
	await session.run("picture.corrections", { brightness: 20 });
	expect(picture()?.brightness).toBe(20);
	expect(session.state().undo[0]).toBe("Corrections");
	const steps = session.state().undo.length;
	await session.run("picture.corrections", { brightness: 20 });
	expect(session.state().undo).toHaveLength(steps);
	await session.run("edit.undo");
	expect(picture()?.brightness).toBe(0);
});

test("Values that change nothing are not written", async () => {
	await session.run("picture.colour", { saturation: 0, temperature: 4700 });
	await session.run("picture.transparency", { transparency: 50 });
	await session.run("picture.colour", { saturation: 100, temperature: 6500 });
	await session.run("picture.transparency", { transparency: 0 });
	const xml = await documentXml();
	expect(xml).not.toContain("a14:");
	expect(xml).not.toContain("a:alphaModFix");
});

test("What changes an image stands in order, its extensions last", async () => {
	await session.run("picture.transparency", { transparency: 50 });
	await session.run("picture.colour", { saturation: 33 });
	await session.run("picture.recolour", { recolour: "Accent 1 Dark" });
	await session.run("picture.set-transparent-colour", { x: 1, y: 1 });
	expect(await documentXml()).toMatch(
		/<a:blip [^>]*><a:clrChange>.*FF0000.*<\/a:clrChange><a:duotone>.*accent1.*<\/a:duotone><a:alphaModFix amt="50000"\/><a:extLst>/,
	);
});

test("The transparent colour is the one under the point of a mirrored picture", async () => {
	await session.run("arrange.flip-horizontal");
	await session.run("picture.set-transparent-colour", { x: 0.5, y: 1 });
	expect(await documentXml()).toContain('<a:clrFrom><a:srgbClr val="0000FF"/></a:clrFrom>');
});

test("A point outside the picture, a wrong value and an unknown recolour are problems", async () => {
	const before = await documentXml();
	const run = (id: string, args: Record<string, unknown>) =>
		session.run(id, args).catch(() => undefined);
	for (const args of [{}, { x: -1, y: 1 }, { x: 1, y: 1e9 }, { x: "1", y: 1 }]) {
		await run("picture.set-transparent-colour", args);
		expect(problem()).toBe("Click a point inside the picture.");
	}
	await run("picture.transparency", {});
	expect(problem()).toBe("Transparency must be between 0 and 100.");
	await run("picture.colour", { temperature: 100 });
	expect(problem()).toBe("Temperature must be between 1500 and 11500.");
	await run("picture.recolour", { recolour: "Purple Rain" });
	expect(problem()).toBe("There is no recolour named Purple Rain.");
	await run("picture.recolour", { recolour: "More Variations", colour: "nothing" });
	expect(problem()).toBe("There is no colour nothing.");
	expect(await documentXml()).toBe(before);
});

test("A picture's look goes over to the picture that takes its place, and a reopened document has it", async () => {
	await session.run("picture.corrections", { brightness: 40 });
	await session.run("picture.change", { files: [{ name: "other.png", bytes: halves() }] });
	expect(picture()?.brightness).toBe(40);
	const { bytes } = await session.save();
	await session.open([{ name: "again.docx", bytes: zipSync(unzipSync(bytes)) }]);
	expect(picture()?.brightness).toBe(40);
});
