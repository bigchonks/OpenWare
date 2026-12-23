import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSelected,
	expectSettings,
	makeLine,
	openFile,
	openFixture,
	place,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	select,
	selectText,
	textAt,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";

test("press.bookmarks.add", async () => {
	const values = random("press.bookmarks.add");
	const line = makeLine(values);
	const chosen = line.word(1, values.int(2, 6));
	const name = word(values);
	const range = { paragraph: 1, start: chosen.start, to: 1, end: chosen.end };
	const tool = await openFile(line.file);
	await selectText(tool, 1, chosen.text);
	await tool.run("bookmark.add", { name });
	await place(tool, 1);
	expect(tool.state().bookmarks).toHaveLength(1);
	expect(tool.state().bookmarks[0]).toMatchObject({ name, in: null, ...range });
	await tool.run("bookmark.go-to", { name });
	expectSelected(tool, range);
	const saved = (await saveDocx(tool)).bookmarks.filter((bookmark) => bookmark.name === name);
	expect(saved).toHaveLength(1);
	expect(saved[0]).toMatchObject({ ...range, text: chosen.text });
});

test("press.bookmarks.text", async () => {
	const values = random("press.bookmarks.text");
	const [name, marked, rest] = [word(values), word(values), word(values).toLowerCase()];
	const typed = word(values).toLowerCase().slice(0, values.int(2, 5));
	const text = [{ text: marked, bookmark: name }, ` ${rest}.`];
	const tool = await openFile({ name: "marked.docx", bytes: writeDocx({ blocks: [{ text }] }) });
	await place(tool, 1, 1);
	await tool.run("text.type", { text: typed });
	const end = marked.length + typed.length;
	expect(textAt(tool, 1).slice(0, end)).toBe(`${marked[0]}${typed}${marked.slice(1)}`);
	expect(tool.state().bookmarks).toHaveLength(1);
	expect(tool.state().bookmarks[0]).toMatchObject({ name, paragraph: 1, start: 0, to: 1, end });
	await select(tool, { paragraph: 1, start: 0, end });
	await tool.run("text.delete");
	expect(tool.state().bookmarks.map((bookmark) => bookmark.name)).not.toContain(name);
});

test("press.bookmarks.move", async () => {
	const values = random("press.bookmarks.move");
	const [name, marked] = [word(values), word(values)];
	const [chosen, rest] = [word(values).toLowerCase(), word(values).toLowerCase()];
	const text = [{ text: marked, bookmark: name }, ` ${chosen} ${rest}.`];
	const tool = await openFile({ name: "marked.docx", bytes: writeDocx({ blocks: [{ text }] }) });
	const before = textAt(tool, 1);
	const { start, end } = await selectText(tool, 1, chosen);
	await tool.run("bookmark.add", { name: name.toLowerCase() });
	await selectText(tool, 1, chosen);
	const link = await tool.run("edit.copy-link-to-location");
	expect(link).toMatch(/^#_Link\d{9}$/);
	await placeAtEnd(tool, 1);
	await tool.run("edit.paste");
	const listed = (await tool.run("bookmark.list")) as string[];
	expect(listed.map((each) => each.toLowerCase())).toEqual([name.toLowerCase()]);
	const { bookmarks, links } = tool.state();
	const hidden = String(link).slice(1);
	for (const each of [listed[0], hidden]) {
		const found = bookmarks.filter((bookmark) => bookmark.name === each);
		expect(found).toHaveLength(1);
		expect(found[0]).toMatchObject({ paragraph: 1, start, to: 1, end });
	}
	const after = textAt(tool, 1);
	expect(after.startsWith(before)).toBe(true);
	expect(after.slice(before.length).trim()).toBe(chosen);
	expect(links).toHaveLength(1);
	expect(links[0]).toMatchObject({ place: hidden, address: null, paragraph: 1 });
	expect(after.slice(links[0]?.start, links[0]?.end).trim()).toBe(chosen);
	expect(links[0]?.start).toBeGreaterThanOrEqual(before.length);
});

test("press.bookmarks.names", async () => {
	const values = random("press.bookmarks.names");
	const line = makeLine(values);
	const tool = await openFile(line.file);
	await selectText(tool, 1, line.word(1, values.int(2, 6)).text);
	const name = word(values).toLowerCase();
	for (const wrong of [`${values.int(2, 9)}nd`, `my ${name}`, `_${name}`]) {
		expect(await problemAfter(tool, () => tool.run("bookmark.add", { name: wrong }))).toBe(
			"A bookmark name starts with a letter and holds only letters, digits and underscores, 40 at most.",
		);
	}
	const missing = word(values);
	expect(await problemAfter(tool, () => tool.run("bookmark.delete", { name: missing }))).toBe(
		`There is no bookmark named ${missing}.`,
	);
	expect(tool.state().bookmarks).toEqual([]);
});

test("press.bookmarks.list", async () => {
	const values = random("press.bookmarks.list");
	const line = makeLine(values);
	const names = [word(values)];
	while (names.length < 2 || names[0]?.[0] === names[1]?.[0]) names[1] = word(values, names);
	// The alphabet and the text put them in opposite orders.
	const [first = "", last = ""] = names.sort().reverse();
	const [one, two, three] = [1, 3, 5].map((position) => line.word(1, position));
	const { text: whole } = line.paragraph(1);
	const text = [
		whole.slice(0, one?.start),
		{ text: one?.text ?? "", bookmark: first },
		whole.slice(one?.end, two?.start),
		{ text: two?.text ?? "", link: `#${first}` },
		whole.slice(two?.end, three?.start),
		{ text: three?.text ?? "", bookmark: last },
		whole.slice(three?.end),
	];
	const tool = await openFile({ name: line.file.name, bytes: writeDocx({ blocks: [{ text }] }) });
	expect(await tool.run("bookmark.list", { sortBy: "Name" })).toEqual([last, first]);
	expect(await tool.run("bookmark.list", { sortBy: "Location" })).toEqual([first, last]);
	await tool.run("bookmark.delete", { name: first });
	expect(textsIn(tool)).toEqual([whole]);
	expect(await tool.run("bookmark.list")).toEqual([last]);
	await place(tool, 1, (two?.start ?? 0) + 2);
	expect(await problemAfter(tool, () => tool.run("edit.open-link"))).toBe(
		`There is no bookmark named ${first}.`,
	);
});

test("press.bookmarks.settings", async () => {
	const tool = await openFixture("fox.docx");
	await selectText(tool, 1, "quick");
	await expectSettings(tool, "press.bookmarks");
	expect(await dialogSettings(tool, "bookmark.list")).toMatchObject({
		sortBy: "Name",
		hidden: false,
	});
});
