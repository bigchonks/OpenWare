type Measure = (text: string) => number;

/** The start of a word that fits a width, one character at least. */
function fittingStart(word: string, width: number, measure: Measure): string {
	let fitting = "";
	for (const character of word) {
		if (fitting !== "" && measure(fitting + character) > width) break;
		fitting += character;
	}
	return fitting;
}

/** A word in the parts that each fit a width. */
function wordParts(word: string, width: number, measure: Measure): string[] {
	const parts: string[] = [];
	let rest = word;
	while (measure(rest) > width && [...rest].length > 1) {
		const start = fittingStart(rest, width, measure);
		parts.push(start);
		rest = rest.slice(start.length);
	}
	return [...parts, rest];
}

function wrapParagraph(text: string, width: number, measure: Measure): string[] {
	const lines: string[] = [];
	for (const [at, word] of text.split(" ").entries()) {
		const joined = `${lines.at(-1)} ${word}`;
		if (at > 0 && measure(joined) <= width) lines[lines.length - 1] = joined;
		else lines.push(...wordParts(word, width, measure));
	}
	return lines;
}

/** Cuts a text into lines no wider than a width, at the spaces between its words where there are any. */
export function wrapText(text: string, width: number, measure: Measure): string[] {
	return text.split("\n").flatMap((paragraph) => wrapParagraph(paragraph, width, measure));
}
