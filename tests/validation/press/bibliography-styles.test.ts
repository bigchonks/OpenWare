import { expect, test } from "vitest";
import { makeLine, openFile, placeAtEnd, random } from "./support.ts";
import {
	addSource,
	Cast,
	chooseStyle,
	citeInTurn,
	entries,
	names,
	withRoom,
} from "./support-sources.ts";

/** Months that APA and Chicago write in full and that IEEE, MLA and Vancouver shorten to three letters; Vancouver without the full stop. */
const MONTHS = ["January", "February", "March", "April", "August", "October", "November"];

/** A book, a journal article by two and a web page by an organisation, as the criteria describe them. */
function threeSources(cast: Cast) {
	const { values } = cast;
	const [author, lead, other] = [cast.person(), cast.person(), cast.person()];
	const start = values.int(10, 49);
	const article = {
		...{ lead, other, title: cast.next(), journal: `${cast.next()} Studies`, year: cast.year() },
		...{ volume: String(values.int(2, 60)), issue: String(values.int(1, 12)) },
		...{ from: String(start), to: String(values.int(50, 99)) },
	};
	const date = (year: number) => ({
		...{ year: String(year), month: values.pick(MONTHS), day: String(values.int(1, 28)) },
	});
	const web = {
		...{ title: `${cast.next()} ${cast.next().toLowerCase()}`, site: `${cast.next()} Online` },
		...{ name: `${cast.next()} Trust`, url: `https://example.com/${cast.next().toLowerCase()}` },
		...{ on: date(values.int(2005, 2021)), read: date(values.int(2022, 2026)) },
	};
	return { book: cast.book(author), article, web };
}

type Three = ReturnType<typeof threeSources>;

/** Cites the three in turn in a new document's line, chooses the style and inserts a bibliography, and returns its entries. */
async function bibliography(
	id: string,
	style: string,
	dated = true,
): Promise<Three & { listed: string[] }> {
	const values = random(id);
	const line = makeLine(values);
	const sources = threeSources(new Cast(values, line));
	const { book, article, web } = sources;
	const tool = await openFile(withRoom(line, 3));
	const page = { type: "Web site", corporateAuthor: true, corporateName: web.name };
	await citeInTurn(
		tool,
		() => addSource(tool, book),
		() =>
			addSource(tool, {
				...{ type: "Journal Article", author: names(article.lead, article.other) },
				...{ title: article.title, container: article.journal, year: article.year },
				...{ volume: article.volume, issue: article.issue },
				pages: `${article.from}-${article.to}`,
			}),
		() =>
			addSource(tool, {
				...{ ...page, title: web.title, container: web.site, ...(dated ? web.on : {}) },
				...{ url: web.url, accessed: web.read },
			}),
	);
	await chooseStyle(tool, style);
	await placeAtEnd(tool, 1);
	await tool.run("reference.bibliography");
	return { ...sources, listed: entries(tool) };
}

const short = (month: string) => month.slice(0, 3);

test("press.bibliography-styles.apa", async () => {
	const { book, article, web, listed } = await bibliography("press.bibliography-styles.apa", "APA");
	const { lead, other, title, journal, year, volume, issue, from, to } = article;
	const { person } = book;
	const expected = [
		`${web.name}. (${web.on.year}, ${web.on.month} ${web.on.day}). ${web.title}. ${web.site}. ${web.url}`,
		`${lead.last}, ${lead.initial}., & ${other.last}, ${other.initial}. (${year}). ${title}. ${journal}, ${volume}(${issue}), ${from}\u2013${to}.`,
		`${person.last}, ${person.initial}. (${book.year}). ${book.title}. ${book.publisher}.`,
	];
	expect(listed).toEqual(expected.sort());
});

