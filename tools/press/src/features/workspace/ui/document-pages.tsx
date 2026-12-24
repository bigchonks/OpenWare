import { createEffect, createMemo, Index, type JSX, onCleanup, onMount } from "solid-js";
import { pointSize } from "../../../model/page-scale.ts";
import { readingPaper, setWindowRoom, shownLayout } from "../../../model/shown-layout.ts";
import { showFonts } from "../state.ts";
import type { EditedHeader } from "./edited-region.tsx";
import type { LineLayer } from "./line-view.tsx";
import { PageView } from "./page-view.tsx";
import "./document-pages.css";

/** Keeps the room that the window leaves the pages in `area` up to date: as wide as they may be, and as high as what scrolls them. */
function followRoom(area: HTMLElement): void {
	const scroller = area.closest("[role='textbox']") ?? area;
	const observer = new ResizeObserver(() =>
		setWindowRoom({ width: area.clientWidth, height: scroller.clientHeight }),
	);
	observer.observe(area);
	observer.observe(scroller);
	onCleanup(() => observer.disconnect());
}

/**
 * The document as the view that is shown lays it out: its pages under one another, at full size or
 * as wide as a narrower window, or one that fills the window. `layer` draws on top of each, and
 * `lineLayer` on top of each line of text.
 */
export function DocumentPages(props: {
	layer: (page: number) => JSX.Element;
	lineLayer: LineLayer;
	/** The header or footer that is edited, or undefined while the body is. */
	edited: EditedHeader | undefined;
	/** The only page that shows, by its place from 0, or undefined for all of them. */
	only: number | undefined;
}) {
	const layout = createMemo(shownLayout);
	const first = createMemo(() => props.only ?? 0);
	const pages = createMemo(() => {
		const { pages: all } = layout();
		return props.only === undefined ? all : all.slice(props.only, props.only + 1);
	});
	let area: HTMLDivElement | undefined;
	createEffect(showFonts);
	onMount(() => area !== undefined && followRoom(area));
	return (
		<div
			ref={area}
			class="document-pages"
			classList={{ "document-pages--filled": layout().frame !== undefined }}
			style={{ "--press-point": `${pointSize()}px` }}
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
		</div>
	);
}
