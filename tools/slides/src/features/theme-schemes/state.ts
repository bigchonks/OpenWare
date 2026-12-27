import type { SlidesThemeColours } from "@openware/tool-sdk/headless";
import { choice, givenChoice, optionalText } from "../../model/arguments.ts";
import { type Bevel, readBevel } from "../../model/bevel.ts";
import { OPENWARE } from "../../model/built-in-themes.ts";
import { type DrawingContext, themeColour } from "../../model/colour.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import { customSchemes, saveColourScheme, saveFontScheme } from "../../model/custom-schemes.ts";
import { changeSlides, documentPackage, presentation } from "../../model/document.ts";
import { EFFECT_SCHEMES, type EffectScheme, effectFormats } from "../../model/effect-formats.ts";
import { FONTS } from "../../model/fonts.ts";
import { designedMaster } from "../../model/master-view.ts";
import { hexColour } from "../../model/named-colour.ts";
import { findPart, relatedPart, withPart } from "../../model/package.ts";
import { withPassedColour } from "../../model/pass-colour.ts";
import { schemeColour } from "../../model/shape-style.ts";
import {
	COLOUR_NAMES,
	COLOUR_SCHEMES,
	type ColourScheme,
	coloursOf,
	FONT_SCHEMES,
	type FontScheme,
	withColourScheme,
	withEffectScheme,
	withFontScheme,
} from "../../model/theme-schemes.ts";
import { pointsOf } from "../../model/units.ts";
import { type DrawnEffects, readEffects } from "../../model/visual-effects.ts";
import {
	childElements,
	findChild,
	isSameElement,
	numberAttribute,
	type XmlElement,
} from "../../model/xml.ts";
import { t } from "../../text.ts";

const LONGEST_NAME = 255;

type Named = { readonly name: string };

function nameOf({ name }: Named): string {
	return name;
}

/** The scheme that the argument scheme names. Throws when there is none of that name. */
function givenScheme<Scheme extends Named>(args: Arguments, schemes: readonly Scheme[]): Scheme {
	const scheme = schemes.find(({ name }) => name === args.scheme);
	if (scheme !== undefined) return scheme;
	const choices = schemes.map(nameOf).join(", ");
	throw new Error(t("problem.choice", { name: "scheme", choices }));
}

/** Changes the theme of the current slide's master, or of the one selected in Slide Master view. One that comes out as it was stays. */
function changeTheme(change: (root: XmlElement) => XmlElement): void {
	const [pack, master] = [documentPackage(), designedMaster()];
	if (pack === null || master === undefined) return;
	const path = relatedPart(pack, master.path, "theme") ?? "";
	const root = findPart(pack, path);
	if (root === undefined) return;
	const changed = change(root);
	if (!isSameElement(root, changed)) changeSlides(withPart(pack, path, changed));
}

/** What gives the theme the one of `schemes` that a command names, as `withScheme` puts it into the theme's part. */
function applyScheme<Scheme extends Named>(
	schemes: () => readonly Scheme[],
	withScheme: (root: XmlElement, scheme: Scheme) => XmlElement,
): Command["run"] {
	return (args) => {
		const scheme = givenScheme(args, schemes());
		changeTheme((root) => withScheme(root, scheme));
	};
}

const allColours = (): readonly ColourScheme[] => [...COLOUR_SCHEMES, ...customSchemes().colours];
const allFonts = (): readonly FontScheme[] => [...FONT_SCHEMES, ...customSchemes().fonts];

function applyEffects(args: Arguments): void {
	const scheme = givenChoice(args, "scheme", EFFECT_SCHEMES);
	changeTheme((root) => withEffectScheme(root, scheme));
}

// Schemes of a person's own

/** The first of Custom 1, Custom 2 and so on that none of `schemes` is named. */
function freeName(schemes: readonly Named[]): string {
	const taken = new Set(schemes.map(nameOf));
	let number = 1;
	while (taken.has(t("theme-schemes.custom-name", { number }))) number += 1;
	return t("theme-schemes.custom-name", { number });
}

/** The name that a scheme is saved under. Throws for one that is empty or too long, or that one of the tool's own schemes has. */
function savedName(name: string, own: readonly Named[]): string {
	const trimmed = name.trim();
	if (trimmed === "" || trimmed.length > LONGEST_NAME || /\p{Cc}/u.test(trimmed)) {
		throw new Error(t("problem.scheme-name", { most: LONGEST_NAME }));
	}
	if (own.some((scheme) => scheme.name === trimmed)) {
		throw new Error(t("problem.scheme-name-taken", { name: trimmed }));
	}
	return trimmed;
}

type ColourName = keyof SlidesThemeColours;

/** The colours that a person changes of a theme's. */
export type ChangedColours = Readonly<Partial<Record<ColourName, string>>>;

function isColourName(name: string): name is ColourName {
	return COLOUR_NAMES.some((each) => each === name);
}

/** The colours that the argument colours changes. Throws when it holds anything else. */
function changedColours({ colours = {} }: Arguments): ChangedColours {
	const problem = new Error(t("problem.theme-colours", { names: COLOUR_NAMES.join(", ") }));
	if (typeof colours !== "object" || colours === null || Array.isArray(colours)) throw problem;
	const changed = Object.entries(colours).map(([name, value]) => {
		const hex = typeof value === "string" ? hexColour(value) : undefined;
		if (!isColourName(name) || hex === undefined) throw problem;
		return [name, hex];
	});
	return Object.fromEntries(changed);
}

