import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import { type Random, word } from "../../harness/seed.ts";
import type { DeckSpec, ShapeSpec, SlideSpec } from "./pptx-write.ts";
import { writePptx } from "./pptx-write.ts";

// deck.pptx as the spec's header describes it, and decks shaped like it with words, sizes and
// places drawn from the run's seed (tests/harness/seed.ts), so a tool cannot know them in advance.

/** deck.pptx: three slides in the Openware theme. */
export const DECK = {
	slides: [
		{ layout: "Title Slide", text: [["Quarterly review"], ["Openware"]] },
		{
			layout: "Title and Content",
			text: [["Agenda"], ["Results", "Plans", "Questions"]],
			notes: "Speak slowly",
		},
		{
			layout: "Title Only",
			text: [["Numbers"]],
			shapes: [
				{ name: "Box", left: 240, top: 135, width: 240, height: 135, fill: "accent1", text: "Box" },
				{
					name: "Circle",
					geometry: "ellipse",
					left: 600,
					top: 200,
					width: 180,
					height: 180,
					fill: "accent2",
				},
			],
		},
	],
} as const satisfies DeckSpec;

/** A shape of a made deck's third slide, back to front after its title. Lengths in points. */
export interface MadeShape {
	readonly name: string;
	/** Its a:prstGeom preset: rect for the first, ellipse, roundRect or triangle for the others. */
	readonly geometry: string;
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	/** Its fill, a theme colour: Accent 1 for the first, Accent 2 for the second and so on. */
	readonly fill: string;
	/** Its text: a word for the first, none for the others. */
	readonly text: string;
}

/** A deck made for the run, shaped like deck.pptx, and what it holds where. */
export interface MadeDeck {
	/** Named after a made-up word, such as kovami.pptx. */
	readonly file: HeadlessFile;
	/** Its description, to write variants of it with writePptx. */
	readonly spec: DeckSpec;
	/** Each slide's title in order, such as Kovami tesuli. */
	readonly titles: readonly string[];
	/** Slide 1's subtitle, a Title Slide's. */
	readonly subtitle: string;
	/** Slide 2's level-1 paragraphs, in its Title and Content layout's content placeholder. */
	readonly points: readonly string[];
	/** Slide 2's notes, its only notes page. */
	readonly notes: string;
	/** Slide 3's shapes after Title 1, back to front, on a Title Only slide. */
	readonly shapes: readonly MadeShape[];
}

/** Spreads `count` shapes in columns across the slide below the title, each wholly inside its column. */
function drawShapes(values: Random, count: number, taken: string[]): MadeShape[] {
	const column = 880 / count;
	return Array.from({ length: count }, (_, index) => {
		const name = word(values, taken);
		taken.push(name);
		const width = values.int(Math.round(column * 0.4), Math.round(column * 0.8));
		const height = values.int(60, 160);
		const left = 40 + Math.round(index * column) + values.int(4, Math.floor(column - width - 4));
		const text = index === 0 ? word(values, taken) : "";
		if (text) taken.push(text);
		return {
			name,
			geometry: index === 0 ? "rect" : values.pick(["ellipse", "roundRect", "triangle"]),
			left,
			top: values.int(150, 520 - height),
			width,
			height,
			fill: `accent${(index % 6) + 1}`,
			text,
		};
	});
}

/** A title of two made-up words, the second in lower case, such as Kovami tesuli. */
function title(values: Random, taken: string[]): string {
	const [first, second] = [word(values, taken), word(values, taken)];
	taken.push(first, second);
	return `${first} ${second.toLowerCase()}`;
}

/**
 * A deck shaped like deck.pptx with everything drawn from `values`: a Title Slide, a Title and
 * Content slide with three level-1 paragraphs and notes, and a Title Only slide holding `shapes`
 * shapes (two unless given). `slides` (three unless given) adds Title and Content slides after them.
 */
export function makeDeck(
	values: Random,
	options: { slides?: number; shapes?: number } = {},
): MadeDeck {
	const taken: string[] = ["Title", "Content", "Subtitle"];
	const titles = Array.from({ length: Math.max(3, options.slides ?? 3) }, () =>
		title(values, taken),
	);
	const subtitle = word(values, taken);
	const points = [0, 1, 2].map(() => {
		const point = word(values, taken);
		taken.push(point);
		return point;
	});
	const notes = `${word(values, taken)} ${word(values, taken).toLowerCase()}`;
	const shapes = drawShapes(values, options.shapes ?? 2, taken);
	const [first = "", second = "", third = "", ...rest] = titles;
	const slides: SlideSpec[] = [
		{ layout: "Title Slide", text: [[first], [subtitle]] },
		{ layout: "Title and Content", text: [[second], points], notes },
		{
			layout: "Title Only",
			text: [[third]],
			shapes: shapes.map(({ text, ...shape }): ShapeSpec => (text ? { ...shape, text } : shape)),
		},
		...rest.map(
			(each): SlideSpec => ({ layout: "Title and Content", text: [[each], [word(values, taken)]] }),
		),
	];
	const spec: DeckSpec = { slides };
	const file = { name: `${word(values, taken).toLowerCase()}.pptx`, bytes: writePptx(spec) };
	return { file, spec, titles, subtitle, points, notes, shapes };
}