test("press.bibliography-styles.chicago", async () => {
	const id = "press.bibliography-styles.chicago";
	const { book, article, web, listed } = await bibliography(id, "Chicago", false);
	const { lead, other, title, journal, year, volume, issue, from, to } = article;
	const { read } = web;
	const expected = [
		`${web.name}. n.d. “${web.title}.” ${web.site}. Accessed ${read.month} ${read.day}, ${read.year}. ${web.url}.`,
		`${lead.name}, and ${other.first} ${other.last}. ${year}. “${title}.” ${journal} ${volume} (${issue}): ${from}\u2013${to}.`,
		`${book.person.name}. ${book.year}. ${book.title}. ${book.city}: ${book.publisher}.`,
	];
	expect(listed).toEqual(expected.sort());
});

test("press.bibliography-styles.harvard", async () => {
	const id = "press.bibliography-styles.harvard";
	const { book, article, web, listed } = await bibliography(id, "Harvard");
	const { lead, other, title, journal, year, volume, issue, from, to } = article;
	const { person } = book;
	const { read } = web;
	const expected = [
		`${web.name} (${web.on.year}) ${web.title}. Available at: ${web.url} (Accessed: ${read.day} ${read.month} ${read.year}).`,
		`${lead.last}, ${lead.initial}. and ${other.last}, ${other.initial}. (${year}) ‘${title}’, ${journal}, ${volume}(${issue}), pp. ${from}\u2013${to}.`,
		`${person.last}, ${person.initial}. (${book.year}) ${book.title}. ${book.city}: ${book.publisher}.`,
	];
	expect(listed).toEqual(expected.sort());
});

test("press.bibliography-styles.ieee", async () => {
	const id = "press.bibliography-styles.ieee";
	const { book, article, web, listed } = await bibliography(id, "IEEE");
	const { lead, other, title, journal, year, volume, issue, from, to } = article;
	const { person } = book;
	const { read } = web;
	expect(listed).toEqual([
		`[1]\t${person.initial}. ${person.last}, ${book.title}. ${book.city}: ${book.publisher}, ${book.year}.`,
		`[2]\t${lead.initial}. ${lead.last} and ${other.initial}. ${other.last}, “${title},” ${journal}, vol. ${volume}, no. ${issue}, pp. ${from}\u2013${to}, ${year}.`,
		`[3]\t${web.name}. “${web.title}.” ${web.site}. Accessed: ${short(read.month)}. ${read.day}, ${read.year}. [Online]. Available: ${web.url}`,
	]);
});

test("press.bibliography-styles.mla", async () => {
	const { book, article, web, listed } = await bibliography("press.bibliography-styles.mla", "MLA");
	const { lead, other, title, journal, year, volume, issue, from, to } = article;
	const { on } = web;
	const expected = [
		`${web.name}. “${web.title}.” ${web.site}, ${on.day} ${short(on.month)}. ${on.year}, ${web.url}.`,
		`${lead.name}, and ${other.first} ${other.last}. “${title}.” ${journal}, vol. ${volume}, no. ${issue}, ${year}, pp. ${from}-${to}.`,
		`${book.person.name}. ${book.title}. ${book.publisher}, ${book.year}.`,
	];
	expect(listed).toEqual(expected.sort());
});

test("press.bibliography-styles.vancouver", async () => {
	const id = "press.bibliography-styles.vancouver";
	const { book, article, web, listed } = await bibliography(id, "Vancouver");
	const { lead, other, title, journal, year, volume, issue, from, to } = article;
	const { person } = book;
	const { on, read } = web;
	const date = (each: typeof on) => `${each.year} ${short(each.month)} ${each.day}`;
	expect(listed).toEqual([
		`1.\t${person.last} ${person.initial}. ${book.title}. ${book.city}: ${book.publisher}; ${book.year}.`,
		`2.\t${lead.last} ${lead.initial}, ${other.last} ${other.initial}. ${title}. ${journal}. ${year};${volume}(${issue}):${from}-${to}.`,
		`3.\t${web.name}. ${web.title} [Internet]. ${web.site}; ${date(on)} [cited ${date(read)}]. Available from: ${web.url}`,
	]);
});
