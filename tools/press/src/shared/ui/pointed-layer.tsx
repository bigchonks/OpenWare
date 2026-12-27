import { type JSX, onCleanup, onMount } from "solid-js";
import { followPointer } from "../follow-pointer.ts";

/** What is drawn on a page for the place that the pointer is at there, which it is told with no button held. */
export function PointedLayer(props: {
	class: string;
	/** Is told each place in CSS pixels from the page's corner, and undefined as the pointer leaves the page. */
	onPoint: (place: { readonly x: number; readonly y: number } | undefined) => void;
	children: JSX.Element;
}) {
	let layer: HTMLDivElement | undefined;
	onMount(() => {
		const page = layer?.closest<HTMLElement>("[data-page]");
		onCleanup(followPointer(page, (place) => props.onPoint(place)));
	});
	return (
		<div ref={layer} class={props.class}>
			{props.children}
		</div>
	);
}
