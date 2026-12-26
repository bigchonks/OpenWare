/** The attributes that mark what is drawn as a link, for the show to follow it and tell its ScreenTip. `keyOf` gives what tells the link from others of its object, or nothing for the object's own. */
export function linkMark<Link extends { readonly screenTip: string }>(
	link: Link | null,
	keyOf: (link: Link) => string,
): { "data-link"?: string; "data-screen-tip"?: string | undefined } {
	if (link === null) return {};
	return { "data-link": keyOf(link), "data-screen-tip": link.screenTip || undefined };
}
