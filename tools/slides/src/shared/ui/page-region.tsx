import { createEffect, createSignal, type JSX, on } from "solid-js";
import { watchSize } from "../../model/watch-size.ts";
import { currentZoom, pageScale, setRoom } from "../../model/zoom.ts";
import "./page-region.css";

/** The part of a scrolled length that lies in the middle of what shows of it, from 0 to 1. */
function middleOf(start: number, shown: number, whole: number): number {
	return whole === 0 ? 0.5 : (start + shown / 2) / whole;
}

/**
 * A part of the workspace that shows a page at the zoom of its view, with at least `margin` pixels
 * free on each side. It tells the model the room it has, which the zoom that fits follows, and keeps
 * the same place in its middle as the zoom changes. `children` draws the page at a scale, in pixels
 * per point, given the part's own element.
 */
export function PageRegion(props: {
	class: string;
	label: string;
	margin: number;
	children: (scale: () => number, region: () => HTMLElement | undefined) => JSX.Element;
}) {
	const [region, setRegion] = createSignal<HTMLElement>();
	let middle = { x: 0.5, y: 0.5 };

	const measure = ({ offsetWidth, offsetHeight }: HTMLElement) => {
		// With the room that scroll bars take, as a page that fits needs none.
		setRoom({ width: offsetWidth - 2 * props.margin, height: offsetHeight - 2 * props.margin });
	};
	const noteMiddle = (element: HTMLElement) => {
		middle = {
			x: middleOf(element.scrollLeft, element.clientWidth, element.scrollWidth),
			y: middleOf(element.scrollTop, element.clientHeight, element.scrollHeight),
		};
	};
	const showMiddle = () => {
		const element = region();
		if (element === undefined) return;
		const { x, y } = middle;
		element.scrollLeft = x * element.scrollWidth - element.clientWidth / 2;
		element.scrollTop = y * element.scrollHeight - element.clientHeight / 2;
	};

	watchSize(region, measure);
	createEffect(on(pageScale, showMiddle, { defer: true }));

	return (
		<section
			ref={setRegion}
			class={`page-region ${props.class}`}
			classList={{ "page-region--zoomed": !currentZoom().fit }}
			style={{ padding: `${props.margin}px` }}
			aria-label={props.label}
			tabindex="0"
			onScroll={(event) => noteMiddle(event.currentTarget)}
		>
			{props.children(pageScale, region)}
		</section>
	);
}
