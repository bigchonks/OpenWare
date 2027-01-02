import type {
	DocumentPart,
	DocumentText,
	PressIn,
	PressPlace,
	PressRange,
} from "@openware/tool-sdk/headless";
import type { documentState } from "./state.ts";

// The document in words, for an agent that works in it. Everything in it is named and counted as
// the commands take it: paragraphs of the body from 1, leaving out those inside tables.

type State = ReturnType<typeof documentState>;
type Block = State["body"][number];
type Paragraph = Extract<Block, { kind: "paragraph" }>;
type Table = Extract<Block, { kind: "table" }>;
type Look = Paragraph["mark"];

/** The most of the selected text that is told. */
const MOST_SELECTED = 200;
/** The styles that are told of, those most used first. */
const MOST_STYLES = 12;

/** What an object in line, a note's mark or an equation is read as. */
const inWords = (text: string) =>
	text.replaceAll("\uFFFC", "[object]").replaceAll(/[\v\f]/g, " / ");

/** What text looks like, one fact for each thing that can be told apart. */
function looksOf({ font, size, colour, ...look }: Look): string[] {
	const isPlain = colour.theme === "Automatic";
	return [
		`${font} ${size}`,
		...(look.bold ? ["bold"] : []),
		...(look.italic ? ["italic"] : []),
		...(look.underline === "none" ? [] : ["underlined"]),
		...(look.strike === "none" ? [] : ["struck through"]),
		...(isPlain ? [] : [colour.theme ?? colour.hex]),
	];
}

/** What most of the text in a style looks like, by the style's name, those with most text first. */
function usualLooks(paragraphs: readonly Paragraph[]): ReadonlyMap<string, readonly string[]> {
	const counts = new Map<string, Map<string, number>>();
	for (const { style, runs, mark } of paragraphs) {
		const looks = counts.get(style) ?? new Map<string, number>();
		counts.set(style, looks);
		for (const run of runs.length === 0 ? [{ ...mark, text: "" }] : runs) {
			const look = looksOf(run).join("\n");
			looks.set(look, (looks.get(look) ?? 0) + run.text.length);
		}
	}
	const total = (looks: Map<string, number>) => [...looks.values()].reduce((sum, n) => sum + n, 0);
	const byUse = [...counts].sort(([, a], [, b]) => total(b) - total(a));
	return new Map(
		byUse.map(([style, looks]) => {
			const [[most = ""] = []] = [...looks].sort(([, a], [, b]) => b - a);
			return [style, most.split("\n")];
		}),
	);
}

/** What is different about text from the usual look of its style, such as bold or not bold. */
function differences(run: Look, usual: readonly string[]): string[] {
	const looks = looksOf(run);
	const [font] = usual;
	return [
		...looks.filter((look) => !usual.includes(look)),
		...usual.filter((look) => look !== font && !looks.includes(look)).map((look) => `not ${look}`),
	];
}

interface Usual {
	readonly looks: ReturnType<typeof usualLooks>;
	/** The line spacing of most paragraphs. */
	readonly lines: string;
}

function lineSpacing({ spacing }: Paragraph): string {
	const { rule, value } = spacing.line;
	return rule === "multiple" ? `${Number(value.toFixed(2))} lines` : `${rule} ${value} pt`;
}

/** What most paragraphs have. */
function commonest(values: readonly string[]): string {
	const counts = Map.groupBy(values, (value) => value);
	const [[most = ""] = []] = [...counts].sort(([, a], [, b]) => b.length - a.length);
	return most;
}

/** A paragraph as "[style, what is special about it] its text", with the look of a part of the text round that part. */
function paragraphText(paragraph: Paragraph, usual: Usual): string {
	const { style, align, direction, list, indent } = paragraph;
	const told = paragraph.runs
		.map((run) => ({
			text: run.text,
			look: differences(run, usual.looks.get(style) ?? []).join(", "),
		}))
		.filter(({ text }) => text !== "");
	const looks = new Set(told.map(({ look }) => look));
	const whole = looks.size === 1 ? [...looks].filter(Boolean) : [];
	const facts = [
		style,
		...(align === "left" ? [] : [align]),
		...(direction === "right-to-left" ? [direction] : []),
		...(list === null ? [] : [`list level ${list.level}, ${list.label}`]),
		...(lineSpacing(paragraph) === usual.lines ? [] : [`line spacing ${lineSpacing(paragraph)}`]),
		...(list === null && indent.left !== 0 ? [`indented ${Math.round(indent.left)} pt`] : []),
		...whole,
	];
	const text = told
		.map(({ text, look }) => (look === "" || looks.size === 1 ? text : `{${look}: ${text}}`))
		.join("");
	return `[${facts.join(", ")}] ${inWords(text) || "(empty)"}`;
}

