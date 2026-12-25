import { characterAt } from "./parse-xml.ts";

/** The elements that hold nothing to read. */
const UNREAD = new Set(["head", "script", "style", "template", "title"]);

/** The elements that start a line of their own. */
const BLOCKS = new Set([
	...["address", "article", "aside", "blockquote", "br", "dd", "div", "dl", "dt", "figure"],
	...["footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "main", "nav"],
	...["ol", "p", "pre", "section", "table", "tr", "ul"],
]);

/** The parts of web content: a comment, a tag with its slash and name, or text. */
const PARTS =
	/<!--[\s\S]*?(?:-->|$)|<[!?][^>]*>|<(\/?)([a-z][\w:-]*)(?:"[^"]*"|'[^']*'|[^'"<>])*>|[^<]+|</gi;

const NAMED: Readonly<Record<string, string>> = {
	...{ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00A0" },
	...{ ndash: "–", mdash: "—", hellip: "…", bull: "•", middot: "·" },
	...{ lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”" },
	...{ copy: "©", reg: "®", trade: "™", euro: "€", pound: "£" },
};

const LAST_CHARACTER = 0x10_ffff;

/** The character that a reference such as &amp; or &#8364; stands for, or the reference where it stands for none. */
function character(reference: string, name: string): string {
	if (!name.startsWith("#")) return NAMED[name] ?? reference;
	const code = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
	return code > 0 && code <= LAST_CHARACTER ? characterAt(code) : reference;
}

function readText(text: string): string {
	return text
		.replace(/[ \t\r\n]+/g, " ")
		.replace(/&(#x[\da-f]{1,6}|#\d{1,7}|[a-z]+);/gi, character);
}

/** What a tag adds to the text around it. */
function readTag(name: string, isEnd: boolean): string {
	if (BLOCKS.has(name)) return "\n";
	return isEnd && (name === "td" || name === "th") ? "\t" : "";
}

/** Text and tags without the elements that hold nothing to read. */
function readableParts(html: string) {
	let unread: string | undefined;
	return [...html.matchAll(PARTS)].flatMap(([part, slash, tag]) => {
		const name = tag?.toLowerCase();
		const isEnd = slash === "/";
		if (unread !== undefined) {
			if (isEnd && name === unread) unread = undefined;
			return [];
		}
		if (name !== undefined && UNREAD.has(name) && !isEnd) unread = name;
		return [{ part, name, isEnd }];
	});
}

/** The text of web content, a line for each of its paragraphs, list items and rows, and a tab between two cells. */
export function htmlLines(html: string): string {
	const text = readableParts(html).map(({ part, name, isEnd }) => {
		if (name !== undefined) return readTag(name, isEnd);
		return /^<[!?]/.test(part) ? "" : readText(part);
	});
	const lines = text.join("").split("\n");
	return lines
		.map((line) => line.replace(/ {2,}/g, " ").trim())
		.filter((line) => line !== "")
		.join("\n");
}
