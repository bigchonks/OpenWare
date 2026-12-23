import { expect, test } from "vitest";
import {
	makeChapters,
	makeLine,
	openFile,
	place,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	textAt,
} from "./support.ts";
import {
	addSource,
	Cast,
	chooseStyle,
	citeInTurn,
	italics,
	names,
	placeInCitation,
	savedSources,
	tagOf,
	withRoom,
} from "./support-sources.ts";

/** A book by one author and an article by two, whose names come before the book's, older than the book. */
function bookAndArticle(cast: Cast) {
	const [first = "", second = ""] = cast.sorted(2);
	const year = cast.values.int(1995, 2024);
	const [lead, other] = [cast.person(first), cast.person()];
	const book = cast.book(cast.person(second), String(year));
	const article = {
		...{ type: "Journal Article", author: names(lead, other), title: cast.next() },
		...{ container: `${cast.next()} Studies`, year: String(year - cast.values.int(1, 5)) },
	};
	return { book, article, author: book.person.last, lead: lead.last, other: other.last };
}

test("press.citation-styles.six", async () => {
	const values = random("press.citation-styles.six");
	const line = makeLine(values);
	const { book, article, author, lead, other } = bookAndArticle(new Cast(values, line));
	const page = String(values.int(2, 400));
	const tool = await openFile(withRoom(line, 2));
	await citeInTurn(
		tool,
		async () => {
			await addSource(tool, book);
			const end = textAt(tool, 1).length - 1;
			await place(tool, 1, end - 2);
			await tool.run("reference.edit-citation", { pages: page });
		},
		() => addSource(tool, article),
	);
	const text = line.paragraph(1).text;
	const [year, before] = [book.year, article.year];
	const cases = {
		APA: `(${author}, ${year}, p. ${page}) (${lead} & ${other}, ${before})`,
		Chicago: `(${author} ${year}, ${page}) (${lead} and ${other} ${before})`,
		Harvard: `(${author}, ${year}, p. ${page}) (${lead} and ${other}, ${before})`,
		IEEE: `[1, p. ${page}] [2]`,
		MLA: `(${author} ${page}) (${lead} and ${other})`,
	};
	for (const [style, expected] of Object.entries(cases)) {
		await chooseStyle(tool, style);
		expect(textAt(tool, 1), style).toBe(`${text} ${expected}`);
	}
	await chooseStyle(tool, "Vancouver");
	expect(textAt(tool, 1).startsWith(`${text} (1`), textAt(tool, 1)).toBe(true);
	expect(textAt(tool, 1).endsWith(") (2)"), textAt(tool, 1)).toBe(true);
});

test("press.citation-styles.several", async () => {
	const values = random("press.citation-styles.several");
	const line = makeLine(values);
	const { book, article, author, lead, other } = bookAndArticle(new Cast(values, line));
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await addSource(tool, book);
	await placeInCitation(tool);
	await addSource(tool, article);
	const [year, before] = [book.year, article.year];
	const cases = {
		APA: `(${lead} & ${other}, ${before}; ${author}, ${year})`,
		Chicago: `(${author} ${year}; ${lead} and ${other} ${before})`,
		Harvard: `(${lead} and ${other}, ${before}; ${author}, ${year})`,
		IEEE: "[1], [2]",
		MLA: `(${author}; ${lead} and ${other})`,
		Vancouver: "(1,2)",
	};
	for (const [style, expected] of Object.entries(cases)) {
		await chooseStyle(tool, style);
		expect(textAt(tool, 1), style).toBe(`${line.paragraph(1).text} ${expected}`);
	}
});

