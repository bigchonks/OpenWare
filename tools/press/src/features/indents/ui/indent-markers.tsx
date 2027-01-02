import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, createSignal, For } from "solid-js";
import { firstParagraphLook, hasNoParagraph } from "../../../model/format-paragraphs.ts";
import { writtenIndent } from "../../../model/paragraph-look.ts";
import { currentColumn } from "../../../model/text-column.ts";
import { draggedIndent, type Marker } from "../logic/dragged-indent.ts";
import { dropMarker, MARKERS, markerName, turnedMarker } from "../state.ts";
import { IndentMarker } from "./indent-marker.tsx";

const NO_INDENT = { left: 0, right: 0, firstLine: 0 };

/** What the markers show of a paragraph. */
const NO_LOOK = { indent: NO_INDENT, direction: "left-to-right" } as const;

/** The ruler's markers of the indents of the first selected paragraph, which trade sides where it runs from right to left. */
export function IndentMarkers(props: { session: HeadlessSession }) {
	const [dragged, setDragged] = createSignal<{ marker: Marker; position: number } | null>(null);
	const column = createMemo(currentColumn);
	const look = createMemo(() => firstParagraphLook() ?? NO_LOOK);
	const isTurned = () => look().direction === "right-to-left";
	const turned = (marker: Marker) => turnedMarker(marker, look().direction);
	const indent = createMemo(() => {
		const own = writtenIndent(look());
		const drag = dragged();
		return drag === null ? own : draggedIndent(own, drag.marker, drag.position);
	});
	return (
		<For each={MARKERS}>
			{(marker) => (
				<IndentMarker
					marker={marker}
					name={markerName(turned(marker))}
					isFromRight={(marker === "right") !== isTurned()}
					indent={indent()}
					column={column()}
					disabled={hasNoParagraph()}
					onDrag={(position) => setDragged(position === null ? null : { marker, position })}
					onDrop={(position) => dropMarker(props.session, turned(marker), position)}
				/>
			)}
		</For>
	);
}
