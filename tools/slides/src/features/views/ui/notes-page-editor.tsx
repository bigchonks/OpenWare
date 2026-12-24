import { type Component, type JSX, Show } from "solid-js";
import { currentPosition, currentSlide, presentation, slideName } from "../../../model/document.ts";
import { type NotesPage, notesBody } from "../../../model/notes-page.ts";
import type { DrawnSlide, SlideDrawing } from "../../../model/presentation.ts";
import { objectPlace } from "../../../shared/object-place.ts";
import { FittedRegion } from "../../../shared/ui/fitted-region.tsx";
import { t } from "../../../text.ts";
import "./notes-page-editor.css";

/** The room left free on each side of the page, in pixels. */
const MARGIN = 24;

interface Size {
	readonly width: number;
	readonly height: number;
}

type SlideView = Component<{ slide: SlideDrawing; scale: number; size?: Size }>;

/** A notes page without its slide image and its notes, which are drawn over it. */
function pageDrawing(page: NotesPage): SlideDrawing {
	const drawn = ["sldImg", "body"];
	return {
		...page,
		objects: page.objects.filter(({ placeholder }) => !drawn.includes(placeholder ?? "")),
	};
}

/** The picture of a slide on its notes page, as wide as the frame that the notes master gives it. */
function SlideImage(props: { slide: DrawnSlide; page: NotesPage; slideView: SlideView }) {
	const width = () => presentation()?.size.width || 1;
	return (
		<Show when={props.page.objects.find(({ placeholder }) => placeholder === "sldImg")}>
			{(frame) => (
				<div
					class="notes-page-editor__image"
					role="img"
					aria-label={slideName(props.slide, currentPosition() ?? 0)}
					style={objectPlace(frame())}
				>
					<props.slideView slide={props.slide} scale={frame().width / width()} />
				</div>
			)}
		</Show>
	);
}

/** The current slide's notes page, as large as fits the space. `slideView` draws slides, and `notes` the text of its notes, at one pixel per point. */
export function NotesPageEditor(props: { slideView: SlideView; notes: () => JSX.Element }) {
	const size = () => presentation()?.notesSize ?? { width: 0, height: 0 };
	return (
		<FittedRegion class="slide-editor" label={t("editor.name")} page={size()} margin={MARGIN}>
			{(scale) => (
				<Show when={currentSlide()}>
					{(slide) => (
						<Show when={slide().notesPage}>
							{(page) => (
								<div class="slide-editor__slide">
									<props.slideView slide={pageDrawing(page())} scale={scale()} size={size()} />
									<div class="notes-page-editor__page" style={{ transform: `scale(${scale()})` }}>
										<SlideImage slide={slide()} page={page()} slideView={props.slideView} />
										<Show when={notesBody(page())}>
											{(body) => (
												<div class="notes-page-editor__notes" style={objectPlace(body())}>
													{props.notes()}
												</div>
											)}
										</Show>
									</div>
								</div>
							)}
						</Show>
					)}
				</Show>
			)}
		</FittedRegion>
	);
}