test("press.citation-styles.authors", async () => {
	const values = random("press.citation-styles.authors");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const three = [cast.person(), cast.person(), cast.person()];
	const fourth = cast.person();
	const [a, b, c] = three.map((person) => person.last);
	const d = fourth.last;
	const [year, other] = [cast.year(), cast.year()];
	const tool = await openFile(withRoom(line, 2));
	const book = { type: "Book", title: cast.next(), author: names(...three), year };
	const second = { type: "Book", title: cast.next(), author: names(fourth, ...three), year: other };
	await citeInTurn(
		tool,
		() => addSource(tool, book),
		() => addSource(tool, second),
	);
	const cases = {
		APA: `(${a} et al., ${year}) (${d} et al., ${other})`,
		Chicago: `(${a}, ${b}, and ${c} ${year}) (${d} et al. ${other})`,
		Harvard: `(${a}, ${b} and ${c}, ${year}) (${d} et al., ${other})`,
		MLA: `(${a} et al.) (${d} et al.)`,
	};
	for (const [style, expected] of Object.entries(cases)) {
		await chooseStyle(tool, style);
		expect(textAt(tool, 1), style).toBe(`${line.paragraph(1).text} ${expected}`);
	}
});

test("press.citation-styles.same-year", async () => {
	const values = random("press.citation-styles.same-year");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const [author, year] = [cast.person(), cast.year()];
	const [early = "", late = ""] = cast.sorted(2);
	const book = { type: "Book", author: author.name, year };
	const tool = await openFile(withRoom(line, 2));
	await citeInTurn(
		tool,
		() => addSource(tool, { ...book, title: late }),
		() => addSource(tool, { ...book, title: early }),
	);
	const last = author.last;
	const text = line.paragraph(1).text;
	await chooseStyle(tool, "APA");
	expect(textAt(tool, 1)).toBe(`${text} (${last}, ${year}b) (${last}, ${year}a)`);
	await chooseStyle(tool, "Chicago");
	expect(textAt(tool, 1)).toBe(`${text} (${last} ${year}b) (${last} ${year}a)`);
	await chooseStyle(tool, "MLA");
	expect(textAt(tool, 1)).toBe(`${text} (${last}, ${late}) (${last}, ${early})`);
	expect([late, early].map((title) => italics(tool, 1, title))).toEqual([true, true]);
	expect(italics(tool, 1, last)).toBe(false);
});

test("press.citation-styles.missing", async () => {
	const values = random("press.citation-styles.missing");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const [title, unknown] = [cast.next(), cast.next()];
	const text = line.paragraph(1).text;
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await addSource(tool, { type: "Book", title });
	const cases = {
		APA: `(${title}, n.d.)`,
		Chicago: `(${title}, n.d.)`,
		Harvard: `(${title}, no date)`,
		MLA: `(${title})`,
	};
	for (const [style, expected] of Object.entries(cases)) {
		await chooseStyle(tool, style);
		expect(textAt(tool, 1), style).toBe(`${text} ${expected}`);
		expect(italics(tool, 1, title), style).toBe(true);
	}
	expect(await problemAfter(tool, () => chooseStyle(tool, unknown))).toBe(
		`There is no citation style ${unknown}.`,
	);
	expect(textAt(tool, 1)).toBe(`${text} ${cases.MLA}`);
});

test("press.citation-styles.renumber", async () => {
	const values = random("press.citation-styles.renumber");
	const chapters = makeChapters(values, 4);
	const cast = new Cast(values, chapters);
	const { book, article, lead } = bookAndArticle(cast);
	const tool = await openFile(chapters.file);
	await chooseStyle(tool, "IEEE");
	await placeAtEnd(tool, 11);
	await addSource(tool, book);
	await placeAtEnd(tool, 15);
	await addSource(tool, article);
	const expectEnds = (...marks: string[]) => {
		const expected = [3, 11, 15].map(
			(at, index) => `${chapters.paragraph(at).text}${marks[index]}`,
		);
		expect([3, 11, 15].map((at) => textAt(tool, at))).toEqual(expected);
	};
	expectEnds("", " [1]", " [2]");
	await placeAtEnd(tool, 3);
	await tool.run("reference.citation", { source: tagOf(lead, article.year) });
	expectEnds(" [1]", " [2]", " [1]");
	await chooseStyle(tool, "Vancouver");
	expectEnds(" (1)", " (2)", " (1)");
	expect(savedSources(await saveDocx(tool)).attributes.StyleName).toBe("Vancouver");
});
