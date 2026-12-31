import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Star } from "lucide-solid";
import { type Component, createSignal, For, Show } from "solid-js";
import { clickMode } from "../../../model/click-mode.ts";
import { collapsedSections } from "../../../model/collapsed-sections.ts";
import {
	currentPosition,
	currentSlide,
	isSelected,
	presentation,
	type SelectMode,
	sections,
	slideName,
	slides,
} from "../../../model/document.ts";
import { followSlide } from "../../../model/follow-slide.ts";
import { keepInView } from "../../../model/keep-in-view.ts";
import { isUprightPhone } from "../../../model/phone-layout.ts";
import type { DrawnSlide } from "../../../model/presentation.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { watchSize } from "../../../model/watch-size.ts";
import { pageScale, setRoom } from "../../../model/zoom.ts";
import { sectionHeaders } from "../../../shared/section-headers.ts";
import { SlideList } from "../../../shared/ui/slide-list.tsx";
import { t } from "../../../text.ts";
import { SlideView } from "./slide-view.tsx";
import "./thumbnail-pane.css";

/** What a thumbnail keeps free beside its picture, in pixels: its padding, its number and its gap. */
const AROUND_PICTURE = 60;
/** The padding of the Slide Sorter and that of a thumbnail, on both sides together, in pixels. */
const SORTER_PADDING = 32;
const THUMBNAIL_PADDING = 16;

/** How wide a picture is in the row of thumbnails on a phone held upright, in pixels. */
const ROW_PICTURE = 80;

/** Selects the current slide's option. */
const CURRENT = "[role='option'][tabindex='0']";

function slideClickMode(event: MouseEvent): SelectMode {
	return event.shiftKey ? "range" : clickMode(event);
}

/** What the pane shows, in order: the slides by their paths, and before those of each section its id. A collapsed section's slides are left out. */
function shownItems(): string[] {
	const paths = slides().map(({ path }) => path);
	if (sections().length === 0) return paths;
	return sections().flatMap(({ id, slides: positions }) => {
		const shown = collapsedSections().has(id) ? [] : positions;
		return [id, ...shown.flatMap((position) => paths[position - 1] ?? [])];
	});
}

/** The position of the slide at a path, from 1, or 0 where there is none, as for a section's id. */
function positionOf(path: string): number {
	return slides().findIndex((slide) => slide.path === path) + 1;
}

/** The position a key moves to from the current slide, or undefined for a key that moves nowhere. `columns` is how many slides Up and Down go by, or undefined where slides lie only below each other. */
function keyTarget(key: string, columns: number | undefined): number | undefined {
	const positions = shownItems()
		.map(positionOf)
		.filter((position) => position > 0);
	const last = positions.length - 1;
	const current = Math.max(0, positions.indexOf(currentPosition() ?? 1));
	const row = columns ?? 1;
	const beside: Readonly<Record<string, number>> = {
		ArrowLeft: Math.max(0, current - 1),
		ArrowRight: Math.min(last, current + 1),
	};
	const targets: Readonly<Record<string, number>> = {
		ArrowUp: current >= row ? current - row : current,
		ArrowDown: current + row <= last ? current + row : current,
		Home: 0,
		End: last,
		...(columns === undefined ? {} : beside),
	};
	return positions[targets[key] ?? -1];
}

/** How many slides the fullest row of the Slide Sorter has. */
function columnsOf(list: HTMLElement | undefined): number {
	const options = [...(list?.querySelectorAll("[role='option']") ?? [])];
	const rows = options.map((option) => option.getBoundingClientRect().top);
	return Math.max(1, ...rows.map((row) => rows.filter((top) => top === row).length));
}

/** Puts the focus on the current slide, or on the header of its section while that is collapsed. */
function focusCurrent(list: HTMLElement | undefined): void {
	const position = currentPosition() ?? 1;
	const place = sections().findIndex((section) => section.slides.includes(position));
	const header = sectionHeaders(list)[place];
	(list?.querySelector<HTMLElement>(CURRENT) ?? header)?.focus();
}

