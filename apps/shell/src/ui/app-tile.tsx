import { createEffect, createSignal, on, Show } from "solid-js";
import { iconPath, tileColours, tileLetters } from "../app-tile.ts";
import { TILE_INK } from "../tile-palette.ts";

export type TileSize = "small" | "medium" | "large";

/**
 * An app's icon, or two letters of its name on a tile of the same style while its project has no
 * icon. Always decorative: the app's name is next to it.
 */
export function AppTile(props: { name: string; project: string; size?: TileSize; class?: string }) {
	const [missing, setMissing] = createSignal(false);
	createEffect(
		on(
			() => props.project,
			() => setMissing(false),
			{ defer: true },
		),
	);
	const letters = () => {
		const { letters } = tileColours(props.project);
		return { "--tile-colour": letters, "--tile-ink": TILE_INK };
	};
	const classes = () =>
		["app-tile", `app-tile--${props.size ?? "medium"}`, props.class].filter(Boolean).join(" ");
	return (
		<span class={classes()} aria-hidden="true">
			<Show
				when={missing()}
				fallback={
					<img
						src={iconPath(props.project)}
						alt=""
						draggable={false}
						onError={() => setMissing(true)}
					/>
				}
			>
				<span class="app-tile__letters" style={letters()}>
					{tileLetters(props.name)}
				</span>
			</Show>
		</span>
	);
}
