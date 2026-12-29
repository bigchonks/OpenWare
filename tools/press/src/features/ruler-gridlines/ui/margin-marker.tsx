import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, Show } from "solid-js";
import { RulerMarker, type RulerStretch } from "../../../shared/ui/ruler-marker.tsx";
import { t } from "../../../text.ts";
import { dropMargin, hasFixedMargins, type MarginSide, marginPlace } from "../state.ts";
import "./margin-marker.css";

/** The marker of a margin, just outside the text, where a view shows the page's margins. */
export function MarginMarker(props: {
	session: HeadlessSession;
	side: MarginSide;
	column: RulerStretch;
}) {
	const [dragged, setDragged] = createSignal<number | null>(null);
	const isUpright = () => props.side === "top" || props.side === "bottom";
	return (
		<Show when={marginPlace(props.side) !== undefined}>
			<RulerMarker
				name={t(`ruler.margin-${props.side}`)}
				class={`margin-marker margin-marker--${props.side}`}
				position={dragged() ?? (marginPlace(props.side) ?? 0) - props.column.left}
				column={props.column}
				isUpright={isUpright()}
				disabled={hasFixedMargins()}
				onDrag={(to) => setDragged(to?.position ?? null)}
				onDrop={({ position }) => {
					const before = (marginPlace(props.side) ?? 0) - props.column.left;
					dropMargin(props.session, props.side, position - before);
				}}
			/>
		</Show>
	);
}
