import { fontFamily } from "../../../shared/font-family.ts";
import { cssColour } from "./css-colour.ts";

interface Format {
	readonly font: string;
	readonly size: number;
	readonly bold: boolean;
	readonly italic: boolean;
	readonly underline: string;
	readonly strike: string;
	readonly colour: { readonly hex: string; readonly transparency: number };
}

/** The lines through and under text, as CSS's text-decoration names them. */
function decoration({ underline, strike }: Format): string {
	const lines = [
		...(underline === "none" ? [] : ["underline"]),
		...(strike === "noStrike" ? [] : ["line-through"]),
	];
	return lines.length === 0 ? "none" : lines.join(" ");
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
	};
}
