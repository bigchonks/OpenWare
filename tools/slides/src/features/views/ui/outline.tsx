import { RectangleHorizontal } from "lucide-solid";
import { createEffect, For, on } from "solid-js";
import { currentPosition, currentSlide, slideName, slides } from "../../../model/document.ts";
import { outlineLines } from "../../../model/outline-lines.ts";
import type { DrawnSlide } from "../../../model/presentation.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { t } from "../../../text.ts";
import "./outline.css";

/** A slide in the Outline: its title, which makes it the current one, with its body text below. */
function OutlineSlide(props: { slide: DrawnSlide; position: number; onSelect: () => void }) {
	const isCurrent = () => props.slide.path === currentSlide()?.path;
	return (
		<li class="outline__slide" classList={{ "outline__slide--current": isCurrent() }}>
			<button
				type="button"
				class="outline__title quiet"
				aria-current={isCurrent() ? "true" : undefined}
				onClick={() => props.onSelect()}
			>
				<RectangleHorizontal size={16} strokeWidth={1.5} aria-hidden="true" />
				{slideName(props.slide, props.position)}
			</button>
			<For each={outlineLines(props.slide.objects)}>
				{(line) => (
					<p class="outline__line" style={{ "--level": line.level }}>
						{line.text.replaceAll("\v", " ")}
					</p>
				)}
			</For>
		</li>
	);
}

/** Every slide's title and body text, in the thumbnail pane's place. A click makes a slide the current one. */
export function Outline(props: { session: Session }) {
	let list: HTMLOListElement | undefined;
	createEffect(
		on(currentPosition, () =>
			list?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" }),
		),
	);
	return (
		<section class="outline" aria-label={t("outline-view.name")}>
			<ol ref={list} class="outline__slides">
				<For each={slides()}>
					{(slide, index) => (
						<OutlineSlide
							slide={slide}
							position={index() + 1}
							onSelect={() => runCommand(props.session, "slide.select", { slide: index() + 1 })}
						/>
					)}
				</For>
			</ol>
		</section>
	);
}
