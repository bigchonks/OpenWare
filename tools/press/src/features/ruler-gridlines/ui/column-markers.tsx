import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, Index } from "solid-js";
import { currentColumn } from "../../../model/text-column.ts";
import { columnBorders } from "../state.ts";
import { BorderMarker } from "./border-marker.tsx";
import { MarginMarker } from "./margin-marker.tsx";

/** The markers of the horizontal ruler for the page's margins and the columns of the cursor's table. */
export function ColumnMarkers(props: { session: HeadlessSession }) {
	const column = createMemo(currentColumn);
	const borders = createMemo(columnBorders);
	return (
		<>
			<MarginMarker session={props.session} side="left" column={column()} />
			<MarginMarker session={props.session} side="right" column={column()} />
			<Index each={borders()}>
				{(border) => <BorderMarker session={props.session} border={border()} column={column()} />}
			</Index>
		</>
	);
}
