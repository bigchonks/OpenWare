import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Plus } from "lucide-solid";
import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { followPointer } from "../../../shared/follow-pointer.ts";
import { points } from "../../../shared/points.ts";
import { Tooltip } from "../../../shared/ui/tooltip.tsx";
import { t } from "../../../text.ts";
import { type InsertPlace, insertAt, insertPlaceNear, isStillThere } from "../state.ts";
import "./insert-buttons.css";

/** The button that inserts a row or a column at a place. A press on it reaches neither the text under it nor the focus. */
function InsertButton(props: { place: InsertPlace; onInsert: () => void }) {
	const isRow = () => props.place.unit === "row";
	const name = () => t(isRow() ? "table-rows.row-here" : "table-rows.column-here");
	const onMouseDown = (event: MouseEvent) => {
		event.preventDefault();
		event.stopPropagation();
	};
	return (
		<div
			class="insert-buttons__place icon-button--small"
			classList={{
				"insert-buttons__place--row": isRow(),
				"insert-buttons__place--column": !isRow(),
				"insert-buttons__place--first": props.place.before === 0,
			}}
			role="none"
			style={{ left: points(props.place.left), top: points(props.place.top) }}
			onMouseDown={onMouseDown}
			// The page does not see the pointer move on the button, which so stays while it is there.
			on:pointermove={(event) => event.stopPropagation()}
		>
			<Tooltip text={name()}>
				{(tip) => (
					<button
						type="button"
						class="icon-button__control"
						tabIndex={-1}
						aria-label={name()}
						aria-describedby={tip}
						onClick={() => props.onInsert()}
					>
						<Plus size={16} strokeWidth={1.5} aria-hidden="true" />
					</button>
				)}
			</Tooltip>
		</div>
	);
}

/** The button at the edge of a page's table that inserts a row or a column where the pointer is between two, or before the first. */
export function InsertButtons(props: { session: HeadlessSession; page: number }) {
	const [pointed, setPointed] = createSignal<InsertPlace | undefined>();
	const shown = () => {
		const place = pointed();
		return place !== undefined && isStillThere(props.page, place) ? place : undefined;
	};
	let layer: HTMLDivElement | undefined;
	onMount(() => {
		const stop = followPointer(layer?.closest<HTMLElement>("[data-page]"), (place) =>
			setPointed(() => place && insertPlaceNear(props.page, place)),
		);
		onCleanup(stop);
	});
	return (
		<div ref={layer} class="insert-buttons">
			<Show when={shown()}>
				{(place) => (
					<InsertButton place={place()} onInsert={() => void insertAt(props.session, place())} />
				)}
			</Show>
		</div>
	);
}
