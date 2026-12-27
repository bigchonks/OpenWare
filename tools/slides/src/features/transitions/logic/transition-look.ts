/** A transition by its name in the menu and its options. */
export interface TransitionLook {
	readonly name: string;
	readonly options: readonly string[];
}

/** The names of the drawings of effects that the menu does not list. */
const UNLISTED: Readonly<Record<string, string>> = { "p:newsflash": "Newsflash" };

/** How a slide's transition looks, given the element of its effect: that of the menu, one that only other editors make, or else a fade. */
export function transitionLook(choice: TransitionLook | undefined, effect: string): TransitionLook {
	return choice ?? { name: UNLISTED[effect] ?? "Fade", options: [] };
}
