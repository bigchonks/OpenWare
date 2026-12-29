import { createSignal } from "solid-js";
import { view } from "./view.ts";

/** Whether the rulers are switched on, also in Outline view, which hides them. */
const [rulers, setRulers] = createSignal(false);

export { rulers, setRulers };

/** How wide the vertical ruler is, in CSS pixels. The pages keep as much room at their other side, so that showing it moves none. */
export const RULER_WIDTH = 33;

/** Whether the ruler shows above the document, which it never does in Outline view. */
export function rulerShown(): boolean {
	return rulers() && view() !== "outline";
}

/** Whether the ruler down the left of the document shows, which measures pages and so shows with those alone. */
export function verticalRulerShown(): boolean {
	return rulers() && view() === "print-layout";
}
