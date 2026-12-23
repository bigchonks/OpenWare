import { expect, test } from "vitest";
import {
	descendants,
	makeLine,
	openFile,
	openFixture,
	paragraphAt,
	place,
	placeAtEnd,
	random,
	rangeAt,
	saveDocx,
	stylesIn,
	textAt,
	textIn,
	textsIn,
} from "./support.ts";
import {
	addSource,
	type Book,
	Cast,
	chooseStyle,
	entries,
	italics,
	savedCodes,
	savedControls,
} from "./support-sources.ts";

/** A book's entry in APA. */
function apa(book: Book, year = book.year): string {
	const { last, initial } = book.person;
	return `${last}, ${initial}. (${year}). ${book.title}. ${book.publisher}.`;
}

test("press.bibliography.insert", async () => {
	const values = random("press.bibliography.insert");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const book = cast.book(cast.person());
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await addSource(tool, book);
	await placeAtEnd(tool, 1);
	await tool.run("reference.bibliography", { design: "References" });
	expect(textsIn(tool).slice(1, 3)).toEqual(["References", apa(book)]);
	expect(stylesIn(tool).slice(1, 3)).toEqual(["Heading 1", "Bibliography"]);
	expect(italics(tool, 3, book.title)).toBe(true);
	expect(italics(tool, 3, book.person.last)).toBe(false);
	const docx = await saveDocx(tool);
	const control = savedControls(docx).find(({ properties }) =>
		descendants(properties, "w:docPartGallery").some(
			(gallery) => gallery.attributes["w:val"] === "Bibliographies",
		),
	);
	const codes = [
		descendants(control?.content, "w:instrText").map(textIn).join(""),
		...descendants(control?.content, "w:fldSimple").map((field) => field.attributes["w:instr"]),
	];
	expect(codes.join(" ")).toMatch(/\bBIBLIOGRAPHY\b/);
});

test("press.bibliography.update", async () => {
	const values = random("press.bibliography.update");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const [book, added] = [cast.book(cast.person()), cast.book(cast.person())];
	const after = line.word(1, values.int(2, 5)).text;
	const later = String(Number(book.year) + 1);
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await addSource(tool, book);
	await placeAtEnd(tool, 1);
	await tool.run("reference.bibliography");
	expect(entries(tool)).toEqual([apa(book)]);
	await place(tool, 1, rangeAt(tool, 1, after).end);
	await addSource(tool, added);
	expect(entries(tool)).toEqual([apa(book)]);
	await tool.run("reference.update-citations");
	expect(entries(tool)).toEqual([apa(added), apa(book)].sort());
	await tool.run("reference.edit-source", { source: book.tag, fields: { year: later } });
	expect(entries(tool)).toEqual([apa(added), apa(book, later)].sort());
});

test("press.bibliography.uncited", async () => {
	const values = random("press.bibliography.uncited");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const [first, second] = cast.sorted(2);
	const [cited, uncited] = [cast.book(cast.person(second)), cast.book(cast.person(first))];
	const tool = await openFile(line.file);
	await chooseStyle(tool, "IEEE");
	await placeAtEnd(tool, 1);
	await addSource(tool, { ...uncited, cite: false });
	await addSource(tool, cited);
	await placeAtEnd(tool, 1);
	await tool.run("reference.bibliography");
	const entry = ({ person, title, city, publisher, year }: Book) =>
		`${person.initial}. ${person.last}, ${title}. ${city}: ${publisher}, ${year}.`;
	expect(entries(tool)).toEqual([`[1]\t${entry(cited)}`, `[2]\t${entry(uncited)}`]);
});

test("press.bibliography.empty", async () => {
	const tool = await openFixture("fox.docx");
	await placeAtEnd(tool, 1);
	await tool.run("reference.bibliography", { design: "Works Cited" });
	expect(textAt(tool, 2)).toBe("Works Cited");
	expect(paragraphAt(tool, 2).style).toBe("Heading 1");
	expect(textAt(tool, 3)).toBe("There are no sources in the current document.");
});

test("press.bibliography.text", async () => {
	const values = random("press.bibliography.text");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const book = cast.book(cast.person());
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await addSource(tool, book);
	await placeAtEnd(tool, 1);
	await tool.run("reference.bibliography");
	await place(tool, 2, 3);
	expect(tool.state().disabled).not.toContain("reference.bibliography-to-text");
	await tool.run("reference.bibliography-to-text");
	await chooseStyle(tool, "MLA");
	expect(textAt(tool, 2)).toBe(apa(book));
	expect(textAt(tool, 1)).toBe(`${line.paragraph(1).text} (${book.person.last})`);
	await place(tool, 2, 3);
	expect(tool.state().disabled).toContain("reference.bibliography-to-text");
	expect(await savedCodes(tool, "BIBLIOGRAPHY")).toEqual([]);
});
