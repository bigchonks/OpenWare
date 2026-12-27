import { createUniqueId, type JSX, Show } from "solid-js";
import { fillTile } from "../../../model/fill-tile.ts";
import type { DrawnCell } from "../../../model/table.ts";
import { NO_EFFECTS } from "../../../model/visual-effects.ts";
import { EffectFilter } from "../../../shared/ui/effect-filter.tsx";
import { TilePaint } from "../../../shared/ui/tile-paint.tsx";
import "./cell-face.css";

/** What fills a cell whose fill repeats something or whose edges are bevelled, which its own background cannot show. `background` is the CSS of any other fill. */
export function CellFace(props: { cell: DrawnCell; background: JSX.CSSProperties }) {
	const id = createUniqueId();
	const tile = () => {
		const { fill, width, height } = props.cell;
		return fillTile(fill, { left: 0, top: 0, width, height, isPage: false });
	};
	const style = (): JSX.CSSProperties => ({
		...(tile() === null ? props.background : {}),
		filter: props.cell.bevel === null ? undefined : `url(#${id}-bevel)`,
	});
	return (
		<span class="cell-face" aria-hidden="true" style={style()}>
			<svg class="cell-face__paint" aria-hidden="true">
				<Show when={props.cell.bevel}>
					{(bevel) => (
						<EffectFilter
							id={`${id}-bevel`}
							effects={NO_EFFECTS}
							bevel={bevel()}
							turn={0}
							width={props.cell.width}
							height={props.cell.height}
						/>
					)}
				</Show>
				<Show when={tile()}>
					{(repeated) => (
						<>
							<TilePaint id={`${id}-tile`} tile={repeated()} />
							<rect width="100%" height="100%" fill={`url(#${id}-tile)`} />
						</>
					)}
				</Show>
			</svg>
		</span>
	);
}
