import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createSignal, For, on } from "solid-js";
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
import { runCommand } from "../../../model/session.ts";
import { watchSize } from "../../../model/watch-size.ts";
import { pageScale, setRoom } from "../../../model/zoom.ts";
import { t } from "../../../text.ts";
import { SlideView } from "./slide-view.tsx";
import "./thumbnail-pane.css";

/** What a thumbnail keeps free beside its picture, in pixels: its padding, its number and its gap. */
const AROUND_PICTURE = 60;
/** The padding of the Slide Sorter and that of a thumbnail, on both sides together, in pixels. */
const SORTER_PADDING = 32;
const THUMBNAIL_PADDING = 16;

function clickMode(event: MouseEvent): SelectMode {
	if (event.shiftKey) return "range";
	return event.ctrlKey || event.metaKey ? "toggle" : "single";
}

/** The position a key moves to from the current slide, or undefined for a key that moves nowhere. `columns` is how many slides a row of the Slide Sorter has. */
function keyTarget(key: string, columns: number | undefined): number | undefined {
	const count = slides().length;
	const current = currentPosition() ?? 1;
	const row = columns ?? 1;
	const beside: Readonly<Record<string, number>> = {
		ArrowLeft: Math.max(1, current - 1),
		ArrowRight: Math.min(count, current + 1),
	};
	const targets: Readonly<Record<string, number>> = {
		ArrowUp: current > row ? current - row : current,
		ArrowDown: current + row <= count ? current + row : current,
		Home: 1,
		End: count,
		...(columns === undefined ? {} : beside),
	};
	return targets[key];
}

/** How many slides the first row of the Slide Sorter has. */
function columnsOf(list: HTMLElement | undefined): number {
	const rows = [...(list?.children ?? [])].map((slide) => slide.getBoundingClientRect().top);
	return Math.max(1, rows.filter((top) => top === rows[0]).length);
}

/** The pixels per point that make a slide's picture `width` pixels wide. */
function scaleTo(width: number): number {
	const slideWidth = presentation()?.size.width ?? 0;
	return slideWidth === 0 ? 0 : width / slideWidth;
}

/** Tells the model the room that the Slide Sorter has for one picture, which the zoom that fits follows. */
function noteSorterRoom({ clientWidth, clientHeight }: HTMLElement): void {
	setRoom({
		width: clientWidth - SORTER_PADDING - AROUND_PICTURE,
		height: clientHeight - SORTER_PADDING - THUMBNAIL_PADDING,
	});
}

/** A slide's picture, which a click selects, and from which keys move to another. */
function Thumbnail(props: {
	slide: DrawnSlide;
	position: number;
	scale: number;
	/** How many slides a row of the Slide Sorter has; undefined in the thumbnail pane. */
	columns: () => number | undefined;
	onSelect: (position: number, mode: SelectMode) => void;
	/** Shows a slide in Normal view, from the Slide Sorter. */
	onOpen?: ((position: number) => void) | undefined;
}) {
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.ctrlKey || event.metaKey) return;
		if (event.key === "Enter") props.onOpen?.(props.position);
		const target = keyTarget(event.key, props.columns());
		if (target === undefined) return;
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
				draggable={props.onOpen === undefined}
				tabIndex={props.slide.path === currentSlide()?.path ? 0 : -1}
				onClick={(event) => props.onSelect(props.position, clickMode(event))}
				onDblClick={() => props.onOpen?.(props.position)}
				onKeyDown={onKeyDown}
			/>
			<SlideView slide={props.slide} scale={props.scale} />
		</div>
	);
}

/**
 * The slides' pictures in order. A click selects one, with Ctrl or Shift more; the arrow keys, Home
 * and End move between them. As the Slide Sorter it lays them out in rows, and a double-click or
 * Enter shows one in Normal view. `ref` is given the listbox, which passes the focus on to the current slide.
 */
export function ThumbnailPane(props: {
	session: HeadlessSession;
	isSorter: boolean;
	ref: (list: HTMLDivElement) => void;
}) {
	const [width, setWidth] = createSignal(0);
	let list: HTMLDivElement | undefined;

	const select = (slide: number, mode: SelectMode) =>
		void props.session.run("slide.select", { slide, mode });
	const open = (slide: number) => {
		runCommand(props.session, "slide.select", { slide });
		runCommand(props.session, "view.normal");
	};
	const focusCurrent = () => list?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
	const scale = () =>
		props.isSorter ? pageScale() : scaleTo(Math.max(0, width() - AROUND_PICTURE));

	watchSize(
		() => list,
		(element) => {
			setWidth(element.clientWidth);
			if (props.isSorter) noteSorterRoom(element);
		},
	);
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
			classList={{ "thumbnail-pane--sorter": props.isSorter }}
			role="listbox"
			aria-label={props.isSorter ? t("view.slide-sorter") : t("slides.name")}
			aria-multiselectable="true"
			tabindex="-1"
			onFocus={focusCurrent}
		>
			<For each={slides()}>
				{(slide, index) => (
					<Thumbnail
						slide={slide}
						position={index() + 1}
						scale={scale()}
						columns={() => (props.isSorter ? columnsOf(list) : undefined)}
						onSelect={select}
						onOpen={props.isSorter ? open : undefined}
					/>
				)}
			</For>
		</div>
	);
}
