import { strFromU8, unzipSync } from "fflate";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { pagesAcross, pointSize } from "../../model/page-scale.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { setWindowRoom } from "../../model/shown-zoom.ts";

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
});

afterEach(() => {
	setWindowRoom(null);
});

const zoom = () => session.state().zoom;

async function savedZoom(): Promise<string | undefined> {
	const { bytes } = await session.save();
	const settings = strFromU8(unzipSync(bytes)["word/settings.xml"] ?? new Uint8Array());
	return /<w:zoom[^>]*>/.exec(settings)?.[0];
}

async function typeParagraphs(count: number): Promise<void> {
	await session.run("text.type", { text: "The quick brown fox jumps. \n".repeat(count) });
}

test("A zoom to fit follows the size of the window", async () => {
	await session.run("view.page-width");
	const { percent } = zoom();
	setWindowRoom({ width: 900, height: 700 });
	expect(zoom()).toMatchObject({ fit: "page-width" });
	expect(zoom().percent).toBeLessThan(percent);
	const [page] = shownLayout().pages;
	expect((page?.width ?? 0) * pointSize()).toBeLessThanOrEqual(900);
	await session.run("view.one-page");
	expect((page?.height ?? 0) * pointSize()).toBeLessThanOrEqual(700);
});

test("Many pages stand beside each other, as far as there are any", async () => {
	await session.run("view.zoom", { fit: "many-pages", across: 3, down: 2 });
	expect(zoom()).toMatchObject({ fit: "many-pages", across: 3, down: 2 });
	expect(pagesAcross()).toBe(1);
	await typeParagraphs(150);
	expect(pagesAcross()).toBe(3);
	await session.run("view.zoom-in");
	expect(zoom()).toMatchObject({ fit: "none", across: 1, down: 1 });
	expect(pagesAcross()).toBe(1);
});

test("Full size shrinks to a narrow window, and a larger zoom does not", async () => {
	setWindowRoom({ width: 400, height: 700 });
	const wide = shownLayout().pages[0]?.width ?? 0;
	expect(wide * pointSize()).toBeLessThanOrEqual(400);
	await session.run("view.zoom", { percent: 150 });
	expect(pointSize()).toBeCloseTo(2);
});

test("The text wraps to the window at the zoom of Web Layout and Read Mode", async () => {
	await typeParagraphs(40);
	for (const view of ["view.web-layout", "view.read-mode"]) {
		await session.run(view);
		const { width = 0 } = shownLayout().frame ?? {};
		await session.run("view.zoom", { percent: 200 });
		expect(shownLayout().frame?.width).toBeCloseTo(width / 2);
		await session.run("view.zoom", { percent: 500 });
		expect(shownLayout().lines.size).toBe(41);
	}
});

test("Print Layout's zoom is saved, alone and without a change to save", async () => {
	expect(await savedZoom()).toBeUndefined();
	await session.run("view.page-width");
	expect(session.state().document.unsaved).toBe(false);
	expect(await savedZoom()).toMatch(/w:val="bestFit" w:percent="\d+"/);
	const file = await session.save();
	await session.run("view.zoom", { percent: 60 });
	await session.run("view.web-layout");
	await session.run("view.zoom", { percent: 80 });
	expect(await savedZoom()).toBe('<w:zoom w:percent="60"/>');
	await session.open([file]);
	expect(zoom()).toMatchObject({ fit: "page-width" });
});

test("A new document opens at full size in every view", async () => {
	await session.run("view.zoom", { percent: 60 });
	await session.run("view.web-layout");
	await session.run("view.zoom", { percent: 80 });
	await session.run("file.new");
	expect(zoom()).toMatchObject({ percent: 100, fit: "none" });
	await session.run("view.web-layout");
	expect(zoom()).toMatchObject({ percent: 100, fit: "none" });
});

test("A zoom that is none is a problem and changes nothing", async () => {
	await session.run("view.zoom", { percent: 80 });
	const wrong = [
		...[9, 501, 1e300, Number.NaN, "100", null].map((percent) => ({ percent })),
		...[{ fit: "all" }, { fit: "many-pages", across: 9 }, { fit: "many-pages", down: 0 }],
	];
	for (const args of wrong) {
		await expect(session.run("view.zoom", args)).rejects.toThrow("must be");
	}
	expect(zoom()).toMatchObject({ percent: 80, fit: "none" });
});

test("The dialog shows what a fit comes to, and two pages for Many pages at first", async () => {
	const dialog = (settings: object) =>
		session.run("dialog.settings", { command: "view.zoom", settings });
	expect(await dialog({})).toEqual({ fit: "none", percent: 100, across: 2, down: 1 });
	expect(await dialog({ percent: 75 })).toMatchObject({ fit: "none", percent: 75 });
	const shown = await dialog({ fit: "page-width" });
	await session.run("view.page-width");
	expect(shown).toMatchObject({ fit: "page-width", percent: zoom().percent });
});
