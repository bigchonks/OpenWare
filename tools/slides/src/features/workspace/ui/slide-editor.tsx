import { type ComponentProps, type JSX, Show } from "solid-js";
import { currentSlide } from "../../../model/document.ts";
import { PageRegion } from "../../../shared/ui/page-region.tsx";
import { t } from "../../../text.ts";
import { SlideView } from "./slide-view.tsx";
import "./slide-editor.css";

/** The room left free on each side of the slide, in pixels. */
const MARGIN = 24;

/**
 * The current slide at the zoom level, with an element for each of its objects. `overlay`
 * draws what lies over the slide at a scale, in pixels per point, given the editor's own element.
 */
export function SlideEditor(props: {
	overlay: (scale: () => number, region: () => HTMLElement | undefined) => JSX.Element;
	/** Draws what an empty placeholder offers to fill it with. */
	offers: ComponentProps<typeof SlideView>["offers"];
}) {
	return (
		<PageRegion class="slide-editor" label={t("editor.name")} margin={MARGIN}>
			{(scale, region) => (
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
							<SlideView slide={slide()} scale={scale()} editing offers={props.offers} />
							{props.overlay(scale, region)}
						</div>
					)}
				</Show>
			)}
		</PageRegion>
	);
}
