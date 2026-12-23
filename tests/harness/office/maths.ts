import { descendants, findAll, type XmlElement } from "./xml.ts";

// Office Math (m:oMath) as the tests read it.

/** The text an element of an equation holds, white space between its elements left out. */
export function mathText(element: XmlElement | undefined): string {
	return descendants(element, "m:t")
		.map((each) => each.text)
		.join("");
}

const PARTS: Readonly<Record<string, readonly [string, ...string[]]>> = {
	"m:sSup": ["sup", "m:e", "m:sup"],
	"m:sSub": ["sub", "m:e", "m:sub"],
	"m:sSubSup": ["subsup", "m:e", "m:sub", "m:sup"],
	"m:f": ["frac", "m:num", "m:den"],
	"m:rad": ["root", "m:deg", "m:e"],
	"m:nary": ["nary", "m:sub", "m:sup", "m:e"],
	"m:func": ["func", "m:fName", "m:e"],
};

function formOf(element: XmlElement): string {
	if (element.name === "m:t") return element.text;
	const parts = PARTS[element.name];
	if (parts !== undefined) {
		const [name, ...slots] = parts;
		return `${name}(${slots.map((slot) => findAll(element, slot).map(formOf).join("")).join(",")})`;
	}
	const listed = { "m:d": "brackets", "m:m": "matrix", "m:mr": "row" }[element.name];
	const held = element.children.filter((child) => !child.name.endsWith("Pr"));
	return listed === undefined
		? held.map(formOf).join("")
		: `${listed}(${held.map(formOf).join(",")})`;
}

/**
 * What an m:oMath holds, however its text is split into runs, without white space: its text with
 * each structure as a name and its slots, such as sup(a,2)+sup(b,2)=sup(c,2), frac(a,b), root(,2),
 * nary(k=0,n,k), brackets(x+y), matrix(row(1,2),row(3,4)) and func(sin,x). Mathematical italic
 * letters read as the plain ones.
 */
export function mathForm(maths: XmlElement | undefined): string {
	return maths === undefined ? "" : formOf(maths).normalize("NFKC").replace(/\s+/g, "");
}

/** Whether an Office Math switch such as m:degHide or m:nor is on: there, and not set to 0, off or false. */
export function mathSwitch(element: XmlElement | undefined): boolean {
	return (
		element !== undefined && !["0", "off", "false"].includes(element.attributes["m:val"] ?? "1")
	);
}
