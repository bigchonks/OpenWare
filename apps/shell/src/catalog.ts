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
 * The result count in words: "1 app in PDF for “merge”", or "2 apps related to “sound”" when no
 * app's own text has the words.
 */
export function resultSummary(count: number, query: string, tag?: string, related = false): string {
	const apps = count === 1 ? "1 app" : `${count === 0 ? "No" : count} apps`;
	const within = tag === undefined ? "" : ` in ${tag}`;
	const words = query.trim();
	if (words === "") return `${apps}${within}`;
	return `${apps}${within} ${related ? "related to" : "for"} “${words}”`;
}
