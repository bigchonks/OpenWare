import { createMemo, type JSX } from "solid-js";
import { pageGrid, pagesAcross } from "../../../model/page-scale.ts";
import { RULER_WIDTH, verticalRulerShown } from "../../../model/rulers.ts";
import { shownLayout } from "../../../model/shown-layout.ts";
import { scrolledAcross, windowRoom } from "../../../model/shown-zoom.ts";
import { currentColumn } from "../../../model/text-column.ts";
import { points } from "../../../shared/points.ts";
import { t } from "../../../text.ts";
import { RulerMarks } from "./ruler-marks.tsx";
import "./horizontal-ruler.css";

/** How far from the window's edge the vertical ruler starts, inside the document's focus ring, in CSS pixels. */
const FOCUS_RING = 2;

/**
 * The ruler above the document, in line with its pages and measured from the left edge of the
 * column the cursor is in. Its children, the markers, are placed from that edge too. The button in
 * the corner stays at the start of the window.
 */
export function HorizontalRuler(props: { corner: JSX.Element; children: JSX.Element }) {
	const column = createMemo(currentColumn);
	return (
		<div class="horizontal-ruler">
			<section aria-label={t("ruler.horizontal")}>
				<div
					class="horizontal-ruler__room"
					classList={{ "horizontal-ruler__room--filled": shownLayout().frame !== undefined }}
					style={{
						...pageGrid(),
						width: `${windowRoom()?.width ?? 0}px`,
						"margin-inline-start": `${verticalRulerShown() ? RULER_WIDTH : 0}px`,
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
							<RulerMarks column={column()} />
							{props.children}
						</div>
					</div>
				</div>
			</section>
			<div class="horizontal-ruler__corner" style={{ width: `${RULER_WIDTH + FOCUS_RING}px` }}>
				{props.corner}
			</div>
		</div>
	);
}
