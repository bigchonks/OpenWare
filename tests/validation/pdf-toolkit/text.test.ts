import { expect, test } from "vitest";
import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	emptyToolkit,
	type Pdf,
	pngImage,
	problemAfter,
	random,
	savePdf,
	texts,
	word,
} from "./support.ts";

/** A plain text file drawn for `id`: twelve short lines of made-up words, each ended by `ending`. */
function notes(id: string, ending: string): HeadlessFile {
	const values = random(id);
	const line = () =>
		Array.from({ length: values.int(5, 7) }, () => word(values).toLowerCase()).join(" ");
	const name = `${word(values).toLowerCase()}.txt`;
	const lines = Array.from({ length: 12 }, () => `${line()}.${ending}`);
	return { name, bytes: new TextEncoder().encode(lines.join("")) };
}

/** Adds `file` and checks the saved PDF holds its text on one page. */
async function addNotes(tool: Pdf, file: HeadlessFile): Promise<void> {
	await tool.run("file.add-text", { file });
	const saved = texts(await savePdf(tool));
	expect(saved).toHaveLength(1);
	const text = new TextDecoder().decode(file.bytes).replace(/\s+/g, " ").trim();
	expect(saved[0]).toContain(text);
}

test("pdf.text.convert", async () => {
	await addNotes(await emptyToolkit(), notes("pdf.text.convert", "\r\n"));
});

test("pdf.text.invalid", async () => {
	const values = random("pdf.text.invalid image");
	const file = pngImage(
		`${word(values).toLowerCase()}.png`,
		[values.int(40, 200), values.int(40, 200)],
		values,
	);
	const tool = await emptyToolkit();
	const problem = await problemAfter(tool, () => tool.run("file.add-text", { file }));
	expect(problem).toContain(file.name);
	expect(tool.state().pages).toEqual([]);
	await addNotes(tool, notes("pdf.text.invalid", "\n"));
});
