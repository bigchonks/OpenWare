import { createUniqueId, Show } from "solid-js";
import { fillTile } from "../../../model/fill-tile.ts";
import type { Pattern } from "../../../model/pattern-fill.ts";
import { TilePaint } from "../../../shared/ui/tile-paint.tsx";
import "./pattern-picture.css";

const AREA = { left: 0, top: 0, width: 18, height: 18, isPage: false };

/** A small square filled with a pattern. */
export function PatternPicture(props: { pattern: Pattern }) {
	const id = createUniqueId();
	const tile = () => fillTile({ image: null, layout: null, pattern: props.pattern }, AREA);
	return (
		<svg class="pattern-picture" viewBox="0 0 18 18" aria-hidden="true">
			<Show when={tile()}>{(shown) => <TilePaint id={id} tile={shown()} />}</Show>
			<rect width="18" height="18" fill={`url(#${id})`} />
		</svg>
	);
}
