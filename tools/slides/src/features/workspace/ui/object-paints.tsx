import { Show } from "solid-js";
import type { FillTile } from "../../../model/fill-tile.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { fillArea } from "../../../model/placed-image.ts";
import { GradientPaint } from "../../../shared/ui/gradient-paint.tsx";
import { TilePaint } from "../../../shared/ui/tile-paint.tsx";

/** What an object's fill and line are painted with where that is more than a colour, named after `id`. */
export function ObjectPaints(props: { id: string; object: DrawnObject; tile: FillTile | null }) {
	return (
		<>
			<Show when={props.object.fill.gradient}>
				{(gradient) => (
					<GradientPaint
						id={`${props.id}-fill`}
						gradient={gradient()}
						area={fillArea(props.object)}
					/>
				)}
			</Show>
			<Show when={props.tile}>{(tile) => <TilePaint id={`${props.id}-fill`} tile={tile()} />}</Show>
			<Show when={props.object.line.gradient}>
				{(gradient) => <GradientPaint id={`${props.id}-line`} gradient={gradient()} />}
			</Show>
		</>
	);
}
