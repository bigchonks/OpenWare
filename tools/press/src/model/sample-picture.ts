/** A piece of a sample's text and its look, its colour as #RRGGBB and lengths in points. */
interface SampleText {
	readonly text: string;
	readonly size: number;
	readonly colour: string;
	readonly bold?: boolean;
	readonly capitals?: boolean;
	readonly spread?: number;
	/** The colour behind it. */
	readonly background?: string | undefined;
}

/** A header or footer as its sample shows it. */
interface Sample {
	readonly texts: readonly {
		readonly at: "left" | "center" | "right";
		readonly pieces: readonly SampleText[];
	}[];
	readonly line?: { readonly width: number; readonly colour: string } | undefined;
	readonly fill?: string | undefined;
	readonly isLineAbove: boolean;
}

/** The size of a sample, in units of its own. */
const WIDTH = 240;
const HEIGHT = 32;
/** How far the text is from the left and right edges, and where its baseline is. */
const MARGIN = 12;
const BASELINE = 20;
/** How far a line is from the top or the bottom. */
const LINE_EDGE = 5;
/** How much smaller than in the document the text is. */
const SCALE = 0.9;
/** About how wide a character is, and how far what is behind it reaches above and below the baseline, in sizes of the text. */
const CHARACTER = 0.45;
const ABOVE = 1;
const BELOW = 0.35;

const ENTITIES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };

const PLACES = {
	left: { x: MARGIN, anchor: "start" },
	center: { x: WIDTH / 2, anchor: "middle" },
	right: { x: WIDTH - MARGIN, anchor: "end" },
} as const;

function escaped(text: string): string {
	return text.replace(/[&<>]/g, (character) => ENTITIES[character] ?? character);
}

function pieceMarkup({ text, size, colour, bold, capitals, spread = 0 }: SampleText): string {
	const shown = escaped(capitals ? text.toUpperCase() : text);
	const weight = bold ? "bold" : "normal";
	const look = `font-size="${size * SCALE}" font-weight="${weight}" letter-spacing="${spread}"`;
	return `<tspan ${look} fill="${colour}">${shown}</tspan>`;
}

/** What is drawn behind a text whose pieces all have one background. */
function backgroundMarkup({ at, pieces }: Sample["texts"][number]): string {
	const [first] = pieces;
	if (first?.background === undefined) return "";
	const size = first.size * SCALE;
	const width = pieces.map(({ text }) => text).join("").length * CHARACTER * size;
	const { x, anchor } = PLACES[at];
	const left = x - { start: 0, middle: width / 2, end: width }[anchor];
	const box = `x="${left}" y="${BASELINE - ABOVE * size}" width="${width}"`;
	return `<rect ${box} height="${(ABOVE + BELOW) * size}" fill="${first.background}"/>`;
}

function lineMarkup({ line, isLineAbove }: Sample): string {
	if (line === undefined) return "";
	const y = isLineAbove ? LINE_EDGE : HEIGHT - LINE_EDGE;
	const ends = `x1="${MARGIN}" x2="${WIDTH - MARGIN}" y1="${y}" y2="${y}"`;
	return `<line ${ends} stroke="${line.colour}" stroke-width="${line.width}"/>`;
}

function fillMarkup({ fill }: Sample): string {
	if (fill === undefined) return "";
	const inner = MARGIN / 2;
	const size = `width="${WIDTH - MARGIN}" height="${HEIGHT - 2 * LINE_EDGE}"`;
	return `<rect x="${inner}" y="${LINE_EDGE}" ${size} fill="${fill}"/>`;
}

/** The address of a picture that draws a header or footer on white paper, a filled one without its line. */
export function samplePicture(sample: Sample): string {
	const texts = sample.texts.map(({ at, pieces }) => {
		const { x, anchor } = PLACES[at];
		const place = `x="${x}" y="${BASELINE}" text-anchor="${anchor}" xml:space="preserve"`;
		const text = `<text ${place}>${pieces.map(pieceMarkup).join("")}</text>`;
		return `${backgroundMarkup({ at, pieces })}${text}`;
	});
	const drawn = sample.fill === undefined ? lineMarkup(sample) : fillMarkup(sample);
	const markup = [
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}"`,
		` width="${WIDTH}" height="${HEIGHT}" font-family="Inter, Arial, sans-serif">`,
		`<rect width="100%" height="100%" fill="white"/>`,
		...[drawn, ...texts, "</svg>"],
	];
	return `data:image/svg+xml,${encodeURIComponent(markup.join(""))}`;
}
