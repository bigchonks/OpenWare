import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

const COMMAND = "insert.page-number-format";

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
	await session.run("insert.page-number", { position: "bottom", design: "Number Centre" });
});

const format = (args: Record<string, unknown>) => session.run(COMMAND, args);
const footers = () => session.state().pages.map((page) => page.footer);
const type = (text: string) => session.run("text.type", { text });

async function documentXml(): Promise<string> {
	const { bytes } = await session.save({ name: "numbers", format: "docx" });
	return strFromU8(unzipSync(bytes)["word/document.xml"] ?? new Uint8Array());
}

function bodyText(): string[] {
	return session
		.state()
		.body.map((block) =>
			block.kind === "paragraph" ? block.runs.map(({ text }) => text).join("") : "",
		);
}

test("A section numbers its pages in a format from a number on, and Undo takes that back", async () => {
	await session.run("insert.page-break");
	await format({ format: "i, ii, iii", startAt: 4 });
	expect(footers()).toEqual(["iv", "v"]);
	await session.run("edit.undo");
	expect(footers()).toEqual(["1", "2"]);
});

test("Plain numbers that go on leave nothing in the file", async () => {
	await format({ format: "A, B, C", chapter: true, numbering: "Start at" });
	expect(await documentXml()).toContain("<w:pgNumType");
	await format({
		format: "1, 2, 3",
		chapter: false,
		numbering: "Continue from previous section",
	});
	expect(await documentXml()).not.toContain("w:pgNumType");
});

test("A page number and a table of contents in the text show the number of their page", async () => {
	await type("Start\n");
	await session.run("field.page");
	await session.run("text.place", { paragraph: 1, offset: 0 });
	await session.run("style.apply", { style: "Heading 1" });
	await session.run("reference.contents");
	await format({ format: "I, II, III", startAt: 9 });
	const text = bodyText();
	expect(text.find((line) => line.startsWith("Start\t"))).toBe("Start\tIX");
	expect(text.at(-1)).toBe("IX");
});

test("Bad numbers to start at are a problem and change nothing", async () => {
	for (const startAt of [-1, 1.5, 32_768, 1e300, Number.NaN, "4", null]) {
		await expect(format({ startAt })).rejects.toThrow("Start at must be between 0 and 32767.");
	}
	await expect(format({ chapterStyle: "Title" })).rejects.toThrow("chapterStyle must be one of");
	expect(footers()).toEqual(["1"]);
});

test("A damaged page numbering reads as far as it makes sense", async () => {
	const { bytes } = await session.save({ name: "numbers", format: "docx" });
	const files = unzipSync(bytes);
	const xml = strFromU8(files["word/document.xml"] ?? new Uint8Array());
	const broken =
		'<w:pgNumType w:fmt="0001, x" w:start="99999999999" w:chapStyle="70" w:chapSep="constructors"/>';
	const changed = xml.replace(/(<w:pgMar[^>]*\/>)/, `$1${broken}`);
	const packed = zipSync({ ...files, "word/document.xml": strToU8(changed) });
	await session.open([{ name: "numbers.docx", bytes: packed }]);
	expect(footers()).toEqual(["32767"]);
});
