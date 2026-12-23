import { expect, test } from "vitest";
import {
	expectCursor,
	makeChapters,
	makeLine,
	openFile,
	type Press,
	paragraphAt,
	place,
	placeAtEnd,
	problemAfter,
	random,
	runsBetween,
	saveDocx,
	selectText,
	textAt,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";
import { textAtRange } from "./support-references.ts";

/** The character style of each run of a stretch of a body paragraph. */
const stylesBetween = (tool: Press, start: number, end: number) =>
	runsBetween(paragraphAt(tool, 1), start, end).map((run) => run.style);

test("press.links.web", async () => {
	const values = random("press.links.web");
	const line = makeLine(values);
	const chosen = line.word(1, values.int(2, 6));
	const address = `https://example.com/${word(values).toLowerCase()}`;
	const { text } = line.paragraph(1);
	const tool = await openFile(line.file);
	await selectText(tool, 1, chosen.text);
	await tool.run("insert.link", { address });
	expect(textsIn(tool)).toEqual([text]);
	expect(tool.state().links).toHaveLength(1);
	expect(tool.state().links[0]).toMatchObject({
		...{ in: null, paragraph: 1, start: chosen.start, to: 1, end: chosen.end },
		address,
	});
	expect(new Set(stylesBetween(tool, chosen.start, chosen.end))).toEqual(new Set(["Hyperlink"]));
	expect(stylesBetween(tool, 0, chosen.start)).not.toContain("Hyperlink");
	expect(stylesBetween(tool, chosen.end, text.length)).not.toContain("Hyperlink");
	const saved = await saveDocx(tool);
	expect(saved.links).toHaveLength(1);
	expect(saved.links[0]).toMatchObject({ text: chosen.text, target: address });
	const runs = runsBetween(paragraphAt(saved, 1), chosen.start, chosen.end);
	expect(new Set(runs.map((run) => run.style))).toEqual(new Set(["Hyperlink"]));
});

test("press.links.no-selection", async () => {
	const values = random("press.links.no-selection");
	const line = makeLine(values);
	const [host, shown] = [`${word(values).toLowerCase()}.example`, word(values)];
	const { text } = line.paragraph(1);
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await tool.run("text.type", { text: " " });
	await tool.run("insert.link", { address: host, text: shown });
	expect(textsIn(tool)).toEqual([`${text} ${shown}`]);
	const { links } = tool.state();
	expect(links).toHaveLength(1);
	expect(links[0]).toMatchObject({
		paragraph: 1,
		start: text.length + 1,
		address: `http://${host}`,
	});
	expect(links[0]?.end).toBe(text.length + 1 + shown.length);
});

test("press.links.heading", async () => {
	const values = random("press.links.heading");
	const book = makeChapters(values, values.int(4, 6));
	const page = values.int(2, book.count);
	const heading = book.paragraph(4 * page - 3);
	const mark = `_${heading.text.replaceAll(" ", "_")}`;
	const tool = await openFile(book.file);
	const from = await selectText(tool, 3, book.shared);
	await tool.run("insert.link", { heading: heading.text });
	const saved = await saveDocx(tool);
	expect(saved.links).toHaveLength(1);
	expect(saved.links[0]).toMatchObject({ text: book.shared, anchor: mark, target: null });
	const marked = saved.bookmarks.find((bookmark) => bookmark.name === mark);
	expect(marked).toMatchObject({ in: null, paragraph: heading.number, start: 0 });
	await place(tool, 3, from.start + 2);
	expect(await tool.run("edit.open-link")).toMatchObject({ paragraph: heading.number, page });
	expectCursor(tool, heading.number, 0);
	expect(tool.state().selection.page).toBe(page);
});

test("press.links.email", async () => {
	const values = random("press.links.email");
	const line = makeLine(values);
	const chosen = line.word(1, values.int(2, 6));
	const [first, second] = [word(values), word(values).toLowerCase()];
	const [email, screenTip] = [`${second}@example.com`, `Write to ${word(values)}`];
	const tool = await openFile(line.file);
	await selectText(tool, 1, chosen.text);
	await tool.run("insert.link", { email, subject: `${first} ${second}`, screenTip });
	const address = `mailto:${email}?subject=${first}%20${second}`;
	expect(tool.state().links).toHaveLength(1);
	expect(tool.state().links[0]).toMatchObject({ start: chosen.start, end: chosen.end, address });
	const saved = await saveDocx(tool);
	expect(saved.links).toHaveLength(1);
	expect(saved.links[0]).toMatchObject({ text: chosen.text, target: address, tooltip: screenTip });
});

test("press.links.edit-remove", async () => {
	const values = random("press.links.edit-remove");
	const [before, linked, after] = [word(values), word(values).toLowerCase(), word(values)];
	const [from, address] = [word(values), word(values)].map(
		(name) => `https://example.org/${name.toLowerCase()}`,
	);
	const text = [`${before} `, { text: linked, link: from ?? "" }, ` ${after.toLowerCase()}.`];
	const tool = await openFile({ name: "linked.docx", bytes: writeDocx({ blocks: [{ text }] }) });
	const shown = textAt(tool, 1);
	const start = before.length + 1;
	await place(tool, 1, start + 2);
	await tool.run("insert.link", { address });
	expect(tool.state().links.map((link) => link.address)).toEqual([address]);
	expect(textAt(tool, 1)).toBe(shown);
	await place(tool, 1, start + 2);
	expect(await tool.run("edit.copy-link")).toBe(address);
	await tool.run("edit.remove-link");
	expect(tool.state().links).toEqual([]);
	expect(textAt(tool, 1)).toBe(shown);
	expect(stylesBetween(tool, start, start + linked.length)).not.toContain("Hyperlink");
	expect((await saveDocx(tool)).links).toEqual([]);
});

test("press.links.problems", async () => {
	const values = random("press.links.problems");
	const [bookmark, second, third] = [word(values), word(values), word(values)];
	const chosen = second.toLowerCase();
	const text = [{ text: bookmark, bookmark }, ` ${chosen} ${third.toLowerCase()}.`];
	const tool = await openFile({ name: "marked.docx", bytes: writeDocx({ blocks: [{ text }] }) });
	await selectText(tool, 1, chosen);
	await tool.run("insert.link", { place: bookmark });
	const { links } = tool.state();
	expect(links).toHaveLength(1);
	expect(links[0]).toMatchObject({ place: bookmark, address: null });
	expect(links.map((link) => textAtRange(tool, link))).toEqual([chosen]);
	const missing = word(values, [bookmark, second, third]);
	const cases: [Record<string, string>, string][] = [
		[{ place: missing }, `There is no bookmark named ${missing}.`],
		[{ address: "javascript:alert(1)" }, "Press opens only web pages and e-mail addresses."],
		[{}, "Enter an address."],
	];
	for (const [args, problem] of cases) {
		await selectText(tool, 1, chosen);
		expect(await problemAfter(tool, () => tool.run("insert.link", args))).toBe(problem);
		expect(tool.state().links).toEqual(links);
	}
});
