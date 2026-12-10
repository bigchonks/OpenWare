function wrapParagraph(paragraph: string, fits: (line: string) => boolean): string[] {
	const lines: string[] = [];
	let line = "";
	for (const word of paragraph.split(/\s+/).filter(Boolean)) {
		const next = line === "" ? word : `${line} ${word}`;
		if (line !== "" && !fits(next)) {
			lines.push(line);
			line = word;
		} else {
			line = next;
		}
	}
	lines.push(line);
	return lines;
}

/** Breaks `text` into lines at its line breaks and between words, so that each line passes
 * `fits` where a word allows it. */
export function wrapLines(text: string, fits: (line: string) => boolean): string[] {
	return text
		.replace(/\r\n?/g, "\n")
		.replace(/\n+$/, "")
		.split("\n")
		.flatMap((paragraph) => wrapParagraph(paragraph, fits));
}
