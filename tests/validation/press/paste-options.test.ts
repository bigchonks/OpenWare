import { expect, test } from "vitest";
import {
	HARBOR,
	makeLine,
	newDocument,
	OPENWARE,
	objectNamed,
	openFile,
	type Press,
	paragraphAt,
	paragraphsIn,
	placeAtEnd,
	problemAfter,
	random,
	runsBetween,
	saveDocx,
	select,
	stylesIn,
	textAt,
	textIn,
	textOf,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";
import {
	formatted,
	openLine,
	openReport,
	savedRuns,
	selectWord,
	stretches,
	variant,
} from "./support-text.ts";

test("press.paste-options.merge", async () => {
	const values = random("press.paste-options.merge");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const from = values.int(2, 4);
	const [first, last] = [line.word(1, from), line.word(1, from + 2)];
	const copied = text.slice(first.start, last.end);
	const serif = { font: "Liberation Serif", size: 20 };
	const rest = { start: first.end, end: last.end };
	const runs = formatted(
		text,
		{ on: first, as: { ...serif, bold: true } },
		{ on: rest, as: serif },
	);
	const tool = await openFile(variant(line, { 1: { text: runs } }));
	/** The copy that ends the paragraph: its fonts, sizes and what of it is bold, from its start. */
	const pasted = () => {
		const paragraph = paragraphAt(tool, 1);
		const all = textOf(paragraph);
		expect(all.endsWith(copied), `${all} ends in ${copied}`).toBe(true);
		const copy = runsBetween(paragraph, all.length - copied.length, all.length);
		return {
			fonts: [...new Set(copy.map((run) => run.font))],
			sizes: [...new Set(copy.map((run) => run.size))],
			bold: stretches({ runs: copy }, (run) => run.bold),
		};
	};
	const bold = [[0, first.text.length]];
	await selectWord(tool, first, 1, last);
	await tool.run("edit.copy");
	await placeAtEnd(tool, 1);
	await tool.run("edit.paste-merge");
	expect(pasted()).toEqual({ fonts: [OPENWARE.body], sizes: [12], bold });
	const length = textAt(tool, 1).length;
	expect(textAt(tool, 1)).toBe(`${text}${copied}`);
	await placeAtEnd(tool, 1);
	await tool.run("edit.paste-keep-source");
	expect(textAt(tool, 1).length).toBeGreaterThan(length);
	expect(pasted()).toEqual({ fonts: [serif.font], sizes: [serif.size], bold });
});

test("press.paste-options.text-only", async () => {
	const { report, tool } = await openReport("press.paste-options.text-only");
	const [first, second, last] = [7, 8, 11].map((number) => report.paragraph(number).text);
	await select(tool, { paragraph: 7, start: 0, to: 8, end: second?.length ?? 0 });
	await tool.run("edit.copy");
	await placeAtEnd(tool, 11);
	await tool.run("edit.paste-text-only");
	expect(textsIn(tool).slice(10)).toEqual([`${last}\u2022\t${first}`, `\u2022\t${second}`]);
	for (const number of [11, 12]) {
		expect(paragraphAt(tool, number)).toMatchObject({ style: "Normal", list: null });
	}
});

test("press.paste-options.documents", async () => {
	const values = random("press.paste-options.documents");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const copied = `${word(values)} ${word(values).toLowerCase()},`;
	const template = {
		name: `${word(values).toLowerCase()}.dotx`,
		bytes: writeDocx({ kind: "dotx", theme: HARBOR, blocks: [copied, `${word(values)},`] }),
	};
	const tool = await openFile(template);
	await select(tool, { paragraph: 1, start: 0, end: copied.length });
	await tool.run("edit.copy");
	await tool.open([line.file]);
	await placeAtEnd(tool, 1);
	const added = { start: text.length, end: text.length + copied.length };
	const fonts = async () => {
		expect(textsIn(tool)).toEqual([`${text}${copied}`]);
		const shown = runsBetween(paragraphAt(tool, 1), added.start, added.end);
		const runs = savedRuns(paragraphAt(await saveDocx(tool), 1), added);
		return {
			shown: [...new Set(shown.map((run) => run.font))],
			own: [...new Set(runs.map((run) => run.own.includes("w:rFonts")))],
		};
	};
	await tool.run("edit.paste");
	expect(await fonts()).toEqual({ shown: [OPENWARE.body], own: [false] });
	await tool.run("edit.paste-option", { option: "Keep Source Formatting" });
	expect(await fonts()).toEqual({ shown: [HARBOR.body], own: [true] });
});

test("press.paste-options.web", async () => {
	const values = random("press.paste-options.web");
	const [title, before, bold, after] = [1, 2, 3, 4].map(() => word(values));
	const [start, middle, end] = [`${before} `, `${bold}`.toLowerCase(), ` ${after}.`];
	const channel = () => values.int(16, 200).toString(16).padStart(2, "0");
	const colour = `#${channel()}${channel()}${channel()}`;
	const script = "document.title=1";
	const html = `<h1>${title}</h1><p style="color:${colour}">${start}<b>${middle}</b>${end}</p><script>${script}</script>`;
	const check = async (tool: Press) => {
		const read = paragraphsIn(tool).filter((paragraph) => textOf(paragraph) !== "");
		expect(read.map(textOf)).toEqual([title, `${start}${middle}${end}`]);
		expect(read[0]?.style).toBe("Heading 1");
		expect(stretches(paragraphAt(tool, 2), (run) => run.bold)).toEqual([
			[start.length, start.length + middle.length],
		]);
		const saved = await saveDocx(tool);
		expect(textIn(saved.document)).not.toContain(script);
		return savedRuns(paragraphAt(saved, 2), { start: 0, end: textAt(tool, 2).length });
	};
	const merged = await newDocument();
	await merged.run("edit.paste", { html });
	const plain = await check(merged);
	expect(plain.filter((run) => run.own.includes("w:color"))).toEqual([]);
	const kept = await newDocument();
	await kept.run("edit.paste-keep-source", { html });
	const coloured = await check(kept);
	expect([...new Set(coloured.map((run) => run.colour.hex))]).toEqual([colour.toUpperCase()]);
});

test("press.paste-options.markdown", async () => {
	const values = random("press.paste-options.markdown");
	const [title, before, bold, after, one, two] = [1, 2, 3, 4, 5, 6].map(() => word(values));
	const text = `# ${title}\n\n${before} **${bold}** ${after}.\n\n- ${one}\n- ${two}\n`;
	const tool = await newDocument();
	await tool.run("edit.paste-markdown", { text });
	expect(textsIn(tool)).toEqual([title, `${before} ${bold} ${after}.`, one, two]);
	expect(stylesIn(tool).slice(0, 2)).toEqual(["Heading 1", "Normal"]);
	const start = `${before} `.length;
	expect(stretches(paragraphAt(tool, 2), (run) => run.bold)).toEqual([
		[start, start + `${bold}`.length],
	]);
	expect([1, 2].map((number) => paragraphAt(tool, number).list)).toEqual([null, null]);
	for (const number of [3, 4]) {
		expect(paragraphAt(tool, number).list).toMatchObject({ label: "•", level: 1 });
	}
});

test("press.paste-options.special", async () => {
	const { values, line, text, tool } = await openLine("press.paste-options.special");
	await selectWord(tool, line.word(1, values.int(2, 6)));
	await tool.run("edit.copy");
	await placeAtEnd(tool, 1);
	await tool.run("edit.paste-special", { as: "Picture (PNG)" });
	expect(textsIn(tool)).toEqual([`${text}\uFFFC`]);
	const picture = objectNamed(tool, "Picture 1");
	expect(picture).toMatchObject({ kind: "picture", wrapping: "in-line" });
	expect(picture.anchor).toEqual({ in: null, paragraph: 1, offset: text.length });
	const saved = await saveDocx(tool);
	const { part } = objectNamed(saved, "Picture 1");
	expect([...saved.bytes(part ?? "").subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
	const problem = await problemAfter(tool, () =>
		tool.run("edit.paste-special", { as: "Picture (JPEG)" }),
	);
	expect(problem).toBe("The clipboard cannot be pasted as Picture (JPEG).");
	expect(textsIn(tool)).toEqual([`${text}\uFFFC`]);
});
