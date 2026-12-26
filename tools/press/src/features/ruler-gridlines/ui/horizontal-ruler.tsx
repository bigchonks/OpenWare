import { createMemo, Index, type JSX, Show } from "solid-js";
import { pageGrid, pagesAcross } from "../../../model/page-scale.ts";
import { shownLayout } from "../../../model/shown-layout.ts";
import { scrolledAcross, windowRoom } from "../../../model/shown-zoom.ts";
import { currentColumn } from "../../../model/text-column.ts";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { points } from "../../../shared/points.ts";
import { t } from "../../../text.ts";
import "./horizontal-ruler.css";

/** The marks that fit between two places, every half centimetre from the left margin, by their number from it. */
function marksBetween(start: number, end: number): number[] {
	const apart = POINTS_PER_CENTIMETRE / 2;
	const first = Math.ceil(start / apart);
	const count = Math.floor(end / apart) - first + 1;
	return Array.from({ length: Math.max(0, count) }, (_, index) => first + index);
}

/** A mark of the scale: the number of a whole centimetre, or a line at a half one. */
function Mark(props: { half: number }) {
	const isWhole = () => props.half % 2 === 0;
	return (
		<span
			class="horizontal-ruler__mark"
			classList={{ "horizontal-ruler__mark--half": !isWhole() }}
			style={{ left: points((props.half * POINTS_PER_CENTIMETRE) / 2) }}
		>
			<Show when={isWhole() && props.half !== 0}>{Math.abs(props.half / 2)}</Show>
		</span>
	);
}

/**
 * The ruler above the document, in line with its pages and measured from the left edge of the
 * column the cursor is in. Its children, the markers, are placed from that edge too. The button in
 * the corner stays at the start of the window.
 */
export function HorizontalRuler(props: { corner: JSX.Element; children: JSX.Element }) {
	const column = createMemo(currentColumn);
	const marks = createMemo(() => {
		const { left, pageWidth } = column();
		return marksBetween(-left, pageWidth - left);
	});
	return (
		<section class="horizontal-ruler" aria-label={t("ruler.horizontal")}>
			<div
				class="horizontal-ruler__room"
				classList={{ "horizontal-ruler__room--filled": shownLayout().frame !== undefined }}
				style={{
					...pageGrid(),
					width: `${windowRoom()?.width ?? 0}px`,
					translate: `${-scrolledAcross()}px`,
				}}
			>
				<div
					class="horizontal-ruler__page"
					style={{
						width: points(column().pageWidth),
						"grid-column": (column().page % pagesAcross()) + 1,
					}}
				>
					<div
						class="horizontal-ruler__column"
						style={{ left: points(column().left), width: points(column().width) }}
					>
						<div aria-hidden="true">
							<Index each={marks()}>{(half) => <Mark half={half()} />}</Index>
						</div>
						{props.children}
					</div>
				</div>
			</div>
			<div class="horizontal-ruler__corner">{props.corner}</div>
		</section>
	);
}
