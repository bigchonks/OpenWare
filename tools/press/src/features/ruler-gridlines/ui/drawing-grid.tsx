import { Show } from "solid-js";
import { gridlinesShown, gridOnPage, gridSettings } from "../../../model/drawing-grid.ts";
import { shownLayout } from "../../../model/shown-layout.ts";
import { points } from "../../../shared/points.ts";
import "./drawing-grid.css";

/** The drawing grid over a page, by its place from 0, while the gridlines show. */
export function DrawingGrid(props: { page: number }) {
	const page = () => (gridlinesShown() ? shownLayout().pages[props.page] : undefined);
	const place = (shown: Parameters<typeof gridOnPage>[0]) => {
		const { left, top, right, bottom, across, down } = gridOnPage(shown);
		const { verticalEvery, horizontalEvery } = gridSettings();
		const [wide, high] = [points(across * verticalEvery), points(down * horizontalEvery)];
		return {
			left: points(left),
			top: points(top),
			right: points(right),
			bottom: points(bottom),
			"background-size": `${wide} 100%, 100% ${high}`,
		};
	};
	return (
		<Show when={page()}>
			{(shown) => <span class="drawing-grid" aria-hidden="true" style={place(shown())} />}
		</Show>
	);
}
