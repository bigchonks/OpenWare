import { expect, test } from "vitest";
import {
	type Docx,
	descendants,
	dialogSettings,
	expectSettings,
	find,
	findAll,
	makeLine,
	openFile,
	place,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	textAt,
	textIn,
} from "./support.ts";
import {
	addSource,
	Cast,
	citeInTurn,
	codesOf,
	names,
	placeInCitation,
	savedCodes,
	savedSources,
	tagOf,
	withRoom,
} from "./support-sources.ts";

const sourcesOf = (docx: Docx) => findAll(savedSources(docx), "b:Source");

test("press.citations.add", async () => {
	const values = random("press.citations.add");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const book = cast.book(cast.person());
	const text = line.paragraph(1).text;
	const tool = await openFile(line.file);
	await place(tool, 1, text.length - 1);
	await addSource(tool, book);
	expect(textAt(tool, 1)).toBe(`${text.slice(0, -1)} (${book.person.last}, ${book.year}).`);
	const docx = await saveDocx(tool);
	expect(codesOf(docx, "CITATION")).toEqual([`CITATION ${book.tag} \\l 2057`]);
	const [source, ...others] = sourcesOf(docx);
	expect(others).toEqual([]);
	expect(textIn(find(source, "b:Tag"))).toBe(book.tag);
	expect(textIn(find(source, "b:SourceType"))).toBe("Book");
	expect(descendants(source, "b:Last").map(textIn)).toEqual([book.person.last]);
	expect(descendants(source, "b:First").map(textIn)).toEqual([book.person.first]);
	expect(textIn(find(source, "b:Title"))).toBe(book.title);
});

test("press.citations.pages", async () => {
	const values = random("press.citations.pages");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const book = cast.book(cast.person());
	const pages = String(values.int(2, 400));
	const text = line.paragraph(1).text;
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await addSource(tool, book);
	const edit = async (settings: Record<string, unknown>) => {
		await placeInCitation(tool);
		const none = { suppressAuthor: false, suppressYear: false, suppressTitle: false };
		await tool.run("reference.edit-citation", { ...none, ...settings });
		const [code = ""] = await savedCodes(tool, "CITATION");
		const switches = code.split(" ").slice(2);
		return {
			text: textAt(tool, 1),
			author: switches.includes("\\n"),
			year: switches.includes("\\y"),
			pages: code.match(/\\p "?([^\s"]+)/)?.[1] ?? null,
		};
	};
	expect(await edit({ pages })).toEqual({
		text: `${text} (${book.person.last}, ${book.year}, p. ${pages})`,
		...{ author: false, year: false, pages },
	});
	expect(await edit({ pages, suppressAuthor: true })).toEqual({
		text: `${text} (${book.year}, p. ${pages})`,
		...{ author: true, year: false, pages },
	});
	expect(await edit({ pages: "", suppressYear: true })).toEqual({
		text: `${text} (${book.person.last})`,
		...{ author: false, year: true, pages: null },
	});
});

test("press.citations.several", async () => {
	const values = random("press.citations.several");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const [first = "", second = ""] = cast.sorted(2);
	const book = cast.book(cast.person(second));
	const [lead, other] = [cast.person(first), cast.person()];
	const year = cast.year();
	const start = values.int(10, 49);
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await addSource(tool, book);
	await placeInCitation(tool);
	await addSource(tool, {
		...{ type: "Journal Article", author: names(lead, other), title: cast.next(), year },
		...{ container: `${cast.next()} Studies`, volume: "12", issue: "3" },
		pages: `${start}-${start + 40}`,
	});
	expect(textAt(tool, 1)).toBe(
		`${line.paragraph(1).text} (${lead.last} & ${other.last}, ${year}; ${second}, ${book.year})`,
	);
	const [code = "", ...others] = await savedCodes(tool, "CITATION");
	expect(others).toEqual([]);
	expect(code.startsWith(`CITATION ${book.tag} `), code).toBe(true);
	expect(`${code} `).toContain(`\\m ${tagOf(lead.last, year)} `);
});

test("press.citations.placeholder", async () => {
	const values = random("press.citations.placeholder");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const [name, title, year] = [`${cast.next()} Trust`, cast.next(), cast.year()];
	const text = line.paragraph(1).text;
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await tool.run("reference.placeholder");
	expect(textAt(tool, 1)).toBe(`${text} (Placeholder1)`);
	await tool.run("reference.edit-source", {
		source: "Placeholder1",
		fields: { type: "Book", corporateAuthor: true, corporateName: name, title, year },
	});
	expect(textAt(tool, 1)).toBe(`${text} (${name}, ${year})`);
	const saved = sourcesOf(await saveDocx(tool));
	expect(saved.map((source) => textIn(find(source, "b:Tag")))).toEqual(["Placeholder1"]);
});

test("press.citations.edit-source", async () => {
	const values = random("press.citations.edit-source");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const book = cast.book(cast.person());
	const other = cast.book(cast.person());
	const missing = cast.next();
	const later = String(Number(book.year) + 1);
	const tool = await openFile(withRoom(line, 2));
	await citeInTurn(
		tool,
		() => addSource(tool, book),
		() => tool.run("reference.citation", { source: book.tag }),
	);
	const text = line.paragraph(1).text;
	const last = book.person.last;
	expect(textAt(tool, 1)).toBe(`${text} (${last}, ${book.year}) (${last}, ${book.year})`);
	await placeInCitation(tool);
	await tool.run("reference.citation-to-text");
	await tool.run("reference.edit-source", { source: book.tag, fields: { year: later } });
	const changed = `${text} (${last}, ${later}) (${last}, ${book.year})`;
	expect(textAt(tool, 1)).toBe(changed);
	await place(tool, 1);
	expect(
		await problemAfter(tool, () =>
			tool.run("reference.add-source", { type: "Book", author: other.author, tag: book.tag }),
		),
	).toBe(`There is already a source ${book.tag}.`);
	expect(await problemAfter(tool, () => tool.run("reference.citation", { source: missing }))).toBe(
		`There is no source ${missing}.`,
	);
	expect(textAt(tool, 1)).toBe(changed);
	expect(await savedCodes(tool, "CITATION")).toHaveLength(1);
});

test("press.citations.settings", async () => {
	const values = random("press.citations.settings");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await addSource(tool, cast.book(cast.person()));
	await placeInCitation(tool);
	await expectSettings(tool, "press.citations");
	expect(await dialogSettings(tool, "reference.add-source")).toMatchObject({
		...{ type: "Book", corporateAuthor: false },
	});
	expect(await dialogSettings(tool, "reference.edit-citation")).toMatchObject({
		...{ suppressAuthor: false, suppressYear: false, suppressTitle: false },
	});
});
