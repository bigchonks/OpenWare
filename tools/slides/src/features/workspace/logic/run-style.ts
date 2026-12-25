import { fontFamily } from "../../../shared/font-family.ts";
import { cssColour } from "./css-colour.ts";

interface Colour {
	readonly hex: string;
	readonly transparency: number;
}

interface Shadow {
	readonly across: number;
	readonly down: number;
	readonly blur: number;
	readonly colour: Colour;
}

interface Format {
	readonly font: string;
	readonly size: number;
	readonly bold: boolean;
	readonly italic: boolean;
	readonly underline: string;
	readonly strike: string;
	readonly colour: Colour;
	readonly highlight: Colour | null;
	readonly shadow: Shadow | null;
}

/** The lines through and under text, as CSS's text-decoration names them. */
function decoration({ underline, strike }: Format): string {
	const lines = [
		...(underline === "none" ? [] : ["underline"]),
		...(strike === "noStrike" ? [] : ["line-through"]),
	];
	return lines.length === 0 ? "none" : lines.join(" ");
}

/** A shadow as CSS's text-shadow writes it. */
function textShadow({ across, down, blur, colour }: Shadow): string {
	return `${across}px ${down}px ${blur}px ${cssColour(colour)}`;
}

/** How text of a format is drawn, as CSS properties. `scale` is what shrinking the text leaves of its size. */
export function runStyle(format: Format, scale: number): Record<string, string> {
	return {
		"font-family": `"${fontFamily(format.font)}", sans-serif`,
		"font-size": `${format.size * scale}px`,
		"font-weight": format.bold ? "bold" : "normal",
		"font-style": format.italic ? "italic" : "normal",
		"text-decoration": decoration(format),
		color: cssColour(format.colour),
		"background-color": format.highlight === null ? "transparent" : cssColour(format.highlight),
		"text-shadow": format.shadow === null ? "none" : textShadow(format.shadow),
	};
}
