import type { PressPlace } from "@openware/tool-sdk/headless";
import {
	createComputed,
	createEffect,
	createMemo,
	Index,
	type JSX,
	on,
	onCleanup,
	onMount,
	Show,
} from "solid-js";
import { carryPlace } from "../../../model/carry-selection.ts";
import { openings } from "../../../model/document.ts";
import { placeAtPoint } from "../../../model/hit-test.ts";
import type { Layout } from "../../../model/layout.ts";
import { lineAt } from "../../../model/movement.ts";
import { hidesMargins } from "../../../model/page-crop.ts";
import { pageGrid, pagesAcross } from "../../../model/page-scale.ts";
import { RULER_WIDTH, verticalRulerShown } from "../../../model/rulers.ts";
import { pageLayout, readingPaper } from "../../../model/shown-layout.ts";
import {
	setScrolledAcross,
	setScrolledDown,
	setWindowRoom,
	shownZoom,
} from "../../../model/shown-zoom.ts";
import { changesTaken } from "../../../model/taking-in.ts";
import { view } from "../../../model/view.ts";
import { showFonts } from "../state.ts";
import type { EditedHeader } from "./edited-region.tsx";
import type { LineLayer } from "./line-view.tsx";
import { PageView } from "./page-view.tsx";
import "./document-pages.css";

/** What scrolls the pages in `area`. */
function scrollerOf(area: HTMLElement): Element {
	return area.closest("[role='textbox']") ?? area;
}

/** The widest that what stands beside the pages is, in CSS pixels, and the most of the window it takes. */
const BESIDE_WIDTH = 288;
const BESIDE_SHARE = 0.45;

/** The width of what stands beside the pages in a window. */
function besideWidth(scroller: Element): number {
	return Math.min(BESIDE_WIDTH, scroller.clientWidth * BESIDE_SHARE);
}

/** Keeps the room that the window leaves the pages, and how far they are scrolled, up to date. */
function followWindow(area: HTMLElement, hasBeside: () => boolean): void {
	const scroller = scrollerOf(area);
	const measure = () => {
		const beside = hasBeside() ? besideWidth(scroller) : 0;
		const ruler = verticalRulerShown() ? RULER_WIDTH : 0;
		const taken = beside + 2 * ruler;
		area.style.setProperty("--document-pages-beside", `${beside}px`);
		area.style.setProperty("--document-pages-ruler", `${ruler}px`);
		setWindowRoom({ width: scroller.clientWidth - taken, height: scroller.clientHeight });
	};
	const observer = new ResizeObserver(measure);
	createEffect(measure);
	const followScrolling = () => {
		setScrolledAcross(scroller.scrollLeft);
		setScrolledDown(scroller.scrollTop);
	};
	observer.observe(scroller);
	scroller.addEventListener("scroll", followScrolling, { passive: true });
	onCleanup(() => {
		observer.disconnect();
		scroller.removeEventListener("scroll", followScrolling);
		setScrolledAcross(0);
		setScrolledDown(0);
	});
}

/** The point of a page at the top of the window, in its middle across, as shares of the page's size. */
interface TopPoint {
	readonly page: string;
	readonly across: number;
	readonly down: number;
	/** The room between the top of the window and that of the page below it, which no zoom changes. */
	readonly above: number;
}

/** Names the document and the view that show, whose pages keep their place while only the zoom changes. */
function shownPages(): string {
	return `${openings()} ${view()}`;
}

/** The point of the window that a zoom leaves where it is, in the browser's pixels. */
function fixedPoint(scroller: Element): { readonly x: number; readonly y: number } {
	const { left, top } = scroller.getBoundingClientRect();
	return { x: left + scroller.clientWidth / 2, y: top };
}

function topPoint(area: HTMLElement): TopPoint | undefined {
	const { x, y } = fixedPoint(scrollerOf(area));
	for (const sheet of area.querySelectorAll<HTMLElement>("[data-page]")) {
		const { left, top, bottom, width, height } = sheet.getBoundingClientRect();
		if (bottom <= y) continue;
		const page = sheet.dataset.page ?? "";
		const [down, above] = [Math.max(0, y - top) / height, Math.max(0, top - y)];
		return { page, across: (x - left) / width, down, above };
	}
	return undefined;
}

/** Scrolls a point back to the place in the window that it had. */
function scrollBack(area: HTMLElement, { page, across, down, above }: TopPoint): void {
	const sheet = area.querySelector(`[data-page="${page}"]`)?.getBoundingClientRect();
	if (sheet === undefined) return;
	const scroller = scrollerOf(area);
	const { x, y } = fixedPoint(scroller);
	const top = sheet.top + down * sheet.height - above;
	scroller.scrollBy(sheet.left + across * sheet.width - x, top - y);
}

