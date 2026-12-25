import { batch } from "solid-js";
import { forgetChosenShape } from "./chosen-shape.ts";
import { leaveSlide } from "./document.ts";
import { setView, type View, view } from "./view.ts";

/** Switches to a view, where nothing on the slide is selected yet. */
export function switchView(next: View): void {
	if (view() === next) return;
	batch(() => {
		leaveSlide();
		forgetChosenShape();
		setView(next);
	});
}
