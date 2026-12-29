import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, Index } from "solid-js";
import { hidesMargins, pageCrop } from "../../../model/page-crop.ts";
import { pagesAcross, pointSize } from "../../../model/page-scale.ts";
import { RULER_WIDTH } from "../../../model/rulers.ts";
import { shownLayout } from "../../../model/shown-layout.ts";
import { scrolledDown } from "../../../model/shown-zoom.ts";
import { points } from "../../../shared/points.ts";
import { t } from "../../../text.ts";
import { rowsAbove } from "../logic/rows-above.ts";
import { currentHeight, rowBorders } from "../state.ts";
import { BorderMarker } from "./border-marker.tsx";
import { MarginMarker } from "./margin-marker.tsx";
import { RulerMarks } from "./ruler-marks.tsx";
import "./vertical-ruler.css";

/** The ruler down the left of the document, in line with the page that the cursor is on and measured from its top margin. */
export function VerticalRuler(props: { session: HeadlessSession }) {
	const height = createMemo(currentHeight);
	const borders = createMemo(rowBorders);
	const crop = createMemo(() => {
		const page = shownLayout().pages[height().page];
		return page === undefined ? { above: 0, below: 0 } : pageCrop(page);
	});
	const above = createMemo(() => {
		const heights = shownLayout().pages.map((page) => {
			const { above: over, below } = pageCrop(page);
			return page.height - over - below;
		});
		const rows = rowsAbove(heights, pagesAcross(), height().page);
		return { count: hidesMargins() ? 0 : rows.count, height: rows.height - crop().above };
	});
	return (
		<section
			class="vertical-ruler"
			aria-label={t("ruler.vertical")}
			style={{ width: `${RULER_WIDTH}px` }}
		>
			<div
				class="vertical-ruler__page"
				style={{
					"--press-point": `${pointSize()}px`,
					"--vertical-ruler-rows": above().count,
					"--vertical-ruler-above": points(above().height),
					height: points(height().pageWidth),
					"clip-path": `inset(${points(crop().above)} 0 ${points(crop().below)})`,
					translate: `0 ${-scrolledDown()}px`,
				}}
			>
				<div
					class="vertical-ruler__column"
					style={{ top: points(height().left), height: points(height().width) }}
				>
					<RulerMarks column={height()} isUpright={true} />
					<MarginMarker session={props.session} side="top" column={height()} />
					<MarginMarker session={props.session} side="bottom" column={height()} />
					<Index each={borders()}>
						{(border) => (
							<BorderMarker session={props.session} border={border()} column={height()} />
						)}
					</Index>
				</div>
			</div>
		</section>
	);
}
