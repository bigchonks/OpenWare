import type { PressTabStop } from "@openware/tool-sdk/headless";
import { choice } from "./arguments.ts";
import { type BoxSettings, boxChange, boxSettings, givenBox } from "./box-settings.ts";
import type { BoxLook } from "./box-sides.ts";
import type { Arguments } from "./command.ts";
import {
	completedFont,
	fontSettingsOf,
	knownFont,
	type ShownFont,
	withFontTyped,
} from "./font-settings.ts";
import { isInHeadingStyle } from "./given-paragraph.ts";
import { listName } from "./list-names.ts";
import type { Looks } from "./looks.ts";
import type { OpenDocument } from "./open-document.ts";
import { NO_FORMAT, type StyleFormat } from "./own-format.ts";
import { givenSettings } from "./paragraph-arguments.ts";
import { paragraphBox, withParagraphBox } from "./paragraph-box.ts";
import {
	type ParagraphSettings,
	settingsOf,
	withSettings,
	withTyped,
} from "./paragraph-settings.ts";
import { areSameStops, namedStops, withTabStops } from "./paragraph-tabs.ts";
import { type Properties, propertiesOf, withoutProperties, withProperty } from "./properties.ts";
import { runBox, withRunBox } from "./run-box.ts";
import type { ParagraphBlock } from "./stories.ts";
import type { TextFormatting } from "./text-formatting.ts";
import { readTextLook, type TextLook } from "./text-look.ts";
import { textSettings, withTextSettings } from "./text-settings.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** What the formatting of a style stands on. */
export interface StyleGround {
	readonly document: Pick<OpenDocument, "looks" | "body">;
	/** The style's own name. */
	readonly name: string;
	/** Whether it is one of text alone. */
	readonly isCharacter: boolean;
	/** The id of the style that it is based on, or "" for none. */
	readonly base: string;
}

/** Formatting in the words of the commands that set it. */
export interface ShownFormat {
	readonly font: ShownFont;
	readonly paragraph: ParagraphSettings;
	readonly tabs: readonly PressTabStop[];
	readonly borders: BoxSettings;
	readonly numbering: string;
}

/** Formatting that is given to a style, by the names of the commands' arguments. */
export interface GivenFormat {
	readonly font?: Arguments | undefined;
	readonly paragraph?: Arguments | undefined;
	/** All the tab stops that it has then. */
	readonly tabs?: readonly PressTabStop[] | undefined;
	readonly borders?: Arguments | undefined;
}

/** The settings that say something of the paragraphs they are set on, and nothing in a style. */
const ONLY_IN_TEXT = ["collapsed", "tightWrap"];

// How a style looks

/** A paragraph that looks as those in the style do: one in its base, with what it sets itself as formatting of its own. */
function standIn(
	{ document, isCharacter, base }: StyleGround,
	{ paragraph }: StyleFormat,
): ParagraphBlock {
	const own = isCharacter
		? element("w:pPr")
		: withProperty(paragraph, element("w:pStyle", { "w:val": base }));
	const block = element("w:p", {}, [own]);
	return { kind: "paragraph", element: block, story: document.body, number: 1 };
}

/** The properties in force on text that has some of its own over the style's base. */
function textOver({ document, isCharacter, base }: StyleGround, own: XmlElement): Properties {
	const { styles } = document.looks;
	if (!isCharacter) return styles.text(propertiesOf(own), { table: undefined, style: base });
	const based = withProperty(own, element("w:rStyle", { "w:val": base }));
	return styles.text(propertiesOf(based), { table: undefined, style: styles.paragraphDefault });
}

/** How text in the style looks. */
function styledText(ground: StyleGround, { text }: StyleFormat): TextLook {
	return readTextLook(textOver(ground, text), ground.document.looks.theme);
}

function formattingOf(ground: StyleGround, format: StyleFormat): TextFormatting {
	const styled = styledText(ground, NO_FORMAT);
	return { own: format.text, look: styledText(ground, format), styled };
}

/** What is drawn round and behind a paragraph, or round and behind text for a style of that. */
function boxOf(looks: Looks, block: ParagraphBlock, text: TextLook, isCharacter: boolean): BoxLook {
	return isCharacter ? runBox(text) : paragraphBox(looks, block, false);
}

/** The formatting of a paragraph and of text in it, in the words of the commands. */
export function shownFormat(
	looks: Looks,
	block: ParagraphBlock,
	text: TextLook,
	isCharacter: boolean,
): ShownFormat {
	const { look, list } = looks.paragraph(block);
	return {
		font: fontSettingsOf(text),
		paragraph: settingsOf(look),
		tabs: namedStops(look.tabs),
		borders: boxSettings(boxOf(looks, block, text, isCharacter)),
		numbering: listName(list && looks.lists.levelAt(list)),
	};
}

