import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	makeLine,
	openFile,
	placeAtEnd,
	problemAfter,
	random,
	textsIn,
} from "./support.ts";
import { addSource, type Book, Cast, listSources, tags } from "./support-sources.ts";

test("press.manage-sources.master", async () => {
	const values = random("press.manage-sources.master");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const book = cast.book(cast.person());
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await addSource(tool, book);
	await tool.run("file.new", { unsaved: "discard" });
	const before = await listSources(tool);
	expect(before.current).toEqual([]);
	expect(tags(before.master)).toEqual([book.tag]);
	await tool.run("reference.copy-source", { source: book.tag });
	expect(tags((await listSources(tool)).current)).toEqual([book.tag]);
	await tool.run("reference.citation", { source: book.tag });
	expect(textsIn(tool)).toEqual([`(${book.person.last}, ${book.year})`]);
});

test("press.manage-sources.delete", async () => {
	const values = random("press.manage-sources.delete");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const [cited, other] = [cast.book(cast.person()), cast.book(cast.person())];
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await addSource(tool, cited);
	await addSource(tool, { ...other, cite: false });
	const remove = (source: string) => tool.run("reference.delete-source", { source });
	expect(await problemAfter(tool, () => remove(cited.tag))).toBe(
		`${cited.tag} is cited in this document.`,
	);
	await remove(other.tag);
	const { current, master } = await listSources(tool);
	expect(current.map(({ tag, cited: used }) => [tag, used])).toEqual([[cited.tag, true]]);
	expect(tags(master)).toContain(other.tag);
});

test("press.manage-sources.replace", async () => {
	const values = random("press.manage-sources.replace");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const book = cast.book(cast.person());
	const later = String(Number(book.year) + 1);
	const tool = await openFile(line.file);
	await addSource(tool, { ...book, cite: false });
	await tool.run("reference.edit-source", { source: book.tag, fields: { year: later } });
	const year = async () => (await listSources(tool)).current.map((source) => source.year);
	await expect(
		tool.run("reference.copy-source", { source: book.tag, to: "current" }),
	).rejects.toThrow(`The list already has a source ${book.tag}. Replace it?`);
	expect(await year()).toEqual([later]);
	await tool.run("reference.copy-source", { source: book.tag, to: "current", replace: true });
	expect(await year()).toEqual([book.year]);
});

test("press.manage-sources.search", async () => {
	const values = random("press.manage-sources.search");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const start = values.int(1990, 2015);
	const years = values.shuffle([start, start + values.int(1, 4), start + values.int(5, 9)]);
	const books = years.map((year) => cast.book(cast.person(), String(year)));
	const tool = await openFile(line.file);
	for (const book of books) await addSource(tool, { ...book, cite: false });
	const by = (key: "year" | "title") =>
		[...books].sort((one, other) => (one[key] < other[key] ? -1 : 1)).map((book) => book.tag);
	const current = async (args: Record<string, string>) =>
		tags((await listSources(tool, args)).current);
	expect(await current({ sortBy: "Sort by Year" })).toEqual(by("year"));
	expect(await current({ sortBy: "Sort by Title" })).toEqual(by("title"));
	const wanted = values.pick(books) as Book;
	const search = wanted.title.slice(0, 5).toLowerCase();
	expect(await current({ sortBy: "Sort by Title", search })).toEqual([wanted.tag]);
});

test("press.manage-sources.settings", async () => {
	const values = random("press.manage-sources.settings");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const tool = await openFile(line.file);
	await addSource(tool, { ...cast.book(cast.person()), cite: false });
	await expectSettings(tool, "press.manage-sources");
	expect((await dialogSettings(tool, "reference.list-sources")).sortBy).toBe("Sort by Author");
});
