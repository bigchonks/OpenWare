import { createEffect } from "solid-js";
import { listen } from "../../../model/listen.ts";
import { watchSize } from "../../../model/watch-size.ts";
import { setSlideCorner } from "../state.ts";
import "./slide-corner.css";

/** Notes where the slide lies in `region`, the slide editor, as the editor scrolls, zooms and changes its size, for the rulers beside it. */
export function SlideCorner(props: { region: HTMLElement | undefined; scale: number }) {
	let layer!: HTMLDivElement;
	const note = () => {
		if (props.region === undefined) return;
		const [slide, editor] = [layer.getBoundingClientRect(), props.region.getBoundingClientRect()];
		setSlideCorner({ left: slide.left - editor.left, top: slide.top - editor.top });
	};
	watchSize(() => props.region, note);
	watchSize(() => layer, note);
	listen(() => props.region, "scroll", note);
	createEffect(() => {
		// The slide has its new place once the zoom that is read here is drawn.
		if (props.scale > 0) requestAnimationFrame(note);
	});
	return <div ref={layer} class="slide-corner" aria-hidden="true" />;
}
