interface Look {
	readonly underline: string;
	readonly strike: "none" | "single" | "double";
	readonly spacing: number;
	readonly colour: { readonly hex: string };
}

interface Face {
	readonly family: string;
	readonly bold: boolean;
	readonly italic: boolean;
}

/** How CSS draws the kinds of underline that are no single solid line. */
const UNDERLINES: Readonly<Record<string, string>> = {
	double: "double",
	dotted: "dotted",
	dottedHeavy: "dotted",
	dash: "dashed",
	dashedHeavy: "dashed",
	dashLong: "dashed",
	dashLongHeavy: "dashed",
	dotDash: "dashed",
	dotDotDash: "dashed",
	wave: "wavy",
	wavyHeavy: "wavy",
	wavyDouble: "wavy",
};

function decoration({ underline, strike }: Look): string {
	const lines = [
		...(underline === "none" ? [] : ["underline"]),
		...(strike === "none" ? [] : ["line-through"]),
	];
	if (lines.length === 0) return "none";
	const style = strike === "double" ? "double" : (UNDERLINES[underline] ?? "solid");
	return [...lines, style].join(" ");
}

/** How text of a look is drawn in a font, but for its size, as CSS properties. */
export function segmentStyle(
	look: Look,
	face: Face,
	fallbacks: readonly string[],
): Record<string, string> {
	const families = [face.family, ...fallbacks].map((name) => `"${name}"`);
	return {
		"font-family": [...families, "sans-serif"].join(", "),
		"font-weight": face.bold ? "bold" : "normal",
		"font-style": face.italic ? "italic" : "normal",
		"text-decoration": decoration(look),
		color: look.colour.hex,
	};
}
