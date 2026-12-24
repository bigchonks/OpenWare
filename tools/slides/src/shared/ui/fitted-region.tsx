import { createSignal, type JSX, onCleanup, onMount } from "solid-js";
import { fitScale } from "../fit-scale.ts";

interface Size {
	readonly width: number;
	readonly height: number;
}

/**
 * A part of the workspace that shows a page as large as fits it, with `margin` pixels free on each
 * side. `children` draws the page at a scale, in pixels per point, given the part's own element.
 */
export function FittedRegion(props: {
	class: string;
	label: string;
	/** The page's size in points. */
	page: Size;
	margin: number;
	children: (scale: () => number, region: () => HTMLElement | undefined) => JSX.Element;
}) {
	const [space, setSpace] = createSignal<Size>({ width: 0, height: 0 });
	const [region, setRegion] = createSignal<HTMLElement>();
	const scale = () => fitScale(props.page, space());

	onMount(() => {
		const measure = () => {
			const width = (region()?.clientWidth ?? 0) - 2 * props.margin;
			setSpace({ width, height: (region()?.clientHeight ?? 0) - 2 * props.margin });
		};
		const observer = new ResizeObserver(measure);
		const element = region();
		if (element !== undefined) observer.observe(element);
		onCleanup(() => observer.disconnect());
	});

	return (
		<section ref={setRegion} class={props.class} aria-label={props.label} tabindex="0">
			{props.children(scale, region)}
		</section>
	);
}
