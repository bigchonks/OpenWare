/** Where a link leads and what the pointer shows over it. */
export interface LinkTarget {
	/** The address it opens, or null for a place in this document. */
	readonly address: string | null;
	/** The name of the bookmark it leads to, or null for an address. */
	readonly place: string | null;
	/** Its own ScreenTip, or null when the pointer shows the address. */
	readonly screenTip: string | null;
}

/** What a file writes of a link. */
interface WrittenLink {
	/** What its relationship leads to: an address, or # and a bookmark's name. */
	readonly target?: string | undefined;
	/** The name of a bookmark, of this document when it has no target. */
	readonly anchor?: string | undefined;
	readonly tooltip?: string | undefined;
}

/** Reads where a link leads. */
export function readLinkTarget({ target = "", anchor, tooltip }: WrittenLink): LinkTarget {
	const whole = anchor === undefined ? target : `${target}#${anchor}`;
	const screenTip = tooltip === undefined || tooltip === "" ? null : tooltip;
	if (whole.startsWith("#")) return { address: null, place: whole.slice(1), screenTip };
	return { address: whole, place: null, screenTip };
}

/** A link's address, or # and the name of the bookmark it leads to. */
export function linkText({ address, place }: LinkTarget): string {
	return address ?? `#${place}`;
}
