import { fontFamily } from "../../../shared/font-family.ts";

interface Spacing {
	readonly unit: "lines" | "points";
	readonly value: number;
}

interface Paragraph {
	readonly label: string;
	readonly align: string;
	readonly isRightToLeft: boolean;
	readonly marginLeft: number;
	readonly indent: number;
	readonly lineSpacing: Spacing;
	readonly spaceBefore: Spacing;
	readonly spaceAfter: Spacing;
	/** The font and size its text is typed in, which an empty paragraph is as high as. */
	readonly end: { readonly font: string; readonly size: number };
}

/** The height of a line of single spacing, as a share of the text's size. */
const LINE = 1.2;

const ALIGNMENTS: Readonly<Record<string, string>> = {
	ctr: "center",
	r: "right",
	just: "justify",
	dist: "justify",
};

/** A length in points as CSS on a slide drawn at one pixel per point. */
function points(value: number): string {
	return `${value}px`;
}

function space({ unit, value }: Spacing, size: number): string {
	return points(unit === "points" ? value : value * LINE * size);
}

/** How a paragraph is laid out, as CSS properties. `scale` is what shrinking the text leaves of its size. */
export function paragraphStyle(
	paragraph: Paragraph,
	scale: number,
	isFirst: boolean,
): Record<string, string> {
	const { lineSpacing, end } = paragraph;
	const size = end.size * scale;
	const height = lineSpacing.unit === "lines" ? String(lineSpacing.value * LINE) : undefined;
	return {
		// As its text has, so that both share a baseline and a line is no higher than its spacing says.
		"font-family": `"${fontFamily(end.font)}", sans-serif`,
		"font-size": points(size),
		"line-height": height ?? points(lineSpacing.value),
		direction: paragraph.isRightToLeft ? "rtl" : "ltr",
		"text-align": ALIGNMENTS[paragraph.align] ?? "left",
		"text-align-last": paragraph.align === "dist" ? "justify" : "auto",
		"text-indent": points(paragraph.indent),
		"margin-inline-start": points(paragraph.marginLeft),
		"margin-block-start": isFirst ? "0" : space(paragraph.spaceBefore, size),
		"margin-block-end": space(paragraph.spaceAfter, size),
		"--label-size": points(Math.max(0, -paragraph.indent)),
	};
}