/** All the text in some blocks, tables inside them too. */
function plainText(blocks: readonly Block[]): string {
	return blocks
		.map((block) =>
			block.kind === "paragraph"
				? inWords(block.runs.map(({ text }) => text).join(""))
				: block.rows
						.map(({ cells }) => cells.map((cell) => plainText(cell.blocks)).join(" | "))
						.join(" / "),
		)
		.join(" / ");
}

function tableText({ rows, style }: Table): string {
	const columns = Math.max(0, ...rows.map(({ cells }) => cells.length));
	const lines = rows.map(
		({ cells }, index) =>
			`\n  row ${index + 1}: ${cells.map((cell) => plainText(cell.blocks)).join(" | ")}`,
	);
	return `[${rows.length} rows, ${columns} columns, ${style}]${lines.join("")}`;
}

/** The parts of a text: its paragraphs and its tables, each counted on its own. */
function partsOf(blocks: State["body"], usual: Usual): DocumentPart[] {
	let [paragraphs, tables] = [0, 0];
	return blocks.map((block) => {
		if (block.kind === "paragraph") {
			paragraphs += 1;
			return { name: `${paragraphs}`, text: paragraphText(block, usual) };
		}
		tables += 1;
		return { name: `Table ${tables}`, text: tableText(block) };
	});
}

/** A text other than the body, as a command's argument `in` names it. */
const whereText = (where: PressIn | null) => (where === null ? "" : ` in ${JSON.stringify(where)}`);

const placeText = ({ paragraph, offset, in: where }: PressPlace) =>
	`paragraph ${paragraph}${whereText(where)}, after ${offset} characters`;

function rangeText({ paragraph, start, to, end, in: where }: PressRange): string {
	const from = `paragraph ${paragraph}${whereText(where)}, from ${start}`;
	return to === paragraph ? `${from} to ${end}` : `${from}, to paragraph ${to}, ${end}`;
}

/** What is selected, or where the cursor is. */
function selectedText({ cursor, ranges, text, cells, objects }: State["selection"]): string {
	if (objects.length > 0) return `Selected: ${objects.join(", ")}.`;
	const [first] = cells;
	if (first !== undefined)
		return `Selected: ${cells.length} cells of table ${first.table}, from row ${first.row}, column ${first.column}.`;
	if (text === "") return cursor === null ? "" : `The cursor is in ${placeText(cursor)}.`;
	const more = text.length > MOST_SELECTED ? "..." : "";
	const words = JSON.stringify(text.slice(0, MOST_SELECTED) + more);
	return `Selected: ${ranges.map(rangeText).join("; ")}: ${words}.`;
}

/** Where the body ends, which is where more text goes. */
function endText(body: State["body"]): string {
	const last = body.at(-1);
	if (last?.kind !== "paragraph") return "";
	const count = body.filter(({ kind }) => kind === "paragraph").length;
	const length = last.runs.reduce((sum, { text }) => sum + text.length, 0);
	return `It ends in paragraph ${count}, after ${length} characters.`;
}

function aboutText(state: State, usual: Usual): string {
	const { document, pages, body, mode, selection } = state;
	const styles = [...usual.looks]
		.slice(0, MOST_STYLES)
		.map(([style, look]) => `${style} ${look.join(" ")}`);
	return [
		`${document.name || "An unnamed document"}: pages: ${pages.length}, paragraphs and tables: ${body.length}.`,
		...(mode === "Editing" ? [] : [`The mode is ${mode}.`]),
		endText(body),
		`Styles in use: ${styles.join("; ")}. Line spacing: ${usual.lines}.`,
		selectedText(selection),
	]
		.filter(Boolean)
		.join(" ");
}

/** The document in words: a part for each paragraph and table of the body, then the other texts that hold any and the objects. */
export function documentText(state: State): DocumentText {
	const isParagraph = (block: Block): block is Paragraph => block.kind === "paragraph";
	const paragraphs = state.body.filter(isParagraph);
	const usual = { looks: usualLooks(paragraphs), lines: commonest(paragraphs.map(lineSpacing)) };
	const texts = state.texts
		.map(({ in: where, blocks }) => ({ name: JSON.stringify(where), text: plainText(blocks) }))
		.filter(({ text }) => text.trim() !== "");
	const objects = state.objects.map(({ name, kind, anchor, width, height, page }) => ({
		name,
		text: `[${kind}, ${Math.round(width)} x ${Math.round(height)} pt, page ${page}, at paragraph ${anchor.paragraph}${whereText(anchor.in)}]`,
	}));
	return {
		about: aboutText(state, usual),
		parts: [...partsOf(state.body, usual), ...texts, ...objects],
	};
}
