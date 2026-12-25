import { inWords } from "./search.ts";

const ACRONYMS = new Set([
	"ai",
	"api",
	"csv",
	"gif",
	"html",
	"jpg",
	"json",
	"ocr",
	"pdf",
	"png",
	"qr",
	"svg",
	"url",
	"xml",
]);

/** A readable name for a project id: "pdf-toolkit" becomes "PDF toolkit". */
export function projectLabel(id: string): string {
	return id
		.split("-")
		.filter((word) => word !== "")
		.map((word, index) => {
			if (ACRONYMS.has(word)) return word.toUpperCase();
			return index === 0 ? `${word.charAt(0).toUpperCase()}${word.slice(1)}` : word;
		})
		.join(" ");
}

/**
 * The result count in words: "1 app in PDF for “merge”", or "2 apps similar to Audacity"
 * when the search named well-known programs.
 */
export function resultSummary(
	count: number,
	query: string,
	tag?: string,
	software: readonly string[] = [],
): string {
	const apps = count === 1 ? "1 app" : `${count === 0 ? "No" : count} apps`;
	const within = tag === undefined ? "" : ` in ${tag}`;
	const words = query.trim();
	if (words === "") return `${apps}${within}`;
	if (software.length > 0) return `${apps}${within} similar to ${inWords(software.slice(0, 2))}`;
	return `${apps}${within} for “${words}”`;
}