/** The colours and fonts of the theme that the dialogs start with. */
function themeNow() {
	return designedMaster()?.theme ?? { colours: coloursOf(OPENWARE), fonts: OPENWARE.fonts };
}

/** The settings of Create New Theme Colours once those in `args` are typed into it. */
export function colourSettings(args: Arguments = {}): ColourScheme {
	return {
		name: optionalText(args, "name") ?? freeName(customSchemes().colours),
		colours: { ...themeNow().colours, ...changedColours(args) },
	};
}

/** The settings of Create New Theme Fonts. */
export interface FontSettings {
	readonly headingFont: string;
	readonly bodyFont: string;
	readonly name: string;
}

/** The fonts that a scheme can have: the bundled ones, and `own`, which the theme has now. */
export function schemeFonts(own: string): readonly string[] {
	const bundled: readonly string[] = FONTS;
	return own === "" || bundled.includes(own) ? bundled : [...bundled, own];
}

/** The settings of Create New Theme Fonts once those in `args` are typed into it. */
export function fontSettings(args: Arguments = {}): FontSettings {
	const { heading, body } = themeNow().fonts;
	return {
		headingFont: choice(args, "headingFont", { choices: schemeFonts(heading), usual: heading }),
		bodyFont: choice(args, "bodyFont", { choices: schemeFonts(body), usual: body }),
		name: optionalText(args, "name") ?? freeName(customSchemes().fonts),
	};
}

function createColours(args: Arguments): void {
	const { name, colours } = colourSettings(args);
	const scheme = { name: savedName(name, COLOUR_SCHEMES), colours };
	changeTheme((root) => withColourScheme(root, scheme));
	saveColourScheme(scheme);
}

function createFonts(args: Arguments): void {
	const { name, headingFont, bodyFont } = fontSettings(args);
	const scheme = { name: savedName(name, FONT_SCHEMES), heading: headingFont, body: bodyFont };
	changeTheme((root) => withFontScheme(root, scheme));
	saveFontScheme(scheme);
}

/** A command on the theme, and so disabled while no presentation is open. */
function onTheme(command: Pick<Command, "run" | "dialog">): Command {
	return { ...command, disabled: () => presentation() === null };
}

export const commands: Commands = {
	"design.colours": onTheme({ run: applyScheme(allColours, withColourScheme) }),
	"design.fonts": onTheme({ run: applyScheme(allFonts, withFontScheme) }),
	"design.effects": onTheme({ run: applyEffects }),
	"design.create-theme-colours": onTheme({
		run: createColours,
		dialog: (typed) => ({ ...colourSettings(typed) }),
	}),
	"design.create-theme-fonts": onTheme({
		run: createFonts,
		dialog: (typed) => ({ ...fontSettings(typed) }),
	}),
};

/** The Create New Theme Colours and Create New Theme Fonts dialogs. */
export const themeColoursDialog = commandDialog();
export const themeFontsDialog = commandDialog();

/** What the session's state tells of the schemes that a person saved: their names. */
export function customSchemeNames() {
	const { colours, fonts } = customSchemes();
	return { customColourSchemes: colours.map(nameOf), customFontSchemes: fonts.map(nameOf) };
}

// What the menus show

/** The colour schemes that Design > Colours lists, and the name of the theme's own. */
export function colourChoices() {
	return {
		current: designedMaster()?.theme.schemes.colours,
		builtIn: COLOUR_SCHEMES,
		custom: customSchemes().colours,
	};
}

/** The font schemes that Design > Fonts lists, and the name of the theme's own. */
export function fontChoices() {
	return {
		current: designedMaster()?.theme.schemes.fonts,
		builtIn: FONT_SCHEMES,
		custom: customSchemes().fonts,
	};
}

/** The effect schemes that Design > Effects lists, and the name of the theme's own. */
export function effectChoices() {
	return { current: designedMaster()?.theme.schemes.effects, builtIn: EFFECT_SCHEMES };
}

/** What a sample shape shows of an effect scheme: its intense style. */
export interface EffectSchemeLook {
	readonly effects: DrawnEffects;
	readonly bevel: Bevel | null;
	/** The slide it lies on, and its outline there. */
	readonly page: {
		readonly background: string;
		readonly line: string;
		readonly lineWidth: number;
	};
	/** The colour that fills it, as #RRGGBB. */
	readonly colour: string;
}

/** The last style of a list in an a:fmtScheme, which is the intense one. */
function intenseStyle(formats: XmlElement, list: string): XmlElement | undefined {
	return childElements(findChild(formats, list)).at(-1);
}

/** The look of an effect scheme on a shape in the theme's first accent, or undefined without a theme. */
export function effectSchemeLook(scheme: EffectScheme): EffectSchemeLook | undefined {
	const theme = designedMaster()?.theme;
	if (theme === undefined) return undefined;
	const context: DrawingContext = { theme, map: {}, images: new Map() };
	const formats = withPassedColour(effectFormats(scheme), schemeColour("accent1"));
	const style = intenseStyle(formats, "a:effectStyleLst");
	return {
		effects: readEffects(findChild(style, "a:effectLst"), context),
		bevel: readBevel(findChild(style, "a:sp3d/a:bevelT")),
		page: {
			background: theme.colours.light1,
			line: theme.colours.dark2,
			lineWidth: pointsOf(numberAttribute(intenseStyle(formats, "a:lnStyleLst"), "w", 0)),
		},
		colour: themeColour("accent1", context).hex,
	};
}
