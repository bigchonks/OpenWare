import type { ParagraphData } from "./looks.ts";
import type { OpenDocument } from "./open-document.ts";
import { mergedFormat, NO_FORMAT, type StyleFormat } from "./own-format.ts";
import type { OfficePackage } from "./package.ts";
import { propertiesOf, withoutProperties } from "./properties.ts";
import type { ParagraphBlock } from "./stories.ts";
import { changeStyle, formatOf, withFormat, withTwinsLike } from "./style-elements.ts";
import type { FormatChange } from "./text-formatting.ts";
import { KEPT_FORMATTING } from "./text-properties.ts";
import { childElements, element, type XmlElement } from "./xml.ts";

/** The formatting that styles take over from their paragraphs, by the ids of the styles. */
export type TakenFormats = ReadonlyMap<string, StyleFormat>;

/** What a style that updates automatically takes over of a change to a paragraph in it that sets nothing itself. */
type TakenOver = (bare: ParagraphBlock) => StyleFormat;

/** The id of the style of a paragraph, where that updates automatically. */
export function automaticStyle({ looks }: OpenDocument, block: ParagraphBlock): string | undefined {
	const { styleId } = looks.paragraph(block);
	const style = looks.styles.entries.find(({ id }) => id === styleId);
	return style?.isAutomatic && style.type === "paragraph" ? style.id : undefined;
}

/** What the styles of some paragraphs that update automatically take over of a change. */
export function takenFormats(
	document: OpenDocument,
	blocks: readonly ParagraphBlock[],
	takenOver: TakenOver,
): TakenFormats {
	const taken = new Map<string, StyleFormat>();
	for (const block of blocks) {
		const id = automaticStyle(document, block);
		if (id === undefined || taken.has(id)) continue;
		const own = element("w:pPr", {}, [element("w:pStyle", { "w:val": id })]);
		const format = takenOver({ ...block, element: element("w:p", {}, [own]) });
		const size = format.paragraph.children.length + format.text.children.length;
		if (size > 0) taken.set(id, format);
	}
	return taken;
}

/** What a style takes over of a change to paragraphs. */
export function paragraphTaken(
	{ looks }: OpenDocument,
	change: (own: XmlElement, data: ParagraphData, block: ParagraphBlock) => XmlElement,
): TakenOver {
	return (bare) => {
		const [own = NO_FORMAT.paragraph] = childElements(bare.element);
		const changed = change(own, looks.paragraph(bare), bare);
		return { ...NO_FORMAT, paragraph: withoutProperties(changed, "w:pStyle") };
	};
}

/** What a style takes over of a change to text, whose highlight and language stay its own. */
export function textTaken({ looks }: OpenDocument, change: FormatChange): TakenOver {
	return (bare) => {
		const look = looks.textIn(bare, propertiesOf(undefined));
		const changed = change({ own: NO_FORMAT.text, look, styled: look });
		return { ...NO_FORMAT, text: withoutProperties(changed, "w:rStyle", ...KEPT_FORMATTING) };
	};
}

/** Own properties without those that a style took over in their place, the same ones where it took none. */
export function withoutTaken(own: XmlElement, taken: XmlElement | undefined): XmlElement {
	const names = childElements(taken).map(({ name }) => name);
	return names.length === 0 ? own : withoutProperties(own, ...names);
}

/** The document's package whose styles have what they took over. */
export function withTaken(
	{ pack, main }: Pick<OpenDocument, "pack" | "main">,
	taken: TakenFormats,
): OfficePackage {
	return [...taken].reduce((before, [id, format]) => {
		const changed = changeStyle({ pack: before, main }, id, (style) =>
			withFormat(style, mergedFormat(formatOf(style), format)),
		);
		return withTwinsLike({ pack: changed, main }, id);
	}, pack);
}
