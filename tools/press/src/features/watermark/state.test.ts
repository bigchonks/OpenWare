import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { clearPng } from "../../model/clear-png.ts";

const DESIGN = "design.watermark";
const CUSTOM = "design.custom-watermark";

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
});

const watermark = () => session.state().pages[0]?.watermark;
const shown = () => session.run("dialog.settings", { command: CUSTOM });
const savedParts = async () => unzipSync((await session.save()).bytes);
const putPicture = (more = {}) =>
	session.run(CUSTOM, {
		kind: "Picture watermark",
		files: [{ name: "dot.png", bytes: clearPng() }],
		...more,
	});

/** Opens the document that is there with some text of its headers replaced. */
async function reopen(change: (xml: string) => string): Promise<void> {
	const parts = await savedParts();
	for (const path of Object.keys(parts).filter((each) => /header\d+\.xml$/.test(each))) {
		parts[path] = strToU8(change(strFromU8(parts[path] ?? new Uint8Array())));
	}
	await session.open([{ name: "marked.docx", bytes: zipSync(parts) }]);
}

test("A watermark that another program wrote is read with its units and names", async () => {
	await session.run(DESIGN, { design: "DRAFT 1" });
	await reopen((xml) =>
		xml
			.replace(/fillcolor="[^"]*"/, 'fillcolor="silver"')
			.replace("rotation:315", "rotation:-2949120fd")
			.replace("font-size:1pt", "font-size:80pt"),
	);
	expect(watermark()).toMatchObject({ text: "DRAFT", colour: "#C0C0C0", layout: "Diagonal" });
	expect(await shown()).toMatchObject({ kind: "Text watermark", size: "80" });
});

test("A watermark without a size that makes sense is not drawn", async () => {
	await session.run(DESIGN, { design: "DRAFT 1" });
	await reopen((xml) => xml.replace(/;width:[^;]*/, ";width:9e99pt"));
	expect(watermark()).toBeNull();
	await session.run(DESIGN, { design: "SAMPLE 1" });
	expect(watermark()).toMatchObject({ text: "SAMPLE" });
});

test("The headers share one copy of a picture, which goes with the last of them", async () => {
	await putPicture({ scale: "200%", washout: false });
	const media = (parts: object) => Object.keys(parts).filter((path) => path.includes("media/"));
	expect(media(await savedParts())).toHaveLength(1);
	expect(await shown()).toMatchObject({ scale: "200%", washout: false });
	await session.run(CUSTOM, { scale: "100%" });
	expect(watermark()).toMatchObject({ width: 0.75, height: 0.75, washout: false });
	expect(media(await savedParts())).toHaveLength(1);
	await session.run("design.remove-watermark");
	expect(watermark()).toBeNull();
	expect(media(await savedParts())).toEqual([]);
	await session.run("edit.undo");
	expect(watermark()).toMatchObject({ kind: "picture" });
});

test("Wrong settings are problems that change nothing", async () => {
	await session.run(DESIGN, { design: "ASAP 2" });
	const before = watermark();
	const kind = "Text watermark";
	const wrong = [
		{ kind, text: "x".repeat(300) },
		{ kind, font: "Nowhere" },
		{ kind, size: 1e9 },
		{ kind, colour: "sky" },
		{ kind: "Picture watermark" },
	];
	for (const settings of wrong) {
		await expect(session.run(CUSTOM, settings)).rejects.toThrow();
		expect(watermark()).toEqual(before);
	}
	await expect(session.run(DESIGN, { design: "SECRET 1" })).rejects.toThrow(
		"There is no watermark named SECRET 1.",
	);
});

test("Removing where there is no watermark is no step of Undo", async () => {
	await session.run("design.remove-watermark");
	expect(session.state().disabled).toContain("edit.undo");
});

test("A watermark is drawn in a PDF", async () => {
	const plain = (await session.save({ format: "pdf" })).bytes.length;
	await session.run(DESIGN, { design: "URGENT 1" });
	expect((await session.save({ format: "pdf" })).bytes.length).toBeGreaterThan(plain);
});
