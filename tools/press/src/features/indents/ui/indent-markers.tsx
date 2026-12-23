import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, createSignal, For } from "solid-js";
import { firstParagraphLook, hasNoParagraph } from "../../../model/format-paragraphs.ts";
import { currentColumn } from "../../../model/text-column.ts";
import { draggedIndent, type Marker } from "../logic/dragged-indent.ts";
import { dropMarker, MARKERS } from "../state.ts";
import { IndentMarker } from "./indent-marker.tsx";

const NO_INDENT = { left: 0, right: 0, firstLine: 0 };

/** The ruler's markers of the indents of the first selected paragraph. */
export function IndentMarkers(props: { session: HeadlessSession }) {
	const [dragged, setDragged] = createSignal<{ marker: Marker; position: number } | null>(null);
	const column = createMemo(currentColumn);
	const indent = createMemo(() => {
		const own = firstParagraphLook()?.indent ?? NO_INDENT;
		const drag = dragged();
		return drag === null ? own : draggedIndent(own, drag.marker, drag.position);
	});
	return (
		<For each={MARKERS}>
			{(marker) => (
				<IndentMarker
					marker={marker}
					indent={indent()}
					column={column()}
					disabled={hasNoParagraph()}
					onDrag={(position) => setDragged(position === null ? null : { marker, position })}
					onDrop={(position) => dropMarker(props.session, marker, position)}
				/>
			)}
		</For>
	);
}
