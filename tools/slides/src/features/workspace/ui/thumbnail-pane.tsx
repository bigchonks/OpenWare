import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createSignal, For, on, onCleanup, onMount } from "solid-js";
import {
	currentPosition,
	currentSlide,
	isSelected,
	presentation,
	type SelectMode,
	slideName,
	slides,
} from "../../../model/document.ts";
import type { DrawnSlide } from "../../../model/presentation.ts";
import { t } from "../../../text.ts";
import { SlideView } from "./slide-view.tsx";
import "./thumbnail-pane.css";

/** What a thumbnail keeps free around its picture, in pixels: its padding, its number and its gap. */
const AROUND_PICTURE = 60;

function clickMode(event: MouseEvent): SelectMode {
	if (event.shiftKey) return "range";
	return event.ctrlKey || event.metaKey ? "toggle" : "single";
}

/** The position a key moves to from the current slide, or undefined for a key that moves nowhere. */
function keyTarget(key: string): number | undefined {
	const count = slides().length;
	const current = currentPosition() ?? 1;
	const targets: Readonly<Record<string, number>> = {
		ArrowUp: Math.max(1, current - 1),
		ArrowDown: Math.min(count, current + 1),
		Home: 1,
		End: count,
	};
	return targets[key];
}

/** A slide's picture, which a click selects, and from which keys move to another. */
function Thumbnail(props: {
	slide: DrawnSlide;
	position: number;
	scale: number;
	onSelect: (position: number, mode: SelectMode) => void;
}) {
	const onKeyDown = (event: KeyboardEvent) => {
		const target = keyTarget(event.key);
		if (target === undefined || event.ctrlKey || event.metaKey) return;
		event.preventDefault();
		props.onSelect(target, event.shiftKey ? "range" : "single");
	};
	// The picture lies over its option, not in it, as the texts it draws are no part of the option's name.
	return (
		<div
			class="thumbnail-pane__slide"
			classList={{ "thumbnail-pane__slide--hidden": props.slide.hidden }}
			role="none"
		>
			<div
				class="thumbnail-pane__option"
				role="option"
				aria-label={slideName(props.slide, props.position)}
				aria-selected={isSelected(props.slide)}
				draggable="true"
				tabIndex={props.slide.path === currentSlide()?.path ? 0 : -1}
				onClick={(event) => props.onSelect(props.position, clickMode(event))}
				onKeyDown={onKeyDown}
			/>
			<SlideView slide={props.slide} scale={props.scale} />
		</div>
	);
}

/**
 * The slides' pictures in order. A click selects one, with Ctrl or Shift more; the arrow keys, Home
 * and End move between them. `ref` is given the listbox, which passes the focus on to the current slide.
 */
export function ThumbnailPane(props: {
	session: HeadlessSession;
	ref: (list: HTMLDivElement) => void;
}) {
	const [width, setWidth] = createSignal(0);
	let list: HTMLDivElement | undefined;

	const select = (slide: number, mode: SelectMode) =>
		void props.session.run("slide.select", { slide, mode });
	const focusCurrent = () => list?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
	const scale = () => {
		const slideWidth = presentation()?.size.width ?? 0;
		return slideWidth === 0 ? 0 : Math.max(0, width() - AROUND_PICTURE) / slideWidth;
	};

	onMount(() => {
		const observer = new ResizeObserver(() => setWidth(list?.clientWidth ?? 0));
		if (list !== undefined) observer.observe(list);
		onCleanup(() => observer.disconnect());
	});
	// Keeps the current slide in view, and the focus on it while the pane has the focus.
	createEffect(
		on([currentPosition, scale], () => {
			const current = list?.querySelector<HTMLElement>('[tabindex="0"]');
			current?.scrollIntoView({ block: "nearest" });
			if (list?.contains(document.activeElement)) current?.focus();
		}),
	);

	return (
		<div
			ref={(element) => {
				list = element;
				props.ref(element);
			}}
			class="thumbnail-pane"
			role="listbox"
			aria-label={t("slides.name")}
			aria-multiselectable="true"
			tabindex="-1"
			onFocus={focusCurrent}
		>
			<For each={slides()}>
				{(slide, index) => (
					<Thumbnail slide={slide} position={index() + 1} scale={scale()} onSelect={select} />
				)}
			</For>
		</div>
	);
}
