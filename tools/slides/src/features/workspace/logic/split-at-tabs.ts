/** Some of a run's text: a tab, or the text between two. */
interface TabbedPart {
	readonly text: string;
	/** Where it starts in the run. */
	readonly start: number;
}

/** A run's text split into its tabs and what is between them. */
export function splitAtTabs(text: string): TabbedPart[] {
	const parts: TabbedPart[] = [];
	let start = 0;
	for (const part of text.split(/(\t)/)) {
		if (part !== "") parts.push({ text: part, start });
		start += part.length;
	}
	return parts;
}
