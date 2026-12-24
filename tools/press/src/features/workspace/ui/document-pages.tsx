import { createEffect, createMemo, Index, type JSX, onCleanup, onMount } from "solid-js";
import { pointSize, setPageRoom } from "../../../model/page-scale.ts";
import { currentLayout } from "../../../model/state.ts";
import { showFonts } from "../state.ts";
import type { EditedHeader } from "./edited-region.tsx";
import type { LineLayer } from "./line-view.tsx";
import { PageView } from "./page-view.tsx";
import "./document-pages.css";

/** The pages of the document under one another at full size, or as wide as a narrower window; `layer` draws on top of each, and `lineLayer` on top of each line of text. */
export function DocumentPages(props: {
	layer: (page: number) => JSX.Element;
	lineLayer: LineLayer;
	/** The header or footer that is edited, or undefined while the body is. */
	edited: EditedHeader | undefined;
}) {
	const layout = createMemo(currentLayout);
	let area: HTMLDivElement | undefined;
	createEffect(showFonts);
	onMount(() => {
		if (area === undefined) return;
		const observer = new ResizeObserver(([entry]) => setPageRoom(entry?.contentRect.width ?? 0));
		observer.observe(area);
		onCleanup(() => observer.disconnect());
	});
	return (
		<div ref={area} class="document-pages" style={{ "--press-point": `${pointSize()}px` }}>
			<Index each={layout().pages}>
				{(page, index) => (
					<PageView page={page()} number={index} lineLayer={props.lineLayer} edited={props.edited}>
						{props.layer(index)}
					</PageView>
				)}
			</Index>
		</div>
	);
}
