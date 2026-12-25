// @vitest-environment node
import type { SlidesPrinted } from "@openware/tool-sdk/headless";
import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { documentPackage, hasUnsavedChanges, problem } from "../../model/document.ts";
import {
	isPrintOpen,
	openPrint,
	type PrintHost,
	printProblem,
	printSettings,
	settingsProblem,
	submitPrint,
} from "./state.ts";

let session = createSession();

async function printed(settings = {}) {
	const { name, bytes, pages } = (await session.run("file.print", settings)) as SlidesPrinted;
	const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
	return { name, pages, sizes: pdf.getPages().map((page) => page.getSize()) };
}

/** An Openware that prints with `print`. */
function host(print: PrintHost["openware"]["files"]["print"]): PrintHost {
	return { session, openware: { files: { print } } as unknown as PrintHost["openware"] };
}

beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("slide.new");
	await session.run("slide.new");
});

it("leaves the presentation as it is and as unsaved as before", async () => {
	const before = documentPackage();
	expect((await printed()).pages).toBe(3);
	expect(documentPackage()).toBe(before);
	expect(hasUnsavedChanges()).toBe(true);
	expect(session.state().history.undo).toHaveLength(2);
});

it.each(["greyscale", "black-and-white"])("draws every layout in %s", async (colour) => {
	for (const what of ["slides", "notes", "outline", "handouts"]) {
		expect((await printed({ colour, what })).pages, what).toBeGreaterThan(0);
	}
});

/** The start of a JPEG file, which gives its size of 1 by 1 pixel in three colours. */
const JPEG = new Uint8Array([
	// The start of the image.
	...[0xff, 0xd8],
	// Its frame: 17 bytes long, 8 bits a colour, 1 high, 1 wide and 3 colours.
	...[0xff, 0xc0, 0, 17, 8, 0, 1, 0, 1, 3],
	// Each colour's number, sampling and table.
	...[1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0],
	// The end of the image.
	...[0xff, 0xd9],
]);

it("takes the colours out of images, unless it prints in colour", async () => {
	await session.run("insert.pictures", { files: [{ name: "red.jpg", bytes: JPEG }] });
	const dropsColours = async (colour: string) => {
		const print = { colour, range: "current" };
		const { bytes } = (await session.run("file.print", print)) as SlidesPrinted;
		const [page] = (await PDFDocument.load(bytes)).getPages();
		const states = page?.node.Resources()?.lookupMaybe(PDFName.of("ExtGState"), PDFDict);
		return states?.has(PDFName.of("NoColours")) ?? false;
	};
	expect(await dropsColours("colour")).toBe(false);
	expect(await dropsColours("greyscale")).toBe(true);
});

it("turns the paper as the page is", async () => {
	expect((await printed({ paper: "Letter" })).sizes[0]).toEqual({ width: 792, height: 612 });
	const handouts = await printed({ paper: "Letter", what: "handouts" });
	expect(handouts.sizes).toEqual([{ width: 612, height: 792 }]);
});

it.each([
	{ range: "some" },
	{ range: "custom" },
	{ range: "custom", slides: "1-1e9" },
	{ range: "custom", slides: 2 },
	{ range: "show", show: "None" },
	{ perPage: 1e9 },
	{ paper: "A0" },
	{ colour: null },
	{ frame: "yes" },
])("answers %o with a problem", async (settings) => {
	await expect(printed(settings)).rejects.toThrow();
});

it("tells the dialog what is wrong while there is something", () => {
	const settings = printSettings();
	expect(settingsProblem(settings)).toBeNull();
	expect(settingsProblem({ ...settings, range: "custom", slides: "4" })).toBe(
		"Type slide numbers from 1 to 3, such as 1, 3 or 5-12.",
	);
});

it("closes the dialog once the pages are handed over, and else shows the problem in it", async () => {
	openPrint();
	await submitPrint(
		host(() => Promise.reject(new Error("Busy"))),
		printSettings(),
	);
	expect([isPrintOpen(), printProblem(), problem()]).toEqual([
		true,
		"The pages could not be printed. Try again.",
		null,
	]);
	const names: string[] = [];
	await submitPrint(
		host(async ({ name }) => void names.push(name)),
		printSettings(),
	);
	expect(names).toEqual([expect.stringMatching(/^Presentation\d+\.pdf$/)]);
	expect(isPrintOpen()).toBe(false);
});