/** The pixels per point that make a slide's picture `width` pixels wide. */
function scaleTo(width: number): number {
	const slideWidth = presentation()?.size.width ?? 0;
	return slideWidth === 0 ? 0 : width / slideWidth;
}

/** How wide a picture in the thumbnail pane is, in a pane `width` pixels wide. */
function pictureWidth(width: number): number {
	return isUprightPhone() ? ROW_PICTURE : Math.max(0, width - AROUND_PICTURE);
}

/** How many slides Up and Down go by in the thumbnail pane where its slides lie side by side, as on a phone held upright, or undefined where they lie below each other. */
function paneColumns(): number | undefined {
	return isUprightPhone() ? 1 : undefined;
}

/** Tells the model the room that the Slide Sorter has for one picture, which the zoom that fits follows. */
function noteSorterRoom({ clientWidth, clientHeight }: HTMLElement): void {
	setRoom({
		width: clientWidth - SORTER_PADDING - AROUND_PICTURE,
		height: clientHeight - SORTER_PADDING - THUMBNAIL_PADDING,
	});
}

/** Whether a slide has a transition or an animation, which a star tells. */
function isAnimated({ transition, effects }: DrawnSlide): boolean {
	return transition.effect !== null || effects.length > 0;
}

/** A slide's picture, which a click selects, and from which keys move to another. */
function Thumbnail(props: {
	slide: DrawnSlide;
	position: number;
	scale: number;
	/** How many slides a row of the Slide Sorter has, or one on a phone, whose thumbnails lie side by side; undefined in the thumbnail pane. */
	columns: () => number | undefined;
	/** Draws who else is on the slide. */
	marks: Component<{ slide: string }>;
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
				aria-posinset={props.position}
				aria-setsize={slides().length}
				draggable={true}
				tabIndex={props.slide.path === currentSlide()?.path ? 0 : -1}
				onClick={(event) => props.onSelect(props.position, slideClickMode(event))}
				onDblClick={() => props.onOpen?.(props.position)}
				onKeyDown={onKeyDown}
			/>
			<SlideView slide={props.slide} scale={props.scale} />
			<props.marks slide={props.slide.path} />
			<Show when={isAnimated(props.slide)}>
				<Star class="thumbnail-pane__star" size={16} strokeWidth={1.5} aria-hidden="true" />
			</Show>
		</div>
	);
}

/**
 * The slides' pictures in order, with a header drawn by `sectionHeader` before those of each section. A click selects one, with Ctrl or Shift more; the arrow keys, Home
 * and End move between them. As the Slide Sorter it lays them out in rows, and a double-click or
 * Enter shows one in Normal view. `ref` is given the listbox, which passes the focus on to the current slide.
 */
export function ThumbnailPane(props: {
	session: HeadlessSession;
	isSorter: boolean;
	sectionHeader: Component<{ session: Session; id: string }>;
	/** Draws who else is on the slide whose part is at `slide`. */
	marks: Component<{ slide: string }>;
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
	const scale = () => (props.isSorter ? pageScale() : scaleTo(pictureWidth(width())));
	const columns = () => (props.isSorter ? columnsOf(list) : paneColumns());

	watchSize(
		() => list,
		(element) => {
			setWidth(element.clientWidth);
			if (props.isSorter) noteSorterRoom(element);
		},
	);
	keepInView(() => list, CURRENT, [currentPosition, scale]);

	return (
		<SlideList
			ref={(element) => {
				list = element;
				props.ref(element);
			}}
			class={props.isSorter ? "thumbnail-pane--sorter" : ""}
			aria-label={props.isSorter ? t("view.slide-sorter") : t("slides.name")}
			aria-multiselectable="true"
			tabindex="-1"
			onFocus={() => focusCurrent(list)}
		>
			<For each={shownItems()}>
				{(item) => (
					<Show
						when={followSlide(item)()}
						fallback={<props.sectionHeader session={props.session} id={item} />}
					>
						{(slide) => (
							<Thumbnail
								slide={slide()}
								position={positionOf(item)}
								scale={scale()}
								columns={columns}
								marks={props.marks}
								onSelect={select}
								onOpen={props.isSorter ? open : undefined}
							/>
						)}
					</Show>
				)}
			</For>
		</SlideList>
	);
}
