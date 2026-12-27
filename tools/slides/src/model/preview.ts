import { createSignal } from "solid-js";
import { currentSlide, documentPackage } from "./document.ts";
import type { OfficePackage } from "./package.ts";
import type { DrawnSlide } from "./presentation.ts";
import { view } from "./view.ts";

/** What the slide editor plays of the current slide. */
interface Preview {
	/** The presentation as it was when the preview started. A change to it ends the preview. */
	readonly pack: OfficePackage | null;
	/** The path of the slide whose transition plays. */
	readonly path: string;
	readonly duration: number;
	/** The time since it started, in seconds. */
	readonly elapsed: number;
	/** Counts the previews, so that starting the same one again starts it anew. */
	readonly number: number;
}

/** The time that rounding may leave of a preview at its end, in seconds. */
const ROUNDING = 1e-6;

const [preview, setPreview] = createSignal<Preview | null>(null);

/** Whether the view that shows now has the slide editor, where previews play. */
function hasSlideEditor(): boolean {
	return view() === "normal" || view() === "outline";
}

/** The slide whose transition plays in the slide editor and the share of it played, from 0, or null while none plays. */
export function transitionPreview(): {
	readonly slide: DrawnSlide;
	readonly share: number;
	readonly number: number;
} | null {
	const [playing, slide] = [preview(), currentSlide()];
	if (playing === null || slide?.path !== playing.path || !hasSlideEditor()) return null;
	if (playing.pack !== documentPackage()) return null;
	return { slide, share: playing.elapsed / playing.duration, number: playing.number };
}

/** Plays the current slide's transition in the slide editor from its start, where that shows. */
export function startPreview(): void {
	const slide = currentSlide();
	const duration = slide?.transition.duration ?? 0;
	if (slide === undefined || duration === 0 || !hasSlideEditor()) return;
	setPreview((before) => ({
		pack: documentPackage(),
		path: slide.path,
		duration,
		elapsed: 0,
		number: (before?.number ?? 0) + 1,
	}));
}

/** Stops what the slide editor plays. */
export function endPreview(): void {
	setPreview(null);
}

/** Lets time pass in what the slide editor plays, in seconds, which ends once it is over. */
export function passPreviewTime(seconds: number): void {
	setPreview((playing) => {
		if (playing === null) return null;
		const elapsed = playing.elapsed + seconds;
		return elapsed > playing.duration - ROUNDING ? null : { ...playing, elapsed };
	});
}
