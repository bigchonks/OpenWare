import { createSignal, type JSX, onCleanup, onMount, Show } from "solid-js";
import { currentSlide, presentation } from "../../../model/document.ts";
import { t } from "../../../text.ts";
import { fitScale } from "../logic/fit-scale.ts";
import { SlideView } from "./slide-view.tsx";
import "./slide-editor.css";

/** The room left free on each side of the slide, in pixels. */
const MARGIN = 24;

/**
 * The current slide, as large as fits the space, with an element for each of its objects. `overlay`
 * draws what lies over the slide at a scale, in pixels per point, given the editor's own element.
 */
export function SlideEditor(props: {
	overlay: (scale: () => number, region: () => HTMLElement | undefined) => JSX.Element;
}) {
	const [space, setSpace] = createSignal({ width: 0, height: 0 });
	const [region, setRegion] = createSignal<HTMLElement>();
	const scale = () => fitScale(presentation()?.size ?? { width: 0, height: 0 }, space());

	onMount(() => {
		const measure = () => {
			const width = (region()?.clientWidth ?? 0) - 2 * MARGIN;
			setSpace({ width, height: (region()?.clientHeight ?? 0) - 2 * MARGIN });
		};
		const observer = new ResizeObserver(measure);
		const element = region();
		if (element !== undefined) observer.observe(element);
		onCleanup(() => observer.disconnect());
	});

	return (
		<section ref={setRegion} class="slide-editor" aria-label={t("editor.name")} tabindex="0">
			<Show
				when={currentSlide()}
				fallback={
					<div class="empty-state">
						<p class="empty-state__title">{t("editor.empty")}</p>
						<p>{t("editor.empty-hint")}</p>
					</div>
				}
			>
				{(slide) => (
					<div class="slide-editor__slide">
						<SlideView slide={slide()} scale={scale()} editing />
						{props.overlay(scale, region)}
					</div>
				)}
			</Show>
		</section>
	);
}
