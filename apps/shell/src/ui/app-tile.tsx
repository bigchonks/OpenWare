import { createEffect, createSignal, on, Show } from "solid-js";
import { iconPath, tileColours, tileLetters } from "../app-tile.ts";
import { stages } from "../services/progress.ts";
import { STAGE_COLOURS, TILE_INK } from "../tile-palette.ts";

export type TileSize = "small" | "medium" | "large";

/**
 * An app's icon, or two letters of its name on a tile of the same style while its project has no
 * icon. An app that is not finished has its stage on it, except where the icon is too small to read
 * it or `plain`. Always decorative: the app's name is next to it, and where it is introduced,
 * StageNote.
 */
export function AppTile(props: {
	name: string;
	project: string;
	size?: TileSize;
	class?: string;
	plain?: boolean;
}) {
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
	const stage = () => (props.plain || props.size === "small" ? null : stages.of(props.project));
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

/** An app's stage for screen readers, which do not read its icon. */
export function StageNote(props: { project: string }) {
	return (
		<Show when={stages.of(props.project)}>
			{(name) => <span class="visually-hidden">{name()} version</span>}
		</Show>
	);
}
