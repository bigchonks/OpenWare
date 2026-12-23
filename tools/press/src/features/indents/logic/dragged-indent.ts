import type { PressParagraph } from "@openware/tool-sdk/headless";

type Indent = PressParagraph["indent"];

/** A marker of the ruler, as paragraph.drag-indent names it. */
export type Marker = "first-line" | "hanging" | "left" | "right";

/** The indent that dropping a marker at a position makes: from the left margin, or for the right one from the right margin. */
export function draggedIndent(indent: Indent, marker: Marker, position: number): Indent {
	const { left, firstLine } = indent;
	switch (marker) {
		case "first-line":
			return { ...indent, firstLine: position - left };
		case "hanging":
			return { ...indent, left: position, firstLine: left + firstLine - position };
		case "left":
			return { ...indent, left: position };
		case "right":
			return { ...indent, right: position };
	}
}
