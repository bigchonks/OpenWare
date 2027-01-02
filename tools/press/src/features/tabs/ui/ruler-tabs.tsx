import type { HeadlessSession, PressTabStop } from "@openware/tool-sdk/headless";
import { createMemo, createSignal, Index } from "solid-js";
import { firstParagraphLook, hasNoParagraph } from "../../../model/format-paragraphs.ts";
import { lengthText, lengthUnit } from "../../../model/length-unit.ts";
import { pointSize } from "../../../model/page-scale.ts";
import { openTabsDialog } from "../../../model/tabs-dialog.ts";
import { currentColumn, type TextColumn } from "../../../model/text-column.ts";
import { snappedPosition } from "../../../shared/snapped-position.ts";
import { RulerMarker } from "../../../shared/ui/ruler-marker.tsx";
import { t } from "../../../text.ts";
import { addStop, dropStop, firstStops } from "../state.ts";
import { TabGlyph } from "./tab-glyph.tsx";
import "./ruler-tabs.css";

/** Whether the tab stops of the first selected paragraph count from the right edge of its column, as it runs from there. */
function isFromRight(): boolean {
	return firstParagraphLook()?.direction === "right-to-left";
}

/** A tab stop on the ruler, which leaves it when it is dropped above or below. */
function RulerStop(props: { session: HeadlessSession; stop: PressTabStop; column: TextColumn }) {
	const [dragged, setDragged] = createSignal<{ position: number; isOff: boolean } | null>(null);
	const position = () => dragged()?.position ?? props.stop.position;
	const name = () =>
		t("tabs.marker", {
			alignment: t(`tabs.alignment-${props.stop.alignment}`),
			position: lengthText(position()),
		});
	return (
		<RulerMarker
			name={name()}
			class={`ruler-tabs__stop ${dragged()?.isOff ? "ruler-tabs__stop--off" : ""}`}
			position={position()}
			isFromRight={isFromRight()}
			column={props.column}
			disabled={hasNoParagraph()}
			onDrag={setDragged}
			onDrop={(to) =>
				dropStop(props.session, props.stop.position, to.isOff ? undefined : to.position)
			}
			onDelete={() => dropStop(props.session, props.stop.position)}
			onDoubleClick={() => openTabsDialog(props.stop.position)}
		>
			<TabGlyph alignment={props.stop.alignment} size={12} />
		</RulerMarker>
	);
}

/** The tab stops of the first selected paragraph on the ruler, and the room between them, where a click sets one. */
export function RulerTabs(props: { session: HeadlessSession }) {
	const column = createMemo(currentColumn);
	const stops = createMemo(firstStops);
	const add = (event: MouseEvent & { currentTarget: HTMLElement }) => {
		if (hasNoParagraph()) return;
		const { left, right } = event.currentTarget.getBoundingClientRect();
		const away = isFromRight() ? right - event.clientX : event.clientX - left;
		const place = away / pointSize();
		const edges = { least: 0, most: column().width };
		addStop(props.session, snappedPosition(place, edges, event.altKey ? 0 : lengthUnit().snap));
	};
	return (
		<>
			<div
				class="ruler-tabs__room"
				role="none"
				onMouseDown={(event) => event.preventDefault()}
				onClick={add}
			/>
			<Index each={stops()}>
				{(stop) => <RulerStop session={props.session} stop={stop()} column={column()} />}
			</Index>
		</>
	);
}
