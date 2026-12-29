import { Show } from "solid-js";
import { iconOf, TILE_INK, tileColours, tileLetters } from "../app-tile.ts";

/** An app's icon, as on the website, or letters without one. Decorative: its name is next to it. */
export function AppTile(props: { id: string; name: string; size?: "small" | "large" }) {
	const letters = () => ({
		"--tile-colour": tileColours(props.id).letters,
		"--tile-ink": TILE_INK,
	});
	return (
		<span class={`app-tile app-tile--${props.size ?? "small"}`} aria-hidden="true">
			<Show
				when={iconOf(props.id)}
				fallback={
					<span class="app-tile__letters" style={letters()}>
						{tileLetters(props.name)}
					</span>
				}
			>
				{(icon) => <img src={icon()} alt="" />}
			</Show>
		</span>
	);
}
