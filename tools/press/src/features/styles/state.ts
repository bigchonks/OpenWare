import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { applyStyle, availableStyles, selectedStyle } from "../../model/apply-style.ts";
import { optionalText, wholeNumber } from "../../model/arguments.ts";
import { builtInSheet } from "../../model/built-in-styles.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { currentDocument } from "../../model/document.ts";
import { findNamed } from "../../model/find-named.ts";
import { faceFor, loadWantedFonts } from "../../model/fonts.ts";
import { hasNoParagraph } from "../../model/format-paragraphs.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { isBlank } from "../../model/open-document.ts";
import { propertiesOf } from "../../model/properties.ts";
import { paragraphsWithin } from "../../model/stories.ts";
import type { StyleEntry } from "../../model/styles.ts";
import { readTextLook, type TextLook } from "../../model/text-look.ts";
import { element } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { builtInName } from "./logic/built-in-name.ts";
import { listedStyles } from "./logic/listed-styles.ts";

const APPLY = "style.apply";
/** How many levels of headings have a shortcut. */
const MOST_LEVEL = 3;

/** Puts the selection in the style with a name. Throws a problem when there is none. */
function applyNamed(name: string): void {
	const style = findNamed(availableStyles(currentDocument()), name.trim());
	if (style === undefined) throw new Error(t("problem.no-style", { name }));
	applyStyle(t("styles.style"), style);
}

function styleArgument(args: Arguments): string {
	const name = optionalText(args, "style");
	if (name === undefined) throw new Error(t("problem.text", { name: "style" }));
	return name;
}

function headingLevel(args: Arguments): number {
	const level = wholeNumber(args, "level");
	if (level >= 1 && level <= MOST_LEVEL) return level;
	throw new Error(t("problem.level-between", { least: 1, most: MOST_LEVEL }));
}

/** The command that applies the style that its arguments name. */
function styleCommand(nameOf: (args: Arguments) => string): Command {
	return { run: (args) => applyNamed(nameOf(args)), disabled: hasNoParagraph };
}

export const commands: Commands = {
	[APPLY]: styleCommand(styleArgument),
	"style.heading": styleCommand((args) => `Heading ${headingLevel(args)}`),
	"style.normal": styleCommand(() => "Normal"),
	"style.list-bullet": styleCommand(() => "List Bullet"),
};

/** What the Style box reads: the style that all of the selection is in, or "" when it holds several. */
export function styleBox(): string {
	return selectedStyle();
}

/** The names of the styles that the document's paragraphs and text are in. */
function usedStyles(): ReadonlySet<string> {
	const { stories, looks } = currentDocument();
	const filled = stories.filter((story) => !isBlank(story));
	const paragraphs = filled.flatMap(paragraphsWithin).map((block) => looks.paragraph(block));
	return new Set(
		paragraphs.flatMap(({ style, pieces }) => [
			style,
			...pieces.flatMap((piece) => piece.style ?? []),
		]),
	);
}

/** The styles that the Style box and the Styles menu list. */
function currentStyles(): StyleEntry[] {
	return listedStyles(availableStyles(currentDocument()), usedStyles());
}

/** A style's name in the language of the interface, the user's own as it is. */
function styleLabel(name: string): string {
	const known = builtInName(name);
	if (known === undefined) return name;
	const label = t(`style.${known.base}`);
	const { number } = known;
	return number === undefined ? label : t("styles.numbered", { name: label, number });
}

/** How text in a style looks where nothing else formats it. */
function styleLook({ id, name, type }: StyleEntry): TextLook {
	const { styles, theme } = currentDocument().looks;
	const sheet = styles.nameOf(id) === name ? styles : builtInSheet(theme);
	const isCharacter = type === "character";
	const own = isCharacter
		? element("w:rPr", {}, [element("w:rStyle", { "w:val": id })])
		: undefined;
	const around = { table: undefined, style: isCharacter ? sheet.paragraphDefault : id };
	return readTextLook(sheet.text(propertiesOf(own), around), theme);
}

/** A choice of the Style box: the style's name, what the box shows for it, and how it is drawn. */
interface StyleChoice {
	readonly value: string;
	readonly label: string;
	readonly look: TextLook;
}

/** The choices of the Style box. How each is drawn is read only once the box shows it. */
export function styleChoices(): StyleChoice[] {
	return currentStyles().map((style) => ({
		value: style.name,
		label: styleLabel(style.name),
		get look() {
			return styleLook(style);
		},
	}));
}

/** Loads the fonts that the names in the Style box are drawn in. */
export async function showStyleSamples(): Promise<void> {
	const faces = styleChoices().map(({ look }) => faceFor(look));
	if (faces.some(({ bytes }) => bytes === undefined)) await loadWantedFonts();
}

/** What the interface shows of the session's state for styles. */
export interface StyleState extends CommandState {
	readonly styleBox: string;
}

/** What the Style box shows for the style of the selection. */
export function shownStyle({ styleBox: name }: StyleState): string {
	return name === "" ? "" : styleLabel(name);
}

/** Applies the style with a name typed into the Style box or chosen from it. */
export function chooseStyle(session: HeadlessSession, style: string): void {
	if (style.trim() !== "") void runCommand(session, APPLY, { style });
}

/** The keys that apply styles. */
function styleKeys(session: HeadlessSession, state: StyleState) {
	const { plain } = commandActions(session, state);
	const heading = (level: number): MenuAction => ({
		...plain("style.heading", styleLabel(`Heading ${level}`), `Ctrl+Alt+${level}`),
		run: () => void runCommand(session, "style.heading", { level }),
	});
	return {
		"Heading 1": heading(1),
		"Heading 2": heading(2),
		"Heading 3": heading(3),
		Normal: plain("style.normal", styleLabel("Normal"), "Ctrl+Shift+N"),
		"List Bullet": plain("style.list-bullet", styleLabel("List Bullet"), "Ctrl+Shift+L"),
	} satisfies Readonly<Record<string, MenuAction>>;
}

/** The gallery of styles in the Styles menu, with the style of the selection checked. */
function galleryItems(session: HeadlessSession, state: StyleState): MenuAction[] {
	const keys = new Map<string, MenuAction>(Object.entries(styleKeys(session, state)));
	return currentStyles()
		.filter(({ isQuick, isCustom }) => isQuick || isCustom)
		.map(({ name }) => ({
			label: styleLabel(name),
			shortcuts: keys.get(name)?.shortcuts ?? [],
			disabled: state.disabled.includes(APPLY),
			checked: state.styleBox === name,
			isChoice: true,
			run: () => chooseStyle(session, name),
		}));
}

/** The Styles submenu of the Format menu, `clear` coming after the gallery, and the keys, as the session's state has them now. */
export function styleActions(session: HeadlessSession, state: StyleState, clear: MenuAction) {
	return {
		menu: {
			label: t("styles.styles"),
			get submenu() {
				return [...galleryItems(session, state), clear];
			},
		},
		keys: styleKeys(session, state),
	};
}
