interface OutlinedObject {
	/** Its placeholder's type as p:ph names it, or null for an object that is no placeholder. */
	readonly placeholder: string | null;
	readonly text: {
		readonly paragraphs: readonly {
			readonly level: number;
			readonly runs: readonly { readonly text: string }[];
		}[];
	} | null;
}

/** A paragraph below a slide's title in the Outline. */
interface OutlineLine {
	readonly text: string;
	/** Its list level, from 1. */
	readonly level: number;
}

/** The placeholders whose text the Outline shows below the title: subtitles, bodies and contents. */
const OUTLINED: ReadonlySet<string> = new Set(["subTitle", "body", "obj"]);

/** The paragraphs that the Outline shows below a slide's title, without the empty ones. */
export function outlineLines(objects: readonly OutlinedObject[]): OutlineLine[] {
	return objects
		.filter(({ placeholder }) => OUTLINED.has(placeholder ?? ""))
		.flatMap(({ text }) => text?.paragraphs ?? [])
		.map(({ level, runs }) => ({ level, text: runs.map((run) => run.text).join("") }))
		.filter(({ text }) => text !== "");
}
