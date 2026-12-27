import { listKind } from "./bullet.ts";
import { formatParagraphs, paragraphsNow } from "./format-paragraphs.ts";
import { editedObject, editedText } from "./object-selection.ts";
import { withBulletPart, withIndents, withoutIndents } from "./paragraph-properties.ts";
import { type DrawnParagraph, plainText } from "./text.ts";
import { withAttribute, type XmlElement } from "./xml.ts";

type Indents = Pick<DrawnParagraph, "marginLeft" | "indent">;

/** How far text hangs from its bullet or number where nothing says, as a share of its size. Numbers take more room. */
const ROOM = { bullet: 1.25, number: 1.5 };

/** The highest list level, counting from 1. */
const HIGHEST = 9;

/** How far apart two lengths in points may be to count as one, as files round them. */
const TOLERANCE = 0.01;

/**
 * The indents that text `size` points large takes for a list. Text that hangs already stays where
 * it is, unless a number needs more room.
 */
function listIndents(
	{ marginLeft, indent }: Indents,
	kind: ReturnType<typeof listKind>,
	size: number,
): Indents {
	if (kind === "none") return { marginLeft, indent };
	const room = Math.round(ROOM[kind] * size * 100) / 100;
	const hasRoom = kind === "bullet" ? indent < 0 : -indent >= room;
	if (hasRoom) return { marginLeft, indent };
	return { marginLeft: marginLeft + Math.min(0, indent) + room, indent: -room };
}

function isSame(one: Indents, other: Indents): boolean {
	const differences = [one.marginLeft - other.marginLeft, one.indent - other.indent];
	return differences.every((difference) => Math.abs(difference) < TOLERANCE);
}

/** Paragraph properties with the indents a list takes over those that its object gives the level. */
function withLevelIndents(properties: XmlElement, given: Indents, taken: Indents): XmlElement {
	const inherited = withoutIndents(properties);
	return isSame(given, taken) ? inherited : withIndents(inherited, taken);
}

/** Whether a paragraph's indents are the usual ones of its list, so that nobody chose them. */
function hasUsualIndents(paragraph: DrawnParagraph, given: Indents): boolean {
	const usual = listIndents(given, listKind(paragraph.bullet), paragraph.end.size);
	return isSame(paragraph, usual) || (paragraph.indent >= 0 && given.indent < 0);
}

/** Paragraph properties with `mark`, such as a:buChar, as the paragraph's bullet or number, and room for it. */
export function withListMark(
	properties: XmlElement,
	paragraph: DrawnParagraph,
	mark: XmlElement,
): XmlElement {
	const { marginLeft, indent, level, end, bullet } = paragraph;
	const kind = listKind({ mark });
	const marked = withBulletPart(properties, mark);
	if (kind === "none") {
		const hangs = listKind(bullet) !== "none" && indent < 0;
		return hangs ? withIndents(marked, { marginLeft: marginLeft + indent, indent: 0 }) : marked;
	}
	const given = paragraph.levelLayout(level);
	if (hasUsualIndents(paragraph, given)) {
		return withLevelIndents(marked, given, listIndents(given, kind, end.size));
	}
	const taken = listIndents(paragraph, kind, end.size);
	return isSame(paragraph, taken) ? marked : withIndents(marked, taken);
}

/** Paragraph properties at another list level, with the indents that the paragraph's object gives it. */
export function atLevel(
	properties: XmlElement,
	paragraph: DrawnParagraph,
	level: number,
): XmlElement {
	const given = paragraph.levelLayout(level);
	const taken = listIndents(given, listKind(paragraph.bullet), paragraph.end.size);
	return withLevelIndents(withAttribute(properties, "lvl", String(level - 1)), given, taken);
}

function levelAfter({ level }: DrawnParagraph, step: 1 | -1): number {
	return Math.min(HIGHEST, Math.max(1, level + step));
}

/** Whether any of the paragraphs that commands act on can move a list level in, or out for a step of -1. */
export function canStepLevel(step: 1 | -1): boolean {
	return paragraphsNow().some((paragraph) => levelAfter(paragraph, step) !== paragraph.level);
}

/** Moves the paragraphs that commands act on a list level in, or out for a step of -1. Those at the last level stay. */
export function stepLevel(step: 1 | -1): void {
	if (!canStepLevel(step)) return;
	formatParagraphs((properties, paragraph) => {
		const level = levelAfter(paragraph, step);
		return level === paragraph.level ? properties : atLevel(properties, paragraph, level);
	});
}

/** Whether the text cursor, with no text selected, is at the start of a paragraph. */
export function isAtParagraphStart(): boolean {
	const range = editedText();
	if (range === null || range.start !== range.end) return false;
	const before = plainText(editedObject()?.text ?? null).slice(0, range.start);
	return before === "" || before.endsWith("\n");
}
