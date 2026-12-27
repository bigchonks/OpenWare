interface OutlinedText {
	readonly paragraphs: readonly {
		readonly level: number;
		readonly runs: readonly { readonly text: string }[];
	}[];
}

interface OutlinedObject {
	/** Its placeholder's type as p:ph names it, or null for an object that is no placeholder. */
	readonly placeholder: string | null;
	readonly text: OutlinedText | null;
}

/** An object that holds text. */
type WithText<Shape extends OutlinedObject> = Shape & {
	readonly text: NonNullable<Shape["text"]>;
};

/** A paragraph below a slide's title in the Outline. */
interface OutlineLine {
	readonly text: string;
	/** Its list level, from 1. */
	readonly level: number;
}

/** The placeholders whose text the Outline shows below the title: subtitles, bodies and contents. */
const OUTLINED: ReadonlySet<string> = new Set(["subTitle", "body", "obj"]);

/** The objects of a slide or layout whose text goes below the title in the Outline, those without any typed yet among them. */
export function outlineTexts<Shape extends OutlinedObject>(
	objects: readonly Shape[],
): WithText<Shape>[] {
	return objects.filter(
		(object): object is WithText<Shape> =>
			OUTLINED.has(object.placeholder ?? "") && object.text !== null,
	);
}

/** The paragraphs of a text as the Outline shows them. */
export function linesOfText(text: OutlinedText): OutlineLine[] {
	return text.paragraphs.map(({ level, runs }) => ({
		level,
		text: runs.map((run) => run.text).join(""),
	}));
}

/** The paragraphs that the Outline shows below a slide's title, without the empty ones. */
export function outlineLines(objects: readonly OutlinedObject[]): OutlineLine[] {
	return outlineTexts(objects)
		.flatMap(({ text }) => linesOfText(text))
		.filter(({ text }) => text !== "");
}
