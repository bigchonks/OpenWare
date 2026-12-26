import type { Border } from "./border.ts";
import type { Shading } from "./shading.ts";
import type { XmlElement } from "./xml.ts";

/** The borders that text, paragraphs or cells can have, by the names format.borders takes. */
export const BOX_SIDES = [
	...(["top", "bottom", "left", "right"] as const),
	...(["inside-horizontal", "inside-vertical"] as const),
	...(["diagonal-down", "diagonal-up"] as const),
] as const;

export type BoxSide = (typeof BOX_SIDES)[number];

/** A border as it shows, with its distance from the text where it has one of its own. */
export type SideLook = Border & { readonly space?: number };

/** What is drawn round and behind some text, a paragraph or a cell. */
export interface BoxLook {
	/** The border it shows on each side that it has, null where that shows none. */
	readonly sides: ReadonlyMap<BoxSide, SideLook | null>;
	readonly shading: Shading | null;
}

/** A border to draw: the attributes of its element, such as a w:top. */
export type SideLine = Readonly<Record<string, string | number | undefined>>;

/** What a command changes round and behind something. What it leaves out stays. */
export interface BoxChange {
	/** The borders that are drawn, or taken away where null. */
	readonly sides?: ReadonlyMap<BoxSide, SideLine | null>;
	/** The new w:shd, or null to take the shading away. */
	readonly shading?: XmlElement | null;
}
