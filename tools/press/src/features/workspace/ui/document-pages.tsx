import { createEffect, createMemo, Index, type JSX, onCleanup, onMount } from "solid-js";
import { pointSize, setPageRoom } from "../../../model/page-scale.ts";
import { currentLayout } from "../../../model/state.ts";
import { showFonts } from "../state.ts";
import { PageView } from "./page-view.tsx";
import "./document-pages.css";

/** The pages of the document under one another at full size, or as wide as a narrower window; `layer` draws on top of each. */
export function DocumentPages(props: { layer: (page: number) => JSX.Element }) {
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
					<PageView page={page()} number={index}>
						{props.layer(index)}
					</PageView>
				)}
			</Index>
		</div>
	);
}
