import type { HeadlessSession } from "@openware/tool-sdk/headless";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	type JSX,
	onCleanup,
	onMount,
	Show,
} from "solid-js";
import { pageGrid, pointSize } from "../../../model/page-scale.ts";
import { stackCards } from "../../../model/stack-cards.ts";
import { cardPlace, draftStart, threadIds, threadWithId } from "../state.ts";
import { CommentBox } from "./comment-box.tsx";
import { ThreadCard } from "./thread-card.tsx";
import "./comment-margin.css";

/** The room between two cards, in CSS pixels. */
const GAP = 8;

/** The inputs in the cards that the document around them would else take for its own. */
const KEPT_EVENTS = ["beforeinput", "copy", "cut", "paste", "compositionend", "drop"];

/** The name of the comment box among the cards, which no w:id is. */
const DRAFT = "";

function stop(event: Event): void {
	event.stopPropagation();
}

/** The distance from the top of `margin` to where a card would stand beside its text, in CSS pixels. */
function wantedTop(margin: HTMLElement, id: string): number {
	const place = cardPlace(id === DRAFT ? null : id);
	const pages = margin.closest(".document-pages");
	const sheet = pages?.querySelector(`[data-page="${place?.page ?? 0}"]`);
	const top = sheet?.getBoundingClientRect().top ?? 0;
	return top - margin.getBoundingClientRect().top + (place?.top ?? 0) * pointSize();
}

/** The cards by their names, whose places are worked out anew as the height of one changes. */
class CardStack {
	private readonly slots = new Map<string, HTMLElement>();
	private readonly observer: ResizeObserver;

	constructor(onResize: () => void) {
		this.observer = new ResizeObserver(onResize);
	}

	add(id: string, slot: HTMLElement): void {
		this.slots.set(id, slot);
		this.observer.observe(slot);
	}

	remove(id: string, slot: HTMLElement): void {
		if (this.slots.get(id) === slot) this.slots.delete(id);
		this.observer.unobserve(slot);
	}

	stop(): void {
		this.observer.disconnect();
	}

	/** Where each card stands, from the top of `margin`. */
	topsIn(margin: HTMLElement): ReadonlyMap<string, number> {
		const slots = [...this.slots];
		const cards = slots.map(([id, slot]) => ({
			wanted: wantedTop(margin, id),
			height: slot.offsetHeight,
		}));
		const tops = stackCards(cards, GAP);
		return new Map(slots.map(([id], at) => [id, tops[at] ?? 0]));
	}
}

/** The place of one card. */
function CardSlot(props: { id: string; stack: CardStack; top: number; children: JSX.Element }) {
	let slot: HTMLDivElement | undefined;
	onMount(() => {
		if (slot === undefined) return;
		const [id, element] = [props.id, slot];
		props.stack.add(id, element);
		onCleanup(() => props.stack.remove(id, element));
	});
	return (
		<div ref={slot} class="comment-margin__card" style={{ top: `${props.top}px` }}>
			{props.children}
		</div>
	);
}

/** The card of a thread, or the comment box for the name of that. */
function Card(props: { session: HeadlessSession; id: string }) {
	return (
		<Show when={props.id !== DRAFT} fallback={<CommentBox session={props.session} />}>
			<Show when={threadWithId(props.id)}>
				{(thread) => <ThreadCard session={props.session} thread={thread()} />}
			</Show>
		</Show>
	);
}

/** The threads and the comment box on cards beside the text they are on, in the margin right of the pages. */
export function CommentMargin(props: { session: HeadlessSession }) {
	const [tops, setTops] = createSignal<ReadonlyMap<string, number>>(new Map());
	let margin: HTMLDivElement | undefined;
	const ids = createMemo(() => {
		const threads = new Set(threadIds());
		return draftStart() === undefined ? [...threads] : [DRAFT, ...threads];
	});
	const place = () => {
		if (margin !== undefined) setTops(stack.topsIn(margin));
	};
	const stack = new CardStack(place);
	onCleanup(() => stack.stop());
	onMount(() => {
		for (const name of KEPT_EVENTS) margin?.addEventListener(name, stop);
	});
	createEffect(() => {
		pageGrid();
		ids();
		place();
	});
	return (
		<div
			ref={margin}
			class="comment-margin"
			role="none"
			onKeyDown={stop}
			onMouseDown={stop}
			onContextMenu={stop}
		>
			<For each={ids()}>
				{(id) => (
					<CardSlot id={id} stack={stack} top={tops().get(id) ?? 0}>
						<Card session={props.session} id={id} />
					</CardSlot>
				)}
			</For>
		</div>
	);
}
