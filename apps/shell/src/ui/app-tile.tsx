import { tileColours, tileLetters } from "../app-tile.ts";

export type TileSize = "small" | "medium" | "large";

/**
 * An app's generated tile, a colour picked from its project id and two letters from its name.
 * Always decorative: the app's name is next to it.
 */
export function AppTile(props: { name: string; project: string; size?: TileSize; class?: string }) {
	const colours = () => {
		const tile = tileColours(props.project);
		return {
			"--tile-bg": tile.background,
			"--tile-letters": tile.letters,
			"--tile-border": tile.border,
		};
	};
	const classes = () =>
		["app-tile", `app-tile--${props.size ?? "medium"}`, props.class].filter(Boolean).join(" ");
	return (
		<span class={classes()} style={colours()} aria-hidden="true">
			{tileLetters(props.name)}
		</span>
	);
}
