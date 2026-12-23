import {
	createEffect,
	createMemo,
	createSignal,
	Index,
	type JSX,
	onCleanup,
	onMount,
} from "solid-js";
import { currentLayout } from "../../../model/state.ts";
import { showFonts } from "../state.ts";
import { PageView } from "./page-view.tsx";
import "./document-pages.css";

/** The size of a point at a zoom of 100 per cent, in CSS pixels. */
const FULL_SIZE = 96 / 72;

/** The room kept beside the pages, in CSS pixels. */
const MARGIN = 32;

/** The pages of the document under one another at full size, or as wide as a narrower window; `layer` draws on top of each. */
export function DocumentPages(props: { layer: (page: number) => JSX.Element }) {
	const [room, setRoom] = createSignal(0);
	const layout = createMemo(currentLayout);
	let area: HTMLDivElement | undefined;
	const point = () => {
		const widest = Math.max(...layout().pages.map((page) => page.width));
		const fitting = room() > 0 ? (room() - MARGIN) / widest : FULL_SIZE;
		return Math.max(0.25, Math.min(FULL_SIZE, fitting));
	};
	createEffect(showFonts);
	onMount(() => {
		if (area === undefined) return;
		const observer = new ResizeObserver(([entry]) => setRoom(entry?.contentRect.width ?? 0));
		observer.observe(area);
		onCleanup(() => observer.disconnect());
	});
	return (
		<div ref={area} class="document-pages" style={{ "--press-point": `${point()}px` }}>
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
