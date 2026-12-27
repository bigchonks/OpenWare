import { createSignal } from "solid-js";

/** The paths of the slides that the Outline shows without their body text. No file keeps them. */
const [collapsedSlides, setCollapsedSlides] = createSignal<ReadonlySet<string>>(new Set());

export { collapsedSlides, setCollapsedSlides };

/** Has the Outline show the body text of the slide at `path`. */
export function expandSlide(path: string): void {
	if (!collapsedSlides().has(path)) return;
	setCollapsedSlides((before) => new Set([...before].filter((each) => each !== path)));
}
