import { createSignal, Index, type JSX, onCleanup, onMount, Show } from "solid-js";
import type { LaidPage, PlacedObject } from "../../../model/layout.ts";
import { points } from "../../../shared/points.ts";
import { CellView } from "./cell-view.tsx";
import { type LineLayer, LineView } from "./line-view.tsx";
import { ObjectView } from "./object-view.tsx";
import "./page-view.css";

/** How far outside the window a page is drawn already, so that scrolling meets no empty ones. */
const DRAWN_AHEAD = "800px";

/** The texts and objects of a page, those behind the text first. */
function PageContent(props: { page: LaidPage; lineLayer: LineLayer }) {
	const isBehind = ({ drawing }: PlacedObject) => drawing.wrapping === "behind";
	const behind = () => props.page.objects.filter(isBehind);
	const others = () => props.page.objects.filter((object) => !isBehind(object));
	return (
		<>
			<Index each={behind()}>
				{(object) => <ObjectView placed={object()} lineLayer={props.lineLayer} />}
			</Index>
			<Index each={props.page.cells}>{(cell) => <CellView cell={cell()} />}</Index>
			<Index each={props.page.lines}>
				{(line) => <LineView placed={line()} layer={props.lineLayer} />}
			</Index>
			<Index each={others()}>
				{(object) => <ObjectView placed={object()} lineLayer={props.lineLayer} />}
			</Index>
		</>
	);
}

/** A page as it prints, drawn while it is in the window or near it, with `children` on top. */
export function PageView(props: {
	page: LaidPage;
	number: number;
	lineLayer: LineLayer;
	children?: JSX.Element;
}) {
	const [isNear, setIsNear] = createSignal(false);
	let sheet: HTMLDivElement | undefined;
	onMount(() => {
		if (sheet === undefined) return;
		const observer = new IntersectionObserver(
			(entries) => setIsNear(entries.at(-1)?.isIntersecting ?? false),
			{ root: sheet.closest("[role='textbox']"), rootMargin: DRAWN_AHEAD },
		);
		observer.observe(sheet);
		onCleanup(() => observer.disconnect());
	});
	return (
		<div
			ref={sheet}
			class="page-view"
			data-page={props.number}
			style={{
				width: points(props.page.width),
				height: points(props.page.height),
				"background-color": props.page.paper.background,
				color: props.page.paper.text,
			}}
		>
			<Show when={isNear()}>
				<PageContent page={props.page} lineLayer={props.lineLayer} />
			</Show>
			{props.children}
		</div>
	);
}
