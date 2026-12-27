import { RectangleHorizontal } from "lucide-solid";
import { createEffect, createMemo, createSignal, For, Index, on, Show } from "solid-js";
import { collapsedSlides } from "../../../model/collapsed-slides.ts";
import { currentPosition, currentSlide, slideName, slides } from "../../../model/document.ts";
import { filledTexts, shownTexts, titleOf } from "../../../model/outline-cursor.ts";
import type { DrawnSlide } from "../../../model/presentation.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { plainText } from "../../../model/text.ts";
import { t } from "../../../text.ts";
import { OutlineText } from "./outline-text.tsx";
import { OutlineTyping } from "./outline-typing.tsx";
import "./outline.css";

/** The slide at `path`, or as it was last once it is deleted, until what shows it goes too. */
function followSlide(path: string): () => DrawnSlide | undefined {
	return createMemo<DrawnSlide | undefined>(
		(before) => slides().find((slide) => slide.path === path) ?? before,
	);
}

/** A slide's title and body text beside a button that makes it the current slide. A double click on that collapses or expands it. */
function OutlineSlide(props: { session: Session; slide: DrawnSlide; position: number }) {
	const isCurrent = () => props.slide.path === currentSlide()?.path;
	const isCollapsed = () => collapsedSlides().has(props.slide.path);
	const hasBody = () => filledTexts(props.slide).length > 0;
	const title = () => titleOf(props.slide.objects);
	const isUntitled = () => plainText(title()?.text ?? null) === "";
	const select = ({ detail }: MouseEvent) => {
		runCommand(props.session, "slide.select", { slide: props.position });
		const object = title()?.name;
		// Pressed with the keyboard, it puts the text cursor in the title.
		if (detail === 0 && object !== undefined) runCommand(props.session, "text.edit", { object });
	};
	const toggle = () => {
		runCommand(props.session, `view.outline-${isCollapsed() ? "expand" : "collapse"}`);
	};
	return (
		<li
			class="outline__slide"
			classList={{
				"outline__slide--current": isCurrent(),
				"outline__slide--collapsed": isCollapsed(),
				"outline__slide--untitled": isUntitled(),
			}}
		>
			<button
				type="button"
				class="outline__icon quiet"
				aria-label={slideName(props.slide, props.position)}
				aria-current={isCurrent() ? "true" : undefined}
				aria-expanded={hasBody() ? !isCollapsed() : undefined}
				onClick={select}
				onDblClick={toggle}
			>
				<RectangleHorizontal size={16} strokeWidth={1.5} aria-hidden="true" />
			</button>
			<div class="outline__texts" data-name={slideName(props.slide, props.position)}>
				<Show when={title()}>
					{(object) => <OutlineText object={object()} position={props.position} isTitle />}
				</Show>
				<Index each={shownTexts(props.slide)}>
					{(object) => <OutlineText object={object()} position={props.position} isTitle={false} />}
				</Index>
			</div>
		</li>
	);
}

/** Every slide's title and body text, in the thumbnail pane's place, to read and type in. */
export function Outline(props: { session: Session; ref: (element: HTMLElement) => void }) {
	const [region, setRegion] = createSignal<HTMLElement>();
	createEffect(
		on(currentPosition, () =>
			region()?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" }),
		),
	);
	return (
		<section
			ref={(element) => {
				setRegion(element);
				props.ref(element);
			}}
			class="outline"
			aria-label={t("outline-view.name")}
		>
			<ol class="outline__slides">
				<For each={slides().map(({ path }) => path)}>
					{(path, index) => (
						<Show when={followSlide(path)()}>
							{(slide) => (
								<OutlineSlide session={props.session} slide={slide()} position={index() + 1} />
							)}
						</Show>
					)}
				</For>
			</ol>
			<OutlineTyping session={props.session} region={region()} />
		</section>
	);
}
