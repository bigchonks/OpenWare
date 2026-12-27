import type { PressHeaderKind, PressIn } from "@openware/tool-sdk/headless";

export type HeaderSide = "header" | "footer";

/** Which header or footer of a document one is. */
export interface HeaderPlace {
	readonly side: HeaderSide;
	readonly kind: PressHeaderKind;
	/** The number of its section, from 1. */
	readonly section: number;
}

/** The header or footer that a text is or whose table it is a cell of, or undefined for any other text. */
export function headerPlace(where: PressIn | null): HeaderPlace | undefined {
	if (where === null) return undefined;
	if ("table" in where) return headerPlace(where.in ?? null);
	if ("header" in where) return { side: "header", kind: where.header, section: where.section };
	if ("footer" in where) return { side: "footer", kind: where.footer, section: where.section };
	return undefined;
}

/** How a place's `in` names a header or footer. */
export function headerIn({ side, kind, section }: HeaderPlace): PressIn {
	return side === "header" ? { header: kind, section } : { footer: kind, section };
}

export function isSameHeader(one: HeaderPlace | undefined, other: HeaderPlace | undefined) {
	return one?.side === other?.side && one?.kind === other?.kind && one?.section === other?.section;
}

/** The style of the text of a header or footer. */
export function headerStyle(side: HeaderSide): string {
	return side === "header" ? "Header" : "Footer";
}

/** What the w:type of a section's reference to its header or footer calls a kind. */
export function writtenKind(kind: PressHeaderKind): string {
	return kind === "primary" ? "default" : kind;
}