/** The formatting that a style has, its base's with it, in the words of the commands. */
export function shownStyleFormat(ground: StyleGround, format: StyleFormat): ShownFormat {
	const { document, isCharacter } = ground;
	const text = styledText(ground, format);
	return shownFormat(document.looks, standIn(ground, format), text, isCharacter);
}

/** Shown settings as arguments, without what is blank. */
function withoutBlank(shown: object): Arguments {
	return Object.fromEntries(Object.entries(shown).filter(([, value]) => value !== null));
}

/** The arguments that give a style all the formatting shown. Borders like those that `now` has stay as they are. */
export function argumentsOf(shown: ShownFormat, now: Partial<ShownFormat> = {}): GivenFormat {
	const hasBorders = JSON.stringify(shown.borders) !== JSON.stringify(now.borders);
	return {
		font: knownFont(shown.font),
		paragraph: withoutBlank(shown.paragraph),
		tabs: shown.tabs,
		borders: hasBorders ? withoutBlank(shown.borders) : undefined,
	};
}

// Changing it

/** The formatting with a style's own paragraph properties changed as those of a paragraph in its base are. */
function changeParagraphOf(
	ground: StyleGround,
	format: StyleFormat,
	change: (own: XmlElement, block: ParagraphBlock) => XmlElement,
): StyleFormat {
	const block = standIn(ground, format);
	const own = findChild(block.element, "w:pPr") ?? format.paragraph;
	return { ...format, paragraph: withoutProperties(change(own, block), "w:pStyle") };
}

function withFont(ground: StyleGround, format: StyleFormat, typed: Arguments): StyleFormat {
	const { theme } = ground.document.looks;
	const shown = withFontTyped(fontSettingsOf(styledText(ground, format)), typed, theme);
	const settings = textSettings(completedFont(typed, shown), theme);
	const inForce = textOver(ground, format.text);
	const formatting = formattingOf(ground, format);
	const changed = settings.filter((setting) => !setting.fits(formatting.look, inForce));
	return { ...format, text: withTextSettings(changed, formatting) };
}

function withParagraph(ground: StyleGround, format: StyleFormat, typed: Arguments): StyleFormat {
	const { looks } = ground.document;
	return changeParagraphOf(ground, format, (own, block) => {
		const { look } = looks.paragraph(block);
		const before = settingsOf(look);
		const given = Object.entries(givenSettings(typed, before));
		const locked = isInHeadingStyle(ground.name) ? ["outlineLevel"] : [];
		const kept = given.filter(([name]) => ![...ONLY_IN_TEXT, ...locked].includes(name));
		const after = withTyped(before, Object.fromEntries(kept));
		return withSettings(own, before, after, look.direction);
	});
}

function withStops(
	ground: StyleGround,
	format: StyleFormat,
	wanted: readonly PressTabStop[],
): StyleFormat {
	const { looks } = ground.document;
	const stopsOf = (each: StyleFormat) =>
		namedStops(looks.paragraph(standIn(ground, each)).look.tabs);
	if (areSameStops(stopsOf(format), wanted)) return format;
	const bare = { ...format, paragraph: withoutProperties(format.paragraph, "w:tabs") };
	const paragraph = withTabStops(format.paragraph, { inherited: stopsOf(bare), wanted });
	return { ...format, paragraph };
}

function withBox(ground: StyleGround, format: StyleFormat, typed: Arguments): StyleFormat {
	const { looks } = ground.document;
	const given = givenBox(typed, looks.theme);
	const scopes = ground.isCharacter ? (["Text"] as const) : (["Paragraph", "Text"] as const);
	const scope = choice(typed, "applyTo", { choices: scopes, usual: scopes[0] });
	const text = formattingOf(ground, format);
	const box = boxOf(looks, standIn(ground, format), text.look, scope === "Text");
	const change = boxChange(given, { ...boxSettings(box), ...given }, looks.theme);
	if (scope === "Text") return { ...format, text: withRunBox(text, change) };
	return changeParagraphOf(ground, format, (own, block) =>
		withParagraphBox(looks, block, own, change),
	);
}

/** What a style sets itself once formatting is given to it: only what its base does not set the same. */
export function withGivenFormat(
	ground: StyleGround,
	format: StyleFormat,
	{ font, paragraph, tabs, borders }: GivenFormat,
): StyleFormat {
	const fonted = font === undefined ? format : withFont(ground, format, font);
	const spaced = paragraph === undefined ? fonted : withParagraph(ground, fonted, paragraph);
	const stopped = tabs === undefined ? spaced : withStops(ground, spaced, tabs);
	return borders === undefined ? stopped : withBox(ground, stopped, borders);
}
