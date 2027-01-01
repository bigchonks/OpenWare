import { Show } from "solid-js";
import { iconOf, STAGE_COLOURS, TILE_INK, tileColours, tileLetters } from "../app-tile.ts";
import { type Stage, stageOf } from "../progress.ts";

/**
 * An app's icon, as on the website, or letters without one. With `percent`, how much of it is
 * built, an unfinished app has its stage on it. Decorative: its name is next to it.
 */
export function AppTile(props: {
	id: string;
	name: string;
	size?: "small" | "large";
	percent?: number;
}) {
	const stage = (): Stage | null => (props.percent === undefined ? null : stageOf(props.percent));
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
			<Show when={stage()}>
				{(name) => (
					<span
						class="app-tile__stage"
						style={{ "--stage-colour": STAGE_COLOURS[name()], "--tile-ink": TILE_INK }}
					>
						<span class="app-tile__ribbon">{name()}</span>
					</span>
				)}
			</Show>
		</span>
	);
}
