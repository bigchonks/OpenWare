import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { RulerMarker, type RulerStretch } from "../../../shared/ui/ruler-marker.tsx";
import { borderName, dropBorder, hasFixedBorders, type RulerBorder } from "../state.ts";
import "./border-marker.css";

/** The marker of a border of the cursor's table, which moves it. */
export function BorderMarker(props: {
	session: HeadlessSession;
	border: RulerBorder;
	column: RulerStretch;
}) {
	const [dragged, setDragged] = createSignal<number | null>(null);
	const own = () => props.border.place - props.column.left;
	return (
		<RulerMarker
			name={borderName(props.border)}
			class={`border-marker border-marker--${props.border.border}`}
			position={dragged() ?? own()}
			column={props.column}
			isUpright={props.border.border === "row"}
			disabled={hasFixedBorders()}
			onDrag={(to) => setDragged(to?.position ?? null)}
			onDrop={({ position }) => dropBorder(props.session, props.border, position - own())}
		/>
	);
}
