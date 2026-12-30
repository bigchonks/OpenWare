import { createEffect, createMemo, Index, type JSX, Show } from "solid-js";
import type { PageArea } from "../../../model/hit-test.ts";
import { isTakingIn } from "../../../model/taking-in.ts";
import { points } from "../../../shared/points.ts";
import { turnStyle } from "../../../shared/turn-style.ts";
import { turnedPlace } from "../../../shared/turned-place.ts";
import { areasOnPage, endsOnPage } from "../state.ts";
import "./selection-layer.css";

function placeOf(area: PageArea): JSX.CSSProperties {
	return {
		left: points(area.left),
		top: points(area.top),
		width: points(area.width),
		height: points(area.height),
		...turnStyle(area.turn, area),
	};
}

/** Whether all of the cursor's line shows in the part of the document that is scrolled to. */
function isInView(line: HTMLElement): boolean {
	const view = line.closest("[role='textbox']");
	if (view === null) return false;
	const { left, top } = view.getBoundingClientRect();
	const area = line.getBoundingClientRect();
	const isAcross = area.left >= left && area.right <= left + view.clientWidth;
	return isAcross && area.top >= top && area.bottom <= top + view.clientHeight;
}

/**
 * The cursor, which scrolls into view as it moves and starts blinking anew. One in view already
 * scrolls nothing, or the text would move away under a pointer that is about to press again. Nor
 * does one that other people's changes move, as what is in view stays there.
 */
function Cursor(props: { area: PageArea }) {
	let line: HTMLSpanElement | undefined;
	createEffect(() => {
		const { left, top, height, turn } = props.area;
		if (line !== undefined && !isTakingIn() && !isInView(line)) {
			line.scrollIntoView({ block: "nearest", inline: "nearest" });
		}
		for (const blinking of line?.getAnimations() ?? []) blinking.currentTime = 0;
		return [left, top, height, turn];
	});
	return (
		<span
			ref={line}
			class="selection-layer__cursor"
			data-cursor=""
			style={{
				left: points(props.area.left),
				top: points(props.area.top),
				height: points(props.area.height),
				...turnStyle(props.area.turn, props.area),
			}}
		/>
	);
}

/** What is selected on a page: the text, the frames of objects, or the cursor. */
export function SelectionLayer(props: { page: number }) {
	const areas = createMemo(() => areasOnPage(props.page));
	const ends = createMemo(() => endsOnPage(props.page));
	return (
		<div class="selection-layer" aria-hidden="true">
			<Index each={areas().text}>
				{(area) => <span class="selection-layer__text" style={placeOf(area())} />}
			</Index>
			<Index each={areas().groups}>
				{(area) => <span class="selection-layer__group" style={turnedPlace(area())} />}
			</Index>
			<Index each={areas().objects}>
				{(area) => <span class="selection-layer__object" style={turnedPlace(area())} />}
			</Index>
			<Index each={ends()}>
				{(end) => (
					<span
						class={`touch-only selection-layer__end selection-layer__end--${end().side}`}
						data-selection-end={end().side}
						style={placeOf(end().area)}
					/>
				)}
			</Index>
			<Show when={areas().cursor}>{(area) => <Cursor area={area()} />}</Show>
		</div>
	);
}