/** Keeps the text at the top of the window there as the zoom changes. */
function keepPlace(area: () => HTMLElement | undefined): void {
	const zoom = createMemo(() => JSON.stringify(pageGrid()));
	const shown = createMemo(shownPages);
	let before: TopPoint | undefined;
	let shownBefore = shown();
	// This runs before the pages are drawn at the new size, and the effect after that.
	createComputed(
		on([zoom, shown], ([, now]) => {
			const element = area();
			const stays = element !== undefined && now === shownBefore;
			before = stays ? topPoint(element) : undefined;
			shownBefore = now;
		}),
	);
	createEffect(
		on(zoom, () => {
			const element = area();
			if (element !== undefined && before !== undefined) scrollBack(element, before);
		}),
	);
}

/** A line of the text, and how far below the top of the window it is, in the browser's pixels. */
interface LineInView {
	readonly place: PressPlace;
	readonly below: number;
}

/** Where a line of a layout is in the browser's window, or undefined where its page is not drawn. */
function lineTop(area: HTMLElement, layout: Layout, place: PressPlace): number | undefined {
	const line = lineAt(layout, place);
	const laid = layout.pages[line?.page ?? -1];
	const sheet = area.querySelector(`[data-page="${line?.page}"]`)?.getBoundingClientRect();
	if (line === undefined || laid === undefined || sheet === undefined) return undefined;
	return sheet.top + (line.top / laid.height) * sheet.height;
}

/** The line of the text nearest to the top of the window. */
function lineInView(area: HTMLElement, layout: Layout): LineInView | undefined {
	const top = topPoint(area);
	const page = Number(top?.page);
	const laid = layout.pages[page];
	if (top === undefined || laid === undefined) return undefined;
	const point = { page, x: top.across * laid.width, y: top.down * laid.height };
	const place = placeAtPoint(layout, point, "body");
	const drawn = place && lineTop(area, layout, place);
	if (place === undefined || drawn === undefined) return undefined;
	return { place, below: drawn - fixedPoint(scrollerOf(area)).y };
}

/** Keeps the text in the window there as other people change what is before it. */
function keepText(area: () => HTMLElement | undefined, layout: () => Layout): void {
	let drawn = layout();
	let before: { readonly layout: Layout; readonly line: LineInView | undefined } | undefined;
	// This runs before the pages are drawn anew, and the effect after that.
	createComputed(
		on(
			changesTaken,
			() => {
				const element = area();
				const line = element && lineInView(element, drawn);
				before = { layout: drawn, line };
			},
			{ defer: true },
		),
	);
	createEffect(() => {
		drawn = layout();
		const element = area();
		const last = before;
		before = undefined;
		if (element === undefined || last?.line === undefined) return;
		const { place, below } = last.line;
		const now = carryPlace(last.layout.document, drawn.document, place);
		const scroller = scrollerOf(element);
		const top = lineTop(element, drawn, now);
		if (top !== undefined) scroller.scrollBy(0, top - fixedPoint(scroller).y - below);
	});
}

/**
 * The document as the view that is shown lays it out: its pages at the zoom, under one another or
 * as many beside each other as that asks for, or one that fills the window. `layer` draws on top of each, and
 * `lineLayer` on top of each line of text.
 */
export function DocumentPages(props: {
	layer: (page: number) => JSX.Element;
	lineLayer: LineLayer;
	/** The header or footer that is edited, or undefined while the body is. */
	edited: EditedHeader | undefined;
	/** The only page that shows, by its place from 0, or undefined for all of them. */
	only: number | undefined;
	/** What stands in a column of its own right of the pages, if anything does. */
	beside: (() => JSX.Element) | undefined;
}) {
	const layout = createMemo(pageLayout);
	const first = createMemo(() => props.only ?? 0);
	const pages = createMemo(() => {
		const { pages: all } = layout();
		return props.only === undefined ? all : all.slice(props.only, props.only + 1);
	});
	let area: HTMLDivElement | undefined;
	createEffect(showFonts);
	keepPlace(() => area);
	keepText(() => area, layout);
	onMount(() => area !== undefined && followWindow(area, () => props.beside !== undefined));
	return (
		<div
			ref={area}
			class="document-pages"
			classList={{
				"document-pages--filled": layout().frame !== undefined,
				"document-pages--joined": hidesMargins(),
				"document-pages--fitted": layout().frame === undefined && shownZoom().fit !== "none",
			}}
			style={pageGrid()}
		>
			<Index each={pages()}>
				{(page, index) => (
					<PageView
						page={page()}
						number={first() + index}
						isEndless={layout().frame?.isEndless ?? false}
						lineLayer={props.lineLayer}
						edited={props.edited}
						paper={readingPaper()}
					>
						{props.layer(first() + index)}
					</PageView>
				)}
			</Index>
			<Show when={props.beside}>
				{(beside) => (
					<div class="document-pages__beside" style={{ "grid-column": pagesAcross() + 1 }}>
						{beside()()}
					</div>
				)}
			</Show>
		</div>
	);
}
