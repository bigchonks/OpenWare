import { type Component, Show } from "solid-js";
import { selectedPattern } from "../../../model/master-view.ts";
import { drawnPattern, type SlideDrawing } from "../../../model/presentation.ts";
import { PageRegion } from "../../../shared/ui/page-region.tsx";
import { t } from "../../../text.ts";
import "./master-editor.css";

/** The room left free on each side of the page, in pixels. */
const MARGIN = 24;

/** The selected slide master or layout at the zoom level. `slideView` draws it. */
export function MasterEditor(props: {
	slideView: Component<{ slide: SlideDrawing; scale: number; isShow: true }>;
}) {
	return (
		<PageRegion class="master-editor" label={t("editor.name")} margin={MARGIN}>
			{(scale) => (
				<Show when={selectedPattern()}>
					{(pattern) => (
						<props.slideView
							slide={drawnPattern(pattern().master, pattern().layout)}
							scale={scale()}
							isShow
						/>
					)}
				</Show>
			)}
		</PageRegion>
	);
}
