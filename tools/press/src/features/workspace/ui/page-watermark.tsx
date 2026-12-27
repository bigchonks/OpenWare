import { createMemo, Show } from "solid-js";
import type { LaidPage } from "../../../model/layout.ts";
import { sketchWatermark } from "../../../model/sketch-watermark.ts";
import { SheetMarks } from "../../../shared/ui/sheet-marks.tsx";
import "./page-watermark.css";

/** The watermark of a page, behind all that is on it. */
export function PageWatermark(props: { page: Pick<LaidPage, "watermark" | "width" | "height"> }) {
	const watermark = createMemo(() => props.page.watermark);
	return (
		<Show when={watermark()}>
			{(shown) => (
				<svg
					class="page-watermark"
					viewBox={`0 0 ${props.page.width} ${props.page.height}`}
					aria-hidden="true"
				>
					<SheetMarks marks={sketchWatermark(shown())} />
				</svg>
			)}
		</Show>
	);
}
