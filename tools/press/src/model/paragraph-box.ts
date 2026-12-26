import { NO_SHADING } from "./box-elements.ts";
import type { BoxChange, BoxLook, BoxSide, SideLine, SideLook } from "./box-sides.ts";
import type { Looks } from "./looks.ts";
import { propertiesOf, withoutProperties, withProperty } from "./properties.ts";
import type { ParagraphBlock } from "./stories.ts";
import { childElements, element, type XmlElement } from "./xml.ts";

const BORDERS = "w:pBdr";
const SHADING = "w:shd";

/** The elements of the borders that a paragraph can have, in the order the schema gives them. */
const ELEMENTS = [
	["top", "w:top"],
	["left", "w:left"],
	["bottom", "w:bottom"],
	["right", "w:right"],
	["inside-horizontal", "w:between"],
] as const satisfies readonly (readonly [BoxSide, string])[];

const NO_LINE = { "w:val": "nil" };

/** What is drawn round and behind a paragraph. Whether a line parts it from others is only asked of one among several. */
export function paragraphBox(looks: Looks, block: ParagraphBlock, isAlone: boolean): BoxLook {
	const { frame } = looks.paragraph(block);
	const sides = new Map<BoxSide, SideLook | null>([
		["top", frame?.top ?? null],
		["bottom", frame?.bottom ?? null],
		["left", frame?.left ?? null],
		["right", frame?.right ?? null],
	]);
	if (!isAlone) sides.set("inside-horizontal", frame?.between ?? null);
	return { sides, shading: frame?.shading ?? null };
}

/** The borders that show among those of a w:pBdr, by the names of their elements. */
function linesOf(borders: XmlElement | undefined): Map<string, XmlElement> {
	const drawn = childElements(borders).filter(
		({ attributes }) => !["nil", "none"].includes(attributes["w:val"] ?? "nil"),
	);
	return new Map(drawn.map((each) => [each.name, each]));
}

/** What the properties of a paragraph would be without its own of a name. */
function styledProperty(looks: Looks, block: ParagraphBlock, own: XmlElement, name: string) {
	const others = propertiesOf(withoutProperties(own, name));
	return looks.propertiesIn(block, others).get(name);
}

/** A paragraph's own properties with some of its borders changed, those that its style alone gives it written out. */
function withBorders(
	looks: Looks,
	block: ParagraphBlock,
	own: XmlElement,
	changed: ReadonlyMap<BoxSide, SideLine | null>,
): XmlElement {
	const lines = linesOf(looks.propertiesIn(block, propertiesOf(own)).get(BORDERS));
	const styled = linesOf(styledProperty(looks, block, own, BORDERS));
	for (const [side, name] of ELEMENTS) {
		const line = changed.get(side);
		if (line === null) lines.delete(name);
		else if (line !== undefined) lines.set(name, element(name, line));
	}
	const written = ELEMENTS.flatMap(([, name]) => {
		const line = lines.get(name) ?? (styled.has(name) ? element(name, NO_LINE) : undefined);
		return line === undefined ? [] : [line];
	});
	if (written.length === 0) return withoutProperties(own, BORDERS);
	return withProperty(own, element(BORDERS, {}, written));
}

function withShading(
	looks: Looks,
	block: ParagraphBlock,
	own: XmlElement,
	shading: XmlElement | null,
): XmlElement {
	if (shading !== null) return withProperty(own, shading);
	const isStyled = styledProperty(looks, block, own, SHADING) !== undefined;
	return isStyled ? withProperty(own, NO_SHADING) : withoutProperties(own, SHADING);
}

/** A paragraph's own properties, a w:pPr, with what is drawn round and behind it changed. */
export function withParagraphBox(
	looks: Looks,
	block: ParagraphBlock,
	own: XmlElement,
	{ sides, shading }: BoxChange,
): XmlElement {
	const bordered = sides === undefined ? own : withBorders(looks, block, own, sides);
	return shading === undefined ? bordered : withShading(looks, block, bordered, shading);
}
