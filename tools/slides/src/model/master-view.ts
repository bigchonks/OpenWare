import { createSignal } from "solid-js";
import { currentMaster, presentation } from "./document.ts";
import type { Layout, Master } from "./presentation.ts";
import { view } from "./view.ts";

/** What the thumbnail pane of Slide Master view shows: a slide master, or with `layout` one of its layouts. */
export interface Pattern {
	readonly master: Master;
	readonly layout: Layout | undefined;
}

/** The path of the part that is selected in Slide Master view. */
const [selectedPath, setSelectedPath] = createSignal("");

/** Selects the slide master or layout whose part is at a path. */
export { setSelectedPath as selectPatternAt };

/** Whether Slide Master view shows. */
export function isMasterView(): boolean {
	return view() === "slide-master";
}

/** Every slide master, each followed by its layouts. */
export function patterns(): Pattern[] {
	const masters = presentation()?.masters ?? [];
	return masters.flatMap((master) => [
		{ master, layout: undefined },
		...master.layouts.map((layout) => ({ master, layout })),
	]);
}

/** The slide master or layout that is selected, or the first master where that one is gone. */
export function selectedPattern(): Pattern | undefined {
	const all = patterns();
	const isSelected = ({ master, layout }: Pattern) => (layout ?? master).path === selectedPath();
	return all.find(isSelected) ?? all[0];
}

/** The slide master whose theme the Design menu changes: the one selected in Slide Master view, or else the current slide's. */
export function designedMaster(): Master | undefined {
	return isMasterView() ? selectedPattern()?.master : currentMaster();
}
