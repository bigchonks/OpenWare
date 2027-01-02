import type { DocumentPart, DocumentText } from "@openware/tool-sdk/headless";
import type { DocumentState } from "./state.ts";

// The presentation in words, for an agent that works in it: a part for each slide, which commands
// count from 1, with the objects on it by the names commands take.

type SlideObject = DocumentState["slides"][number]["objects"][number];
type Text = NonNullable<SlideObject["text"]>;
type Run = Text["paragraphs"][number]["runs"][number];

/** The layouts that are told of. */
const MOST_LAYOUTS = 12;

const rounded = (length: number) => Math.round(length);

/** The size and the colour of text and what else is done to it. */
function lookOf({ font, size, colour, ...look }: Run): string {
	return [
		`${font} ${size}`,
		...(look.bold ? ["bold"] : []),
		...(look.italic ? ["italic"] : []),
		...(look.underline === "none" ? [] : ["underlined"]),
		colour.theme ?? colour.hex,
	].join(", ");
}

const wordsOf = ({ runs }: Text["paragraphs"][number]) => runs.map(({ text }) => text).join("");

/** The paragraphs of a text, each list level a step further in. */
function textLines(text: Text): string {
	return text.paragraphs
		.map((paragraph) => `${"  ".repeat(paragraph.level - 1)}${wordsOf(paragraph)}`)
		.join(" / ")
		.replaceAll("\v", " ");
}

/** What fills an object, where it has a fill of its own. */
function fillText({ fill }: SlideObject): string[] {
	if (fill.kind === "none") return [];
	return [`fill ${fill.colour?.theme ?? fill.colour?.hex ?? fill.kind}`];
}

function tableText({ table }: SlideObject): string {
	if (table === null) return "";
	return table.cells
		.map(
			(row, index) =>
				`\n    row ${index + 1}: ${row.map((cell) => textLines(cell.text)).join(" | ")}`,
		)
		.join("");
}

function objectText(object: SlideObject, depth = 1): string {
	const { name, kind, placeholder, left, top, width, height, text, prompt } = object;
	const [first] = text?.paragraphs.flatMap(({ runs }) => runs) ?? [];
	const facts = [
		placeholder === null ? kind : "placeholder",
		`at ${rounded(left)}, ${rounded(top)}`,
		`${rounded(width)} x ${rounded(height)}`,
		...fillText(object),
		...(first === undefined ? [] : [lookOf(first)]),
		...(object.hidden ? ["hidden"] : []),
	];
	const words = text === null ? "" : textLines(text);
	const shown = words.trim() === "" && prompt !== null ? "(empty)" : words;
	const inside = object.children.map(
		(child) => `\n${"  ".repeat(depth)}${objectText(child, depth + 1)}`,
	);
	return `${name} [${facts.join("; ")}] ${shown}${tableText(object)}${inside.join("")}`.trimEnd();
}

function slideText(slide: DocumentState["slides"][number]): string {
	const facts = [
		slide.layout,
		...(slide.hidden ? ["hidden"] : []),
		...(slide.transition.name === "None" ? [] : [`transition ${slide.transition.name}`]),
		...(slide.effects.length === 0 ? [] : [`${slide.effects.length} animations`]),
	];
	const objects = slide.objects.map((object) => `\n  ${objectText(object)}`);
	const notes =
		slide.notes.trim() === "" ? "" : `\n  Notes: ${slide.notes.replaceAll("\n", " / ")}`;
	return `[${facts.join(", ")}]${objects.join("")}${notes}`;
}

function selectedText({ current, selection }: DocumentState): string {
	const { slides, objects, editing, text } = selection;
	const on = current === null ? "No slide is current." : `Slide ${current} is current.`;
	if (editing !== null && text !== null)
		return `${on} The text of ${editing} is being edited, from ${text.start} to ${text.end}.`;
	if (objects.length > 0) return `${on} Selected on it: ${objects.join(", ")}.`;
	return slides.length > 1 ? `${on} Selected slides: ${slides.join(", ")}.` : on;
}

function aboutText(state: DocumentState): string {
	const { name, size, masters } = state.presentation;
	const [master] = masters;
	const layouts = (master?.layouts ?? []).slice(0, MOST_LAYOUTS).map(({ name: layout }) => layout);
	return [
		`${name || "An unnamed presentation"}: ${state.slides.length} slides of ${rounded(size.width)} x ${rounded(size.height)} pt.`,
		...(master === undefined
			? []
			: [`Theme ${master.theme.name}. Layouts: ${layouts.join(", ")}.`]),
		selectedText(state),
	].join(" ");
}

/** The presentation in words. */
export function documentText(state: DocumentState): DocumentText {
	const parts: DocumentPart[] = state.slides.map((slide, index) => ({
		name: `Slide ${index + 1}`,
		text: slideText(slide),
	}));
	return { about: aboutText(state), parts };
}
