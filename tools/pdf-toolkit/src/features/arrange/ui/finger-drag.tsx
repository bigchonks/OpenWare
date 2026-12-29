import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { createEffect, createSignal, type JSX, onCleanup, onMount, Show } from "solid-js";
import { type PageItem, pages } from "../../../model/document.ts";
import { scrollStep } from "../logic/scroll-step.ts";
import { type DropSpot, dropAt, spotOn, tileOf } from "../state.ts";
import "./finger-drag.css";

type Session = HeadlessSession<PdfState>;

/** Where the finger is in the window. */
interface Finger {
	x: number;
	y: number;
}

/** The finger that rests on a page or carries one, the page it carries and where that would go. */
const [finger, setFinger] = createSignal<Finger | null>(null);
const [carried, setCarried] = createSignal<PageItem | null>(null);
const [spot, setSpot] = createSignal<DropSpot | null>(null);

function letGo(): void {
	setFinger(null);
	setCarried(null);
	setSpot(null);
}

function press(event: PointerEvent): void {
	letGo();
	const tile = tileOf(event.target);
	if (tile === null) return;
	const touched = event.pointerType === "touch";
	// The browser's own drag would take the finger away from the long press.
	tile.draggable = !touched;
	if (touched && event.isPrimary) setFinger({ x: event.clientX, y: event.clientY });
}

/** Picks up the page under a long press, which arrives as a right-click. */
function pickUp(event: MouseEvent): void {
	const id = tileOf(event.target)?.dataset.pageId;
	if (finger() === null || id === undefined) return;
	event.preventDefault();
	setCarried(pages().find((page) => page.id === id) ?? null);
}

function follow(event: PointerEvent): void {
	if (finger() !== null) setFinger({ x: event.clientX, y: event.clientY });
}

/** Keeps the finger that carries a page from scrolling the pages as well. */
function holdScroll(event: TouchEvent): void {
	if (carried() !== null && event.cancelable) event.preventDefault();
}

/** Where a page dropped by the finger at `x`, `y` would go, or null when no page is under it. */
function spotUnder({ x, y }: Finger): DropSpot | null {
	const tile = tileOf(document.elementFromPoint(x, y));
	return tile === null ? null : spotOn(tile, x);
}

function drop(session: Session): void {
	const at = finger();
	const page = carried();
	letGo();
	if (at === null || page === null) return;
	const target = spotUnder(at);
	if (target !== null) dropAt(page.id, target, session);
}

/** Follows fingers anywhere in the tool until the returned function is called. */
function followFingers(session: Session): () => void {
	const listening = new AbortController();
	const { signal } = listening;
	document.addEventListener("pointerdown", press, { signal });
	document.addEventListener("contextmenu", pickUp, { signal });
	document.addEventListener("pointermove", follow, { signal });
	document.addEventListener("touchmove", holdScroll, { signal, passive: false });
	document.addEventListener("pointerup", () => drop(session), { signal });
	document.addEventListener("pointercancel", letGo, { signal });
	return () => listening.abort();
}

/** On every frame while a page is carried, scrolls the pages when the finger is near an edge and
 * marks where the page would go now. */
function trackSpot(): void {
	if (carried() === null) return;
	const step = () => {
		frame = requestAnimationFrame(step);
		const at = finger();
		if (at === null) return;
		window.scrollBy(0, scrollStep(at.y, window.innerHeight));
		setSpot(spotUnder(at));
	};
	let frame = requestAnimationFrame(step);
	onCleanup(() => cancelAnimationFrame(frame));
}

/** The line at the edge of a page where the carried page would go. */
function DropMark(props: { spot: DropSpot }) {
	return (
		<div
			class="finger-drag__mark"
			style={{
				height: `${props.spot.height}px`,
				translate: `${props.spot.edge - 2}px ${props.spot.top}px`,
			}}
		/>
	);
}

/** Moving pages with a finger: a long press picks a page up, its picture then follows the finger
 * with a mark where it would go, and lifting the finger drops it through `session`. A mouse drags
 * pages with the browser's own drag events instead. */
export function FingerDrag(props: { session: Session; picture: (page: PageItem) => JSX.Element }) {
	onMount(() => onCleanup(followFingers(props.session)));
	createEffect(trackSpot);
	const place = () => `calc(${finger()?.x ?? 0}px - 30%) calc(${finger()?.y ?? 0}px - 65%)`;
	return (
		<Show when={carried()}>
			{(page) => (
				<div aria-hidden="true">
					<Show when={spot()}>{(at) => <DropMark spot={at()} />}</Show>
					<div class="finger-drag__page" style={{ translate: place() }}>
						{props.picture(page())}
					</div>
				</div>
			)}
		</Show>
	);
}
