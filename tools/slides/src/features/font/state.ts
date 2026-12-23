import type { SlidesTextFormat } from "@openware/tool-sdk/headless";
import { FONT_FAMILIES } from "@openware/typesetting";
import { createSignal } from "solid-js";
import { optionalFlag, optionalText } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { currentSlide } from "../../model/document.ts";
import {
	type FormatChange,
	formatsNow,
	formatText,
	hasFormattedText,
} from "../../model/format-text.ts";
import { hexColour, namedColour } from "../../model/named-colour.ts";
import { shownColour } from "../../model/palette.ts";
import { clearRecentColours, noteRecentColour } from "../../model/recent-colours.ts";
import { withAttribute, withFont, withTextColour } from "../../model/run-properties.ts";
import { t } from "../../text.ts";
import { stepSize } from "./logic/step-size.ts";

/** The sizes the Font Size box lists. */
export const SIZES: readonly number[] = [
	8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 66, 72, 80, 88, 96,
];

/** The fonts the Font box lists after the theme's, in alphabetical order. The one for equations is not for text. */
export const FONTS = FONT_FAMILIES.filter((family) => family !== "STIX Two Math").toSorted();

/** The names that stand for the theme's fonts, with what a:latin calls them. */
const THEME_FONTS = { "+Heading": "mj", "+Body": "mn" } as const;

const SMALLEST = 1;
const LARGEST = 4000;
const LONGEST_NAME = 255;
const FIRST_COLOUR = "#FF0000";

/** A toggle of the Font toolbar: how run properties write it, and how to tell whether text has it. */
interface Toggle {
	readonly label: "font.bold" | "font.italic" | "font.underline" | "font.strikethrough";
	readonly attribute: string;
	readonly on: string;
	readonly off: string;
	isOn(format: SlidesTextFormat): boolean;
}

const TOGGLES: Readonly<Record<string, Toggle>> = {
	"text.bold": {
		label: "font.bold",
		attribute: "b",
		on: "1",
		off: "0",
		isOn: (format) => format.bold,
	},
	"text.italic": {
		label: "font.italic",
		attribute: "i",
		on: "1",
		off: "0",
		isOn: (format) => format.italic,
	},
	"text.underline": {
		label: "font.underline",
		attribute: "u",
		on: "sng",
		off: "none",
		isOn: (format) => format.underline !== "none",
	},
	"text.strikethrough": {
		label: "font.strikethrough",
		attribute: "strike",
		on: "sngStrike",
		off: "noStrike",
		isOn: (format) => format.strike !== "noStrike",
	},
};

/** The colour that Font Colour gives text: the last one chosen, as the command takes it. */
const [lastColour, setLastColour] = createSignal({ colour: FIRST_COLOUR, transparency: 0 });

/** Forgets the colours chosen, as a new session has none. */
export function resetColours(): void {
	setLastColour({ colour: FIRST_COLOUR, transparency: 0 });
	clearRecentColours();
}

/** The colour that Font Colour shows, as #RRGGBB. */
export function fontColourShown(): string {
	const { colour } = lastColour();
	const slide = currentSlide();
	return slide === undefined ? FIRST_COLOUR : shownColour(colour, slide.colours);
}

/** A command that formats text, and so is disabled while there is none to format. */
function onText(run: Command["run"]): Command {
	return { run, disabled: () => !hasFormattedText() };
}

function isOnThroughout(toggle: Toggle, formats: readonly SlidesTextFormat[]): boolean {
	return formats.length > 0 && formats.every(toggle.isOn);
}

/** Switches a toggle as its command's `on` says, or else on unless all the text has it already. */
function toggleCommand(toggle: Toggle): Command {
	return onText((args) => {
		const isOn = optionalFlag(args, "on") ?? !isOnThroughout(toggle, formatsNow());
		const value = isOn ? toggle.on : toggle.off;
		formatText((properties) => withAttribute(properties, toggle.attribute, value));
	});
}

function setFont(args: Arguments): void {
	const name = (optionalText(args, "font") ?? "").trim();
	if (name === "" || name.length > LONGEST_NAME || /\p{Cc}/u.test(name)) {
		throw new Error(t("problem.font-name", { most: LONGEST_NAME }));
	}
	const theme = name === "+Heading" || name === "+Body" ? THEME_FONTS[name] : undefined;
	const font = theme === undefined ? { name } : { theme };
	formatText((properties) => withFont(properties, font));
}

/** Run properties for text of `size` points, which files hold in hundredths. */
function withSize(properties: Parameters<FormatChange>[0], size: number) {
	return withAttribute(properties, "sz", String(Math.round(size * 100)));
}

function setSize({ size }: Arguments): void {
	if (typeof size !== "number" || !(size >= SMALLEST && size <= LARGEST)) {
		throw new Error(t("problem.font-size", { least: SMALLEST, most: LARGEST }));
	}
	const rounded = Math.round(size * 10) / 10;
	formatText((properties) => withSize(properties, rounded));
}

function stepCommand(direction: "up" | "down"): Command {
	return onText(() =>
		formatText((properties, format) =>
			withSize(properties, stepSize(SIZES, format.size, direction)),
		),
	);
}

/** The transparency an argument holds, a share of 100 percent, or 0 when it is left out. */
function transparencyOf({ transparency = 0 }: Arguments): number {
	const isShare = typeof transparency === "number" && transparency >= 0 && transparency <= 100;
	if (isShare) return transparency;
	throw new Error(t("problem.range", { name: "transparency", least: 0, most: 100 }));
}

function setColour(args: Arguments): void {
	const given = optionalText(args, "colour");
	const chosen =
		given === undefined ? lastColour() : { colour: given, transparency: transparencyOf(args) };
	if (chosen.colour === "Automatic") {
		formatText((properties) => withTextColour(properties, null));
		return;
	}
	const colour = namedColour(chosen.colour, chosen.transparency);
	if (colour === undefined) throw new Error(t("problem.colour", { name: chosen.colour }));
	const hex = given === undefined ? undefined : hexColour(given);
	if (hex !== undefined) noteRecentColour(hex);
	setLastColour(chosen);
	formatText((properties) => withTextColour(properties, colour));
}

/** The one value that all of `values` are, or undefined where they differ or there are none. */
function shared<Value>(values: readonly Value[]): Value | undefined {
	const [first, ...others] = new Set(values);
	return others.length === 0 ? first : undefined;
}

/** What the Font toolbar shows of the text that its commands act on. */
export function fontState() {
	const formats = formatsNow();
	const pressed = Object.values(TOGGLES).filter((toggle) => isOnThroughout(toggle, formats));
	return {
		fontBoxes: {
			font: shared(formats.map((format) => format.font)) ?? "",
			size: shared(formats.map((format) => format.size)) ?? null,
		},
		pressed: pressed.map((toggle) => t(toggle.label)),
	};
}

const toggles = Object.entries(TOGGLES).map(([id, toggle]) => [id, toggleCommand(toggle)] as const);

export const commands: Commands = {
	...Object.fromEntries(toggles),
	"text.font": onText(setFont),
	"text.font-size": onText(setSize),
	"text.increase-size": stepCommand("up"),
	"text.decrease-size": stepCommand("down"),
	"text.font-colour": onText(setColour),
};
