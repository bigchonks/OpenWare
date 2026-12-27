import { tileLetters, tileStyle } from "../app-tile.ts";

/** An app's tile, as on the website. Decorative: the app's name is next to it. */
export function AppTile(props: { id: string; name: string; size?: "small" | "large" }) {
	return (
		<span
			class={`app-tile app-tile--${props.size ?? "small"}`}
			style={tileStyle(props.id)}
			aria-hidden="true"
		>
			{tileLetters(props.name)}
		</span>
	);
}
