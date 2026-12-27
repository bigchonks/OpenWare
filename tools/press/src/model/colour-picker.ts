import { t } from "../text.ts";
import { NO_COLOUR } from "./box-elements.ts";
import { askColour } from "./colour-request.ts";
import type { MenuAction } from "./menu-action.ts";
import {
	colourHex,
	pickerShades,
	STANDARD_COLOURS,
	shadeName,
	type ThemeShade,
} from "./text-colour.ts";
import type { Theme } from "./theme.ts";

const STANDARD = Object.keys(STANDARD_COLOURS) as (keyof typeof STANDARD_COLOURS)[];

/** A theme colour's name in the language of the interface. */
function shadeLabel({ base, change, percent }: ThemeShade): string {
	const colour = t(`colour.${base}`);
	if (change === null) return colour;
	return t(change === "Lighter" ? "colour.lighter" : "colour.darker", { colour, percent });
}

/** The name of a colour that a command takes, in the language of the interface. A colour of its own reads as it is written. */
export function colourLabel(name: string, theme: Theme): string {
	if (name === "Automatic") return t("colour.automatic");
	if (name === NO_COLOUR) return t("colour.none");
	const standard = STANDARD.find((each) => each === name || STANDARD_COLOURS[each] === name);
	if (standard !== undefined) return t(`colour.${standard}`);
	const shade = pickerShades(theme).find((each) => shadeName(each) === name);
	return shade === undefined ? name : shadeLabel(shade);
}

/** The theme's colours and the standard ones as groups of a menu, each colour handed to `choose` by its name. */
export function pickerColours(theme: Theme, choose: (name: string) => void): MenuAction[] {
	const item = (name: string, label: string): MenuAction => ({
		label,
		colour: colourHex(name, theme),
		run: () => choose(name),
	});
	return [
		{
			label: t("colour.theme"),
			colours: pickerShades(theme).map((shade) => item(shadeName(shade), shadeLabel(shade))),
		},
		{
			label: t("colour.standard"),
			colours: STANDARD.map((name) => item(name, t(`colour.${name}`))),
		},
	];
}

/** What the colours that fill something need. */
interface FillPicker {
	readonly theme: Theme;
	/** The colour that fills it now, as #RRGGBB, or undefined for none. */
	current(): string | null | undefined;
	/** Takes the name of a colour, or No Colour. */
	choose(name: string): void;
}

/** The colours that fill something as items of a menu: the picker's, none and any other. */
export function fillColours({ theme, current, choose }: FillPicker): MenuAction[] {
	return [
		...pickerColours(theme, choose),
		{ label: t("colour.none"), run: () => choose(NO_COLOUR) },
		moreColours(() => current() ?? "#FFFFFF", choose),
	];
}

/** The item that asks for any other colour in the Colours dialog. */
export function moreColours(current: () => string, choose: (name: string) => void): MenuAction {
	return { label: t("colour.more"), run: () => askColour({ current: current(), choose }) };
}
