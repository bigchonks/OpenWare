import { givenChoice, optionalFlag } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { formatsNow, formatText, hasFormattedText } from "../../model/format-text.ts";
import { withHighlight, withTextShadow } from "../../model/run-properties.ts";
import { element } from "../../model/xml.ts";
import { t } from "../../text.ts";

/** A colour to highlight text with. */
interface Highlight {
	/** As the command takes it. */
	readonly name: string;
	readonly hex: string;
	readonly label: Parameters<typeof t>[0];
}

/** The colours of Text Highlight Colour, in its order. */
export const HIGHLIGHTS: readonly Highlight[] = [
	{ name: "Yellow", hex: "#FFFF00", label: "colour.yellow" },
	{ name: "Bright Green", hex: "#00FF00", label: "highlight.bright-green" },
	{ name: "Turquoise", hex: "#00FFFF", label: "highlight.turquoise" },
	{ name: "Pink", hex: "#FF00FF", label: "highlight.pink" },
	{ name: "Blue", hex: "#0000FF", label: "colour.blue" },
	{ name: "Red", hex: "#FF0000", label: "colour.red" },
	{ name: "Dark Blue", hex: "#000080", label: "colour.dark-blue" },
	{ name: "Teal", hex: "#008080", label: "highlight.teal" },
	{ name: "Green", hex: "#008000", label: "colour.green" },
	{ name: "Violet", hex: "#800080", label: "highlight.violet" },
	{ name: "Dark Red", hex: "#800000", label: "colour.dark-red" },
	{ name: "Dark Yellow", hex: "#808000", label: "highlight.dark-yellow" },
	{ name: "Grey -50%", hex: "#808080", label: "highlight.grey-50" },
	{ name: "Grey -25%", hex: "#C0C0C0", label: "highlight.grey-25" },
	{ name: "Black", hex: "#000000", label: "highlight.black" },
];

/** What the command takes to take a highlight away. */
export const NO_COLOUR = "No Colour";

/** A command on text, and so disabled while there is none to act on. */
function onText(run: Command["run"]): Command {
	return { run, disabled: () => !hasFormattedText() };
}

function highlight(args: Arguments): void {
	const names = [...HIGHLIGHTS.map(({ name }) => name), NO_COLOUR];
	const chosen = givenChoice(args, "colour", names);
	const hex = HIGHLIGHTS.find(({ name }) => name === chosen)?.hex;
	const colour = hex === undefined ? null : element("a:srgbClr", { val: hex.slice(1) });
	formatText((properties) => withHighlight(properties, colour));
}

/** Whether all the text that text commands act on has a shadow. */
function isShadowed(): boolean {
	const formats = formatsNow();
	return formats.length > 0 && formats.every(({ shadow }) => shadow !== null);
}

function setShadow(args: Arguments): void {
	const hasShadow = optionalFlag(args, "on") ?? !isShadowed();
	formatText((properties) => withTextShadow(properties, hasShadow));
}

/** The names of this feature's toggles that the text has on. */
export function pressedEffects(): string[] {
	return isShadowed() ? [t("highlight.shadow")] : [];
}

export const commands: Commands = {
	"text.highlight": onText(highlight),
	"text.shadow": onText(setShadow),
};
