import { createEffect, createSignal, Index, onCleanup, Show } from "solid-js";
import { currentSlide } from "../../../model/document.ts";
import { placeOnSlide } from "../../../model/place-on-slide.ts";
import { objectPlace } from "../../../shared/object-place.ts";
import { rangeIn } from "../../../shared/range-in.ts";
import { type Other, othersHere } from "../state.ts";
import "./others-layer.css";

/** A part of the layer, in pixels from its corner. */
interface Area {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** Where selected text and its text cursor are drawn. */
interface TextAreas {
	readonly text: readonly Area[];
	readonly cursor: Area | undefined;
}

const NO_AREAS: TextAreas = { text: [], cursor: undefined };

function areaIn(layer: Element, { left, top, width, height }: DOMRect): Area {
	const origin = layer.getBoundingClientRect();
	return { left: left - origin.left, top: top - origin.top, width, height };
}

/** The element of the slide editor that shows the text a person edits. */
function textElement(layer: Element, { editing, cell }: Other): Element | null {
	const object = `[data-object="${CSS.escape(editing?.name ?? "")}"]`;
	const place = cell === null ? "" : ` [data-cell="${cell.row} ${cell.column}"]`;
	return layer.parentElement?.querySelector(`${object}${place} .object-text`) ?? null;
}

/** The rectangles of the letters in a range, without those of the elements around them. */
function letterRects(range: Range): DOMRect[] {
	if (range.collapsed) return [];
	const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
	const rects: DOMRect[] = [];
	for (let node: Node | null = walker.currentNode; node !== null; node = walker.nextNode()) {
		if (!(node instanceof Text) || !range.intersectsNode(node)) continue;
		const letters = document.createRange();
		letters.setStart(node, node === range.startContainer ? range.startOffset : 0);
		letters.setEnd(node, node === range.endContainer ? range.endOffset : node.length);
		rects.push(...letters.getClientRects());
	}
	return rects;
}

/** The rectangle of the text cursor at a place in a text. An empty line has the place alone. */
function cursorRect(place: Range): DOMRect {
	const [rect] = place.getClientRects();
	if (rect !== undefined) return rect;
	const { startContainer: node } = place;
	const element = node instanceof Element ? node : node.parentElement;
	return (element?.closest("p") ?? element)?.getBoundingClientRect() ?? new DOMRect();
}

/** Measures where the text that a person edits is on screen. */
function measure(layer: Element | undefined, other: Other): TextAreas {
	const element = layer && textElement(layer, other);
	if (!layer || !element || other.text === null) return NO_AREAS;
	const { start, end, isBackward } = other.text;
	const cursor = isBackward ? start : end;
	return {
		text: letterRects(rangeIn(element, { start, end })).map((rect) => areaIn(layer, rect)),
		cursor: areaIn(layer, cursorRect(rangeIn(element, { start: cursor, end: cursor }))),
	};
}

const styleOf = ({ left, top, width, height }: Area) => ({
	left: `${left}px`,
	top: `${top}px`,
	width: `${width}px`,
	height: `${height}px`,
});

/** The text cursor of a person, with their name for a while each time it moves. */
function OtherCursor(props: { name: string; area: Area }) {
	let name: HTMLSpanElement | undefined;
	createEffect(() => {
		const { left, top } = props.area;
		for (const animation of name?.getAnimations() ?? []) animation.currentTime = 0;
		return [left, top];
	});
	return (
		<span class="other-cursor" style={{ ...styleOf(props.area), width: "0" }}>
			<span ref={name} class="other-name">
				{props.name}
			</span>
		</span>
	);
}

/** What another person has selected on the current slide. */
function OtherOnSlide(props: { other: Other; layer: HTMLElement | undefined; scale: number }) {
	const [areas, setAreas] = createSignal(NO_AREAS);
	const update = () => setAreas(measure(props.layer, props.other));
	createEffect(() => {
		// The text moves with the slide's other content and the zoom too.
		if (currentSlide() !== undefined && props.scale > 0) update();
	});
	document.fonts?.addEventListener("loadingdone", update);
	onCleanup(() => document.fonts?.removeEventListener("loadingdone", update));
	return (
		<div style={{ "--person": props.other.colour }}>
			<Index each={props.other.objects}>
				{(object, index) => (
					<div
						class="other-frame"
						style={objectPlace(placeOnSlide(object()), undefined, props.scale)}
					>
						<Show when={index === 0}>
							<span class="other-name">{props.other.name}</span>
						</Show>
					</div>
				)}
			</Index>
			<Index each={areas().text}>
				{(area) => <span class="other-text" style={styleOf(area())} />}
			</Index>
			<Show when={areas().cursor}>
				{(area) => <OtherCursor name={props.other.name} area={area()} />}
			</Show>
		</div>
	);
}

/** Frames around what the other people have selected on the current slide, and their text cursors, at `scale` pixels per point. */
export function OthersLayer(props: { scale: number }) {
	const [layer, setLayer] = createSignal<HTMLElement>();
	return (
		<div ref={setLayer} class="others-layer" aria-hidden="true">
			<Index each={othersHere()}>
				{(other) => <OtherOnSlide other={other()} layer={layer()} scale={props.scale} />}
			</Index>
		</div>
	);
}
