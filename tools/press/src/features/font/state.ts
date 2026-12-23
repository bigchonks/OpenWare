import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { FONT_FAMILIES, loadFont } from "@openware/typesetting";
import { createSignal } from "solid-js";
import { optionalFlag, optionalText } from "../../model/arguments.ts";
import { changeParagraphs, type ParagraphChange } from "../../model/change-paragraphs.ts";
import type { Command, Commands } from "../../model/command.ts";
import { applyEdit, currentDocument, selection } from "../../model/document.ts";
import { LEAST_SIZE, largerSize, MOST_SIZE, smallerSize } from "../../model/font-sizes.ts";
import {
	formatChanges,
	formatSelection,
	formatTyping,
	hasNoTextToFormat,
	isAllText,
	isTextLocked,
	shownLooks,
	type TextFormatting,
} from "../../model/format-text.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import { paragraphAt } from "../../model/places.ts";
import { withProperty } from "../../model/properties.ts";
import { isEmpty, type Selection } from "../../model/selection.ts";
import type { ParagraphBlock } from "../../model/stories.ts";
import {
	colourElement,
	pickerShades,
	STANDARD_COLOURS,
	shadeName,
	type ThemeShade,
} from "../../model/text-colour.ts";
import type { TextLook } from "../../model/text-look.ts";
import { isWhole, selectedParts, type TextPart } from "../../model/text-parts.ts";
import {
	withBold,
	withFont,
	withItalic,
	withRaised,
	withSize,
	withStrike,
	withUnderline,
} from "../../model/text-properties.ts";
import { childElements, findChild, withChildren, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

/** The colour that Font Colour applies at first. */
const FIRST_COLOUR = "#FF0000";
/** The fonts that Recently Used lists at most. */
const MOST_RECENT = 5;
const LONGEST_FONT_NAME = 255;

const [lastColour, setLastColour] = createSignal(FIRST_COLOUR);
const [recentFonts, setRecentFonts] = createSignal<readonly string[]>([]);

/** Starts a session with the colour and the fonts chosen before it forgotten. */
export function startFontChoices(): void {
	setLastColour(FIRST_COLOUR);
	setRecentFonts([]);
}

/** A formatting that is on or off. */
interface Toggle {
	name(): string;
	isOn(look: TextLook): boolean;
	change(formatting: TextFormatting, on: boolean): XmlElement;
}

/** The command that switches a formatting: the way `on` says, or on unless all the text has it. */
function toggleCommand({ name, isOn, change }: Toggle): Command {
	return {
		run(args) {
			const on = optionalFlag(args, "on") ?? !isAllText(isOn);
			formatSelection(name(), (formatting) => change(formatting, on));
		},
		disabled: hasNoTextToFormat,
		pressed() {
			const looks = shownLooks();
			return looks.length > 0 && looks.every(isOn) ? name() : undefined;
		},
	};
}

function raisedCommand(raised: "superscript" | "subscript"): Command {
	return toggleCommand({
		name: () => t(`font.${raised}`),
		isOn: (look) => look.raised === raised,
		change: (formatting, on) => withRaised(formatting, on ? raised : "none"),
	});
}

const TOGGLES: Commands = {
	"text.bold": toggleCommand({
		name: () => t("font.bold"),
		isOn: (look) => look.bold,
		change: withBold,
	}),
	"text.italic": toggleCommand({
		name: () => t("font.italic"),
		isOn: (look) => look.italic,
		change: withItalic,
	}),
	"text.underline": toggleCommand({
		name: () => t("font.underline"),
		isOn: (look) => look.underline !== "none",
		change: withUnderline,
	}),
	"text.strikethrough": toggleCommand({
		name: () => t("font.strikethrough"),
		isOn: (look) => look.strike === "single",
		change: withStrike,
	}),
	"text.superscript": raisedCommand("superscript"),
	"text.subscript": raisedCommand("subscript"),
};

/** The command that gives each run the size after or before its own. */
function stepCommand(name: () => string, step: (size: number) => number): Command {
	return {
		run: () =>
			formatSelection(name(), (formatting) => withSize(formatting, step(formatting.look.size))),
		disabled: hasNoTextToFormat,
	};
}

const fontSize: Command = {
	run({ size }) {
		if (typeof size !== "number" || !(size >= LEAST_SIZE && size <= MOST_SIZE)) {
			throw new Error(t("problem.number-between", { least: LEAST_SIZE, most: MOST_SIZE }));
		}
		const rounded = Math.round(size * 2) / 2;
		formatSelection(t("font.size"), (formatting) => withSize(formatting, rounded));
	},
	disabled: isTextLocked,
};

const font: Command = {
	run(args) {
		const name = optionalText(args, "font")?.trim() ?? "";
		const isWritten = name !== "" && name.length <= LONGEST_FONT_NAME;
		if (!isWritten || /[\p{Cc}\p{Cs}\uFFFE\uFFFF]/u.test(name)) throw new Error(t("problem.font"));
		formatSelection(t("font.font"), (formatting) => withFont(formatting, name));
		if (name.startsWith("+")) return;
		const others = recentFonts().filter((each) => each !== name);
		setRecentFonts([name, ...others].slice(0, MOST_RECENT));
	},
	disabled: isTextLocked,
};

const fontColour: Command = {
	run(args) {
		const colour = optionalText(args, "colour") ?? lastColour();
		const property = colourElement(colour, currentDocument().looks.theme);
		if (property === undefined) throw new Error(t("problem.colour", { colour }));
		formatSelection(t("font.colour"), ({ own }) => withProperty(own, property));
		setLastColour(colour);
	},
	disabled: isTextLocked,
};

/** What clearing its formatting leaves of text's properties: its highlight, and what is no formatting. */
const KEPT = [
	"w:highlight",
	"w:lang",
	"w:rtl",
	"w:cs",
	"w:noProof",
	"w:ins",
	"w:del",
	"w:moveFrom",
	"w:moveTo",
	"w:rPrChange",
];

/** The character styles that make links and the marks of notes what they are. */
const KEPT_STYLES = ["Hyperlink", "Followed Hyperlink", "Footnote Reference", "Endnote Reference"];

function withOnly(holder: XmlElement, names: readonly string[]): XmlElement {
	return withChildren(
		holder,
		childElements(holder).filter((each) => names.includes(each.name)),
	);
}

/** Text's own properties with its character style as its only formatting. */
function resetText({ own }: TextFormatting): XmlElement {
	return withOnly(own, ["w:rStyle", ...KEPT]);
}

/** Text's own properties without formatting and character style. */
function clearedText({ looks }: OpenDocument, { own }: TextFormatting): XmlElement {
	const style = looks.styles.nameOf(findChild(own, "w:rStyle")?.attributes["w:val"]);
	return withOnly(own, KEPT_STYLES.includes(style ?? "") ? ["w:rStyle", ...KEPT] : KEPT);
}

/** A paragraph back in Normal with no formatting of its own, the end of a section staying in it. */
function clearedParagraph(paragraph: XmlElement): XmlElement {
	const own = findChild(paragraph, "w:pPr");
	if (own === undefined) return paragraph;
	const content = childElements(paragraph).filter((each) => each !== own);
	const mark = withOnly(findChild(own, "w:rPr") ?? withOnly(own, []), KEPT);
	const plain = withOnly(own, ["w:sectPr", "w:pPrChange"]);
	const kept = mark.children.length === 0 ? plain : withProperty(plain, mark);
	return withChildren(paragraph, kept.children.length === 0 ? content : [kept, ...content]);
}

/** The paragraphs that Clear All Formatting puts back in Normal: the cursor's, or those selected whole. */
function clearedParagraphs(
	document: OpenDocument,
	selected: Selection,
	parts: readonly TextPart[],
): ParagraphBlock[] {
	if (selected.kind === "text" && isEmpty(selected)) {
		return [paragraphAt(document, { in: selected.in, ...selected.head })];
	}
	return parts.filter(isWhole).map(({ paragraph }) => paragraph);
}

/** Clears the formatting of the selected text, or of the cursor's paragraph and what is typed next there. */
function clearSelection(): void {
	const document = currentDocument();
	const selected = selection();
	const parts = selectedParts(document, selected);
	const clear = (formatting: TextFormatting) => clearedText(document, formatting);
	const changes: Map<ParagraphBlock, ParagraphChange> = formatChanges(document, parts, clear);
	for (const block of clearedParagraphs(document, selected, parts)) {
		const clearText = changes.get(block);
		changes.set(block, (before) => clearedParagraph(clearText?.(before) ?? before));
	}
	if (changes.size === 0) return;
	const pack = changeParagraphs(document, changes);
	applyEdit({ name: t("font.clear"), pack, selection: selected, repeat: clearSelection });
	if (parts.length === 0 && selected.kind === "text") formatTyping(selected, clear);
}

const clearFormatting: Command = { run: clearSelection, disabled: isTextLocked };

const resetCharacter: Command = {
	run: () => formatSelection(t("font.reset"), resetText),
	disabled: isTextLocked,
};

export const commands: Commands = {
	"text.font": font,
	"text.font-size": fontSize,
	"text.increase-size": stepCommand(() => t("font.increase"), largerSize),
	"text.decrease-size": stepCommand(() => t("font.decrease"), smallerSize),
	"text.increase-point": stepCommand(
		() => t("font.increase-point"),
		(size) => Math.min(MOST_SIZE, size + 1),
	),
	"text.decrease-point": stepCommand(
		() => t("font.decrease-point"),
		(size) => Math.max(LEAST_SIZE, size - 1),
	),
	...TOGGLES,
	"text.font-colour": fontColour,
	"text.clear-formatting": clearFormatting,
	"text.reset-character": resetCharacter,
};

/** What the interface shows of the session's state for the font. */
export interface FontState {
	readonly disabled: readonly string[];
	readonly pressed: readonly string[];
	readonly fontBoxes: { readonly font: string; readonly size: number | null };
}

/** What the Colours dialog is open for, or null while it is closed. */
interface ColourRequest {
	/** The colour of the selection, as #RRGGBB. */
	readonly current: string;
	/** Takes the colour chosen, as #RRGGBB. */
	choose(colour: string): void;
}

const [colourRequest, setColourRequest] = createSignal<ColourRequest | null>(null);

export { colourRequest };

/** Closes the Colours dialog. */
export function closeColours(): void {
	setColourRequest(null);
}

/** Runs a command; the alert shows any problem it meets. */
export async function runCommand(
	session: HeadlessSession,
	command: string,
	args?: Readonly<Record<string, unknown>>,
): Promise<void> {
	await session.run(command, args).catch(() => undefined);
}

/** A theme colour's name in the language of the interface. */
function shadeLabel({ base, change, percent }: ThemeShade): string {
	const colour = t(`colour.${base}`);
	if (change === null) return colour;
	return t(change === "Lighter" ? "colour.lighter" : "colour.darker", { colour, percent });
}

/** The colour a name stands for, to show it with: automatic text is black. */
function shownColour(name: string): string {
	const value = colourElement(name, currentDocument().looks.theme)?.attributes["w:val"];
	return value === undefined || value === "auto" ? "#000000" : `#${value}`;
}

/** The items of the colour picker, each running text.font-colour with its colour. */
function colourActions(session: HeadlessSession): MenuAction[] {
	const choose = (colour: string) => void runCommand(session, "text.font-colour", { colour });
	const item = (name: string, label: string): MenuAction => ({
		label,
		colour: shownColour(name),
		run: () => choose(name),
	});
	const shades = pickerShades(currentDocument().looks.theme);
	const standard = Object.keys(STANDARD_COLOURS) as (keyof typeof STANDARD_COLOURS)[];
	return [
		{ label: t("colour.automatic"), run: () => choose("Automatic") },
		{
			label: t("colour.theme"),
			colours: shades.map((shade) => item(shadeName(shade), shadeLabel(shade))),
		},
		{
			label: t("colour.standard"),
			colours: standard.map((name) => item(name, t(`colour.${name}`))),
		},
		{
			label: t("colour.more"),
			run: () => setColourRequest({ current: shownLooks()[0]?.colour.hex ?? "#000000", choose }),
		},
	];
}

/** The box that Ctrl+Shift+P puts the focus in. */
let sizeBox: HTMLInputElement | undefined;

/** Notes the Font Size box once the toolbar shows it. */
export function setSizeBox(box: HTMLInputElement): void {
	sizeBox = box;
}

/** The actions of the Font toolbar, the Format menu and the keys, as the session's state has them now. */
export function fontActions(session: HeadlessSession, state: FontState) {
	const plain = (command: string, label: string, ...shortcuts: readonly string[]): MenuAction => ({
		label,
		shortcuts,
		disabled: state.disabled.includes(command),
		run: () => void runCommand(session, command),
	});
	const toggle = (command: string, label: string, ...shortcuts: readonly string[]) => ({
		...plain(command, label, ...shortcuts),
		checked: state.pressed.includes(label),
	});
	const colour = plain("text.font-colour", t("font.colour"));
	const sizing = {
		increase: plain("text.increase-size", t("font.increase"), "Ctrl+Shift+>", "Ctrl+Shift+."),
		decrease: plain("text.decrease-size", t("font.decrease"), "Ctrl+Shift+<", "Ctrl+Shift+,"),
	};
	const toggles = {
		bold: toggle("text.bold", t("font.bold"), "Ctrl+B", "Ctrl+Shift+B"),
		italic: toggle("text.italic", t("font.italic"), "Ctrl+I", "Ctrl+Shift+I"),
		underline: toggle("text.underline", t("font.underline"), "Ctrl+U", "Ctrl+Shift+U"),
		strikethrough: toggle("text.strikethrough", t("font.strikethrough")),
		subscript: toggle("text.subscript", t("font.subscript"), "Ctrl+Shift+-", "Ctrl+Shift+_"),
		superscript: toggle("text.superscript", t("font.superscript"), "Ctrl+Shift++", "Ctrl+Shift+="),
	};
	return {
		...sizing,
		...toggles,
		increasePoint: plain("text.increase-point", t("font.increase-point"), "Ctrl+]"),
		decreasePoint: plain("text.decrease-point", t("font.decrease-point"), "Ctrl+["),
		focusSize: { label: t("font.size"), shortcuts: ["Ctrl+Shift+P"], run: () => sizeBox?.focus() },
		lastColour: { ...colour, colour: shownColour(lastColour()) },
		chooseColour: {
			label: t("font.colour"),
			disabled: colour.disabled,
			get submenu() {
				return colourActions(session);
			},
		},
		reset: plain("text.reset-character", t("font.reset"), "Ctrl+Space", "Ctrl+Shift+Z"),
		clear: plain("text.clear-formatting", t("font.clear")),
	} satisfies Readonly<Record<string, MenuAction>>;
}

const sampleFonts = new Set<string>();

/** Gives the browser the regular style of every font that the Font box lists, to draw each name in itself. */
export async function showFontSamples(): Promise<void> {
	const missing = FONT_FAMILIES.filter((family) => !sampleFonts.has(family));
	for (const family of missing) sampleFonts.add(family);
	await Promise.allSettled(
		missing.map(async (family) => {
			document.fonts.add(new FontFace(family, await loadFont(family)));
		}),
	);
}

/** A choice of the Font box: what text.font takes, the name shown, and the font it is drawn in. */
export interface FontChoice {
	readonly value: string;
	readonly label: string;
	readonly font: string;
}

/** The fonts that the Font box lists, in groups: the theme's, those used recently, then all. */
export function fontGroups(): { label: string; choices: FontChoice[] }[] {
	const { heading, body } = currentDocument().looks.theme.fonts;
	const own = (font: string): FontChoice => ({ value: font, label: font, font });
	const groups = [
		{
			label: t("font.theme-fonts"),
			choices: [
				{ value: "+Heading", label: t("font.heading-font", { font: heading }), font: heading },
				{ value: "+Body", label: t("font.body-font", { font: body }), font: body },
			],
		},
		{ label: t("font.recent-fonts"), choices: recentFonts().map(own) },
		{
			label: t("font.all-fonts"),
			choices: [...FONT_FAMILIES].sort((one, other) => one.localeCompare(other, "en")).map(own),
		},
	];
	return groups.filter(({ choices }) => choices.length > 0);
}
