import { lineOf } from "../check/rust-source.ts";
import { code, type Finding, finding } from "../check/types.ts";

const TAG =
	/<([a-zA-Z][^\s/>]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/g;
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const URL_ATTRIBUTES = new Set(["src", "href", "srcset", "poster", "action", "formaction", "data"]);
const OTHER_ORIGIN = /^(?:[a-z][a-z0-9+.-]*:|\/\/|\\\\)/i;

interface Attribute {
	name: string;
	value: string;
}

function blankComments(text: string): string {
	return text.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, " "));
}

const NAMED_ENTITIES: Record<string, string> = {
	colon: ":",
	tab: "\t",
	newline: "\n",
	num: "#",
	excl: "!",
	lpar: "(",
	rpar: ")",
	comma: ",",
	percnt: "%",
	semi: ";",
	quot: '"',
	apos: "'",
	amp: "&",
};

function decodeEntity(entity: string, body: string): string {
	const lower = body.toLowerCase();
	const hex = lower.startsWith("#x");
	const number = lower.startsWith("#")
		? Number.parseInt(lower.slice(hex ? 2 : 1), hex ? 16 : 10)
		: Number.NaN;
	if (Number.isNaN(number)) return NAMED_ENTITIES[lower] ?? entity;
	return number <= 0x10ffff ? String.fromCodePoint(number) : entity;
}

export function decodeEntities(value: string): string {
	return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, decodeEntity);
}

function attributesOf(source: string): Attribute[] {
	return [...source.matchAll(ATTRIBUTE)].map((match) => ({
		name: (match[1] ?? "").toLowerCase(),
		value: decodeEntities(match[2] ?? match[3] ?? match[4] ?? ""),
	}));
}

function isJavascriptUrl(value: string): boolean {
	const visible = [...value].filter((char) => char.charCodeAt(0) > 0x20).join("");
	return /^javascript:/i.test(visible);
}

function pointsElsewhere(attribute: Attribute): boolean {
	if (!URL_ATTRIBUTES.has(attribute.name)) return false;
	return attribute.value.split(",").some((part) => OTHER_ORIGIN.test(part.trim()));
}

function attributeProblem(attribute: Attribute): [string, string] | undefined {
	if (attribute.name.startsWith("on")) {
		return [
			"security:event-attribute",
			`The ${code(attribute.name)} attribute runs inline code. Attach the handler in a Solid component, like \`<button onClick={save}>\`.`,
		];
	}
	if (isJavascriptUrl(attribute.value)) {
		return [
			"security:javascript-url",
			"`javascript:` URLs run inline code. Use a button with an `onClick` handler in a Solid component.",
		];
	}
	if (pointsElsewhere(attribute)) {
		return [
			"security:external-source",
			`${code(`${attribute.name}="${attribute.value}"`)} points to another origin, and tools have no network access. Put the file in the tool and reference it with a path like \`/src/main.tsx\`.`,
		];
	}
	return undefined;
}

function tagProblems(tag: string, attributes: Attribute[]): [string, string][] {
	const problems = attributes.flatMap((attribute) => {
		const problem = attributeProblem(attribute);
		return problem === undefined ? [] : [problem];
	});
	if (tag === "script" && !attributes.some((attribute) => attribute.name === "src")) {
		problems.push([
			"security:inline-script",
			'Inline `<script>` code is not allowed. Put the code in src/ and load it with `<script type="module" src="/src/main.tsx"></script>`.',
		]);
	}
	return problems;
}

/** Inline scripts, other-origin sources, event attributes and `javascript:` URLs in a tool's index.html. */
export function htmlFindings(path: string, text: string): Finding[] {
	return [...blankComments(text).matchAll(TAG)].flatMap((match) => {
		const line = lineOf(text, match.index);
		const tag = (match[1] ?? "").toLowerCase();
		return tagProblems(tag, attributesOf(match[2] ?? "")).map(([rule, message]) =>
			finding(rule, path, message, line),
		);
	});
}
