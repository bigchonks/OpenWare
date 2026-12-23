import { Show } from "solid-js";
import { currentMaster, presentation } from "../../../model/document.ts";
import { drawnLayout, type Layout } from "../../../model/presentation.ts";
import { SlideView } from "./slide-view.tsx";
import "./layout-picture.css";

/** How wide the picture is, in pixels. */
const WIDTH = 56;

/** A small picture of a layout of the current slide's master, with its placeholders. */
export function LayoutPicture(props: { layout: Layout }) {
	const scale = () => WIDTH / (presentation()?.size.width || WIDTH);
	return (
		<Show when={currentMaster()}>
			{(master) => (
				<span class="layout-picture" aria-hidden="true">
					<SlideView slide={drawnLayout(props.layout, master())} scale={scale()} />
				</span>
			)}
		</Show>
	);
}
