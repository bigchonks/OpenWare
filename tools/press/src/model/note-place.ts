import type { PressIn } from "@openware/tool-sdk/headless";

export type NoteKind = "footnote" | "endnote";

/** Which note of a document one is. */
export interface NotePlace {
	readonly kind: NoteKind;
	/** Its place among the notes of its kind, from 1. */
	readonly number: number;
}

/** The note that a text is or whose table it is a cell of, or undefined for any other text. */
export function notePlace(where: PressIn | null): NotePlace | undefined {
	if (where === null) return undefined;
	if ("footnote" in where) return { kind: "footnote", number: where.footnote };
	if ("endnote" in where) return { kind: "endnote", number: where.endnote };
	return "table" in where ? notePlace(where.in ?? null) : undefined;
}

/** How a place's `in` names a note. */
export function noteIn({ kind, number }: NotePlace): PressIn {
	return kind === "footnote" ? { footnote: number } : { endnote: number };
}
