import type { HeadlessSession, PressThemeColours } from "@openware/tool-sdk/headless";
import { FONT_FAMILIES } from "@openware/typesetting";
import { createSignal } from "solid-js";
import { applyTheme } from "../../model/apply-theme.ts";
import {
	choice,
	optionalSettings,
	optionalText,
	requiredChoice,
	requiredText,
} from "../../model/arguments.ts";
import {
	colourScheme,
	fontScheme,
	isThemeName,
	schemeColours,
	THEME_NAMES,
	themeColours,
	themeFonts,
} from "../../model/built-in-themes.ts";
import { withScheme } from "../../model/change-theme.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import {
	acceptDialog,
	type CommandState,
	commandActions,
	runCommand,
} from "../../model/command-actions.ts";
import { freeName, givenName } from "../../model/custom-names.ts";
import {
	customSchemes,
	dropScheme,
	keepColours,
	keepFonts,
	type SchemeKind,
} from "../../model/custom-schemes.ts";
import { currentDocument, isReadOnly } from "../../model/document.ts";
import { EFFECT_SCHEMES, effectFormats, isEffectScheme } from "../../model/effect-formats.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { colourSample, effectSample } from "../../model/scheme-samples.ts";
import { SCHEME_COLOURS, type Theme } from "../../model/theme.ts";
import { isReading } from "../../model/view.ts";
import type { XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

const COLOURS = "design.colours";
const FONTS = "design.fonts";
const EFFECTS = "design.effects";
const CREATE_COLOURS = "design.create-theme-colours";
const CREATE_FONTS = "design.create-theme-fonts";
const DELETE = "design.delete-scheme";

const GREYSCALE = "Greyscale";
const GREYS = schemeColours(
	"000000 FFFFFF 212121 F5F5F5 E0E0E0 BDBDBD 9E9E9E 757575 616161 424242 616161 9E9E9E",
);

const KINDS: readonly SchemeKind[] = ["colours", "fonts"];

const HEX = /^#[0-9a-f]{6}$/i;

export type ColourKey = keyof PressThemeColours;

/** The colours of a theme, in the order that the dialog for them lists them. */
export const COLOUR_KEYS: readonly ColourKey[] = Object.values(SCHEME_COLOURS);

/** The fonts that a theme can have: those of the app but the one for equations. */
const THEME_FONTS: readonly string[] = FONT_FAMILIES.filter((font) => font !== "STIX Two Math");

/** What Create New Theme Colours sets. */
export interface ColourSettings {
	readonly name: string;
	readonly colours: PressThemeColours;
}

/** What Create New Theme Fonts sets. */
export interface FontSettings {
	readonly name: string;
	readonly headingFont: string;
	readonly bodyFont: string;
}

function currentTheme(): Theme {
	return currentDocument().looks.theme;
}

// The schemes by their names

function builtInColours(name: string): PressThemeColours | undefined {
	if (name === GREYSCALE) return GREYS;
	return isThemeName(name) ? themeColours(name) : undefined;
}

function builtInFonts(name: string): Theme["fonts"] | undefined {
	return isThemeName(name) ? themeFonts(name) : undefined;
}

function coloursNamed(name: string): PressThemeColours | undefined {
	return builtInColours(name) ?? customSchemes().colours.get(name);
}

function fontsNamed(name: string): Theme["fonts"] | undefined {
	return builtInFonts(name) ?? customSchemes().fonts.get(name);
}

/** The name that a new scheme gets from what was typed. Throws a problem for one that no scheme can have and for that of a built-in one. */
function checkedName(typed: string, isBuiltIn: (name: string) => boolean): string {
	const name = givenName(typed);
	if (isBuiltIn(name)) throw new Error(t("problem.scheme-built-in", { name }));
	return name;
}

// What the dialogs set

function isColourKey(name: string): name is ColourKey {
	return COLOUR_KEYS.some((key) => key === name);
}

/** A colour of a scheme as arguments give it. Throws a problem for a name that is no colour's and for a colour that is not #RRGGBB. */
function givenColour([name, value]: readonly [string, unknown]): readonly [ColourKey, string] {
	if (!isColourKey(name)) throw new Error(t("problem.no-theme-colour", { name }));
	if (typeof value === "string" && HEX.test(value)) return [name, value.toUpperCase()];
	throw new Error(t("problem.theme-colour", { name }));
}

/** What Create New Theme Colours shows once some settings are typed into it. */
export function colourSettings(typed: Arguments): ColourSettings {
	const given = Object.entries(optionalSettings(typed, "colours") ?? {}).map(givenColour);
	return {
		name: optionalText(typed, "name") ?? freeName(customSchemes().colours),
		colours: { ...currentTheme().colours, ...Object.fromEntries(given) },
	};
}

/** The fonts that a list offers for one of the theme's: those of the app, and the one it has now. */
export function listedFonts(now: string): readonly string[] {
	return now === "" || THEME_FONTS.includes(now) ? THEME_FONTS : [now, ...THEME_FONTS];
}

function fontArgument(args: Arguments, name: string, now: string): string {
	return choice(args, name, { choices: listedFonts(now), usual: now || "Inter" });
}

/** What Create New Theme Fonts shows once some settings are typed into it. */
export function fontSettings(typed: Arguments): FontSettings {
	const { heading, body } = currentTheme().fonts;
	return {
		name: optionalText(typed, "name") ?? freeName(customSchemes().fonts),
		headingFont: fontArgument(typed, "headingFont", heading),
		bodyFont: fontArgument(typed, "bodyFont", body),
	};
}

// The commands

/** Gives the document's theme another scheme as one step of Undo, named `step`. */
function putScheme(step: string, scheme: XmlElement): void {
	applyTheme(step, (document) => withScheme(document, scheme));
}

/** What a command that chooses a scheme by its name needs. */
interface NamedScheme {
	/** The name of its step of Undo. */
	step(): string;
	/** The problem with a name that no scheme has. */
	missing(name: string): string;
	find(name: string): XmlElement | undefined;
}

const COLOUR_SCHEME: NamedScheme = {
	step: () => t("theme-schemes.colours"),
	missing: (name) => t("problem.no-colour-scheme", { name }),
	find(name) {
		const colours = coloursNamed(name);
		return colours && colourScheme(name, colours);
	},
};

const FONT_SCHEME: NamedScheme = {
	step: () => t("theme-schemes.fonts"),
	missing: (name) => t("problem.no-font-scheme", { name }),
	find(name) {
		const fonts = fontsNamed(name);
		return fonts && fontScheme(name, fonts);
	},
};

const EFFECT_SCHEME: NamedScheme = {
	step: () => t("theme-schemes.effects"),
	missing: (name) => t("problem.no-effect-scheme", { name }),
	find: (name) => (isEffectScheme(name) ? effectFormats(name) : undefined),
};

/** Gives the document's theme the scheme that the arguments name. */
function putNamed(args: Arguments, { step, missing, find }: NamedScheme): void {
	const name = requiredText(args, "scheme");
	const scheme = find(name);
	if (scheme === undefined) throw new Error(missing(name));
	putScheme(step(), scheme);
}

async function createColours(args: Arguments): Promise<void> {
	const { name: typed, colours } = colourSettings(args);
	const name = checkedName(typed, (each) => builtInColours(each) !== undefined);
	putScheme(t("theme-schemes.create-colours"), colourScheme(name, colours));
	await keepColours(name, colours);
}

async function createFonts(args: Arguments): Promise<void> {
	const { name: typed, headingFont, bodyFont } = fontSettings(args);
	const name = checkedName(typed, (each) => builtInFonts(each) !== undefined);
	const fonts = { heading: headingFont, body: bodyFont };
	putScheme(t("theme-schemes.create-fonts"), fontScheme(name, fonts));
	await keepFonts(name, fonts);
}

async function deleteScheme(args: Arguments): Promise<void> {
	await dropScheme(requiredChoice(args, "kind", KINDS), requiredText(args, "name"));
}

/** A command that changes the document's theme, which Viewing and Read Mode do not let. */
function changing(run: Command["run"], dialog?: Command["dialog"]): Command {
	const command = { run, disabled: () => isReadOnly() };
	return dialog === undefined ? command : { ...command, dialog };
}

export const commands: Commands = {
	[COLOURS]: changing((args) => putNamed(args, COLOUR_SCHEME)),
	[FONTS]: changing((args) => putNamed(args, FONT_SCHEME)),
	[EFFECTS]: changing((args) => putNamed(args, EFFECT_SCHEME)),
	[CREATE_COLOURS]: changing(createColours, (typed) => ({ ...colourSettings(typed) })),
	[CREATE_FONTS]: changing(createFonts, (typed) => ({ ...fontSettings(typed) })),
	[DELETE]: { run: deleteScheme, disabled: isReading },
};

// The dialogs

/** The kind of scheme whose dialog is open, or null for none. */
const [createdScheme, setCreatedScheme] = createSignal<SchemeKind | null>(null);

export { createdScheme };

export function closeScheme(): void {
	setCreatedScheme(null);
}

/** Saves what the open dialog sets, and closes it unless that meets a problem. */
export function acceptScheme(
	session: HeadlessSession,
	settings: ColourSettings | FontSettings,
): Promise<void> {
	const command = "colours" in settings ? CREATE_COLOURS : CREATE_FONTS;
	return acceptDialog(session, command, { ...settings }, closeScheme);
}

// The menus

/** What a menu of schemes needs to list one. */
interface SchemeItem {
	readonly command: string;
	readonly name: string;
	/** The name in the language of the interface. */
	readonly label: string;
	/** Whether it is the document's own. */
	readonly checked: boolean;
}

function schemeAction(session: HeadlessSession, item: SchemeItem): MenuAction {
	const { command, name, label, checked } = item;
	const run = () => void runCommand(session, command, { scheme: name });
	return { label, checked, isChoice: true, run };
}

/** What a right-click on a scheme of the user's offers. */
function deleteActions(session: HeadlessSession, kind: SchemeKind, name: string): MenuAction[] {
	const run = () => void runCommand(session, DELETE, { kind, name });
	return [{ label: t("theme-schemes.delete"), run }];
}

/** The groups of a menu: the built-in schemes, then the user's own if there are any. */
function schemeGroups(builtIn: MenuAction[], custom: MenuAction[]): MenuAction[] {
	const own = { label: t("theme-schemes.custom"), group: custom };
	return [{ label: t("themes.built-in"), group: builtIn }, ...(custom.length > 0 ? [own] : [])];
}

function colourItems(session: HeadlessSession): MenuAction[] {
	const now = currentTheme().colourScheme;
	const item = (name: string, label: string, colours: PressThemeColours): MenuAction => ({
		...schemeAction(session, { command: COLOURS, name, label, checked: name === now }),
		picture: colourSample(colours),
	});
	const themed = THEME_NAMES.map((name) =>
		item(name, t(`themes.theme-${name}`), themeColours(name)),
	);
	const custom = [...customSchemes().colours].map(([name, colours]) => ({
		...item(name, name, colours),
		others: deleteActions(session, "colours", name),
	}));
	const grey = item(GREYSCALE, t("theme-schemes.greyscale"), GREYS);
	return schemeGroups([...themed, grey], custom);
}

function fontItems(session: HeadlessSession): MenuAction[] {
	const now = currentTheme().fontScheme;
	const item = (name: string, label: string, { heading, body }: Theme["fonts"]): MenuAction => ({
		...schemeAction(session, { command: FONTS, name, label, checked: name === now }),
		fonts: [heading, body],
	});
	const themed = THEME_NAMES.map((name) => item(name, t(`themes.theme-${name}`), themeFonts(name)));
	const custom = [...customSchemes().fonts].map(([name, fonts]) => ({
		...item(name, name, fonts),
		others: deleteActions(session, "fonts", name),
	}));
	return schemeGroups(themed, custom);
}

function effectItems(session: HeadlessSession): MenuAction[] {
	const { formats, colours } = currentTheme();
	const items = EFFECT_SCHEMES.map((name) => ({
		...schemeAction(session, {
			command: EFFECTS,
			name,
			label: t(`theme-schemes.effect-${name}`),
			checked: formats?.attributes.name === name,
		}),
		picture: effectSample(name, colours.accent1),
	}));
	return [{ label: t("themes.built-in"), group: items }];
}

/** The Colours, Fonts and Effects items of the Design menu, as the session's state has them now. */
export function themeSchemeActions(session: HeadlessSession, state: CommandState): MenuAction[] {
	const { plain } = commandActions(session, state);
	const customise = (kind: SchemeKind, label: string): MenuAction => ({
		label,
		run: () => setCreatedScheme(kind),
	});
	// The items are drawn only once their menu is open.
	return [
		{
			...plain(COLOURS, t("theme-schemes.colours")),
			get submenu() {
				const last = customise("colours", t("theme-schemes.customise-colours"));
				return [...colourItems(session), last];
			},
		},
		{
			...plain(FONTS, t("theme-schemes.fonts")),
			get submenu() {
				return [...fontItems(session), customise("fonts", t("theme-schemes.customise-fonts"))];
			},
		},
		{
			...plain(EFFECTS, t("theme-schemes.effects")),
			get submenu() {
				return effectItems(session);
			},
		},
	];
}
