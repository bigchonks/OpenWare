import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { currentSlide, presentation } from "../../../model/document.ts";
import { t } from "../../../text.ts";
import { fitScale } from "../logic/fit-scale.ts";
import { SlideView } from "./slide-view.tsx";
import "./slide-editor.css";

/** The room left free on each side of the slide, in pixels. */
const MARGIN = 24;

/** The current slide, as large as fits the space, with an element for each of its objects. */
export function SlideEditor() {
	const [space, setSpace] = createSignal({ width: 0, height: 0 });
	let region: HTMLElement | undefined;
	const scale = () => fitScale(presentation()?.size ?? { width: 0, height: 0 }, space());

	onMount(() => {
		const measure = () => {
			const width = (region?.clientWidth ?? 0) - 2 * MARGIN;
			setSpace({ width, height: (region?.clientHeight ?? 0) - 2 * MARGIN });
		};
		const observer = new ResizeObserver(measure);
		if (region !== undefined) observer.observe(region);
		onCleanup(() => observer.disconnect());
	});

	return (
		<section ref={region} class="slide-editor" aria-label={t("editor.name")} tabindex="0">
			<Show
				when={currentSlide()}
				fallback={
					<div class="empty-state">
						<p class="empty-state__title">{t("editor.empty")}</p>
						<p>{t("editor.empty-hint")}</p>
					</div>
				}
			>
				{(slide) => <SlideView slide={slide()} scale={scale()} editing />}
			</Show>
		</section>
	);
}
