import { Show } from "solid-js";
import { isPainting } from "../../../model/painter.ts";
import "./painter-cursor.css";

/** Makes the pointer a brush over the slide editor that holds it, while the Format Painter is on. */
export function PainterCursor() {
	return (
		<Show when={isPainting()}>
			<div class="painter-cursor" aria-hidden="true" />
		</Show>
	);
}
