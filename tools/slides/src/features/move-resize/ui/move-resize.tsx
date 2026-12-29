import { createMemo, createSignal, Show } from "solid-js";
import { followPress } from "../../../model/follow-press.ts";
import { croppedPicture, editedText, selectedObjects } from "../../../model/object-selection.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import type { Point } from "../../../model/turn-point.ts";
import { isDrag } from "../../../shared/is-drag.ts";
import { objectNamesAt } from "../../../shared/object-names-at.ts";
import { pointOnLayer } from "../../../shared/point-on-layer.ts";
import { PlaceOutlines } from "../../../shared/ui/place-outlines.tsx";
import type { Handle } from "../logic/handle-sides.ts";
import {
	backmostDrop,
	draggedPlaces,
	graspPoint,
	type HandleDrop,
	handlePoint,
	type ObjectDrag,
	resizedPlaces,
} from "../state.ts";
import { ObjectKeys } from "./object-keys.tsx";
import "./move-resize.css";

/** What the pointer has hold of: the selected objects, or a sizing handle of the one named `name`. */
type Hold = { readonly aside: Point } & (
	| { readonly kind: "objects"; readonly from: Point; readonly under: readonly string[] }
	| {
			readonly kind: "handle";
			readonly name: string;
			readonly handle: Handle;
			readonly cursor: string;
	  }
);

/** What was pressed, and where in the window. */
interface Press {
	readonly hold: Hold;
	readonly at: Point;
}

/** What letting go of the pointer would do. */
type Outcome =
	| { readonly kind: "move"; readonly drag: ObjectDrag }
	| { readonly kind: "resize"; readonly drop: HandleDrop; readonly cursor: string };

const NO_GUIDES = { x: null, y: null };

function heldKeys(event: MouseEvent): Pick<ObjectDrag, "shift" | "ctrl" | "alt"> {
	return { shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey, alt: event.altKey };
}

function windowPoint(event: MouseEvent): Point {
	return { x: event.clientX, y: event.clientY };
}

function between(point: Point, from: Point): Point {
	return { x: point.x - from.x, y: point.y - from.y };
}

/** The names of the objects that a drag from an element moves: none in text being edited, nor in a table's cells, unless a finger holds the table. */
function movedNames(target: Element, isFinger: boolean): string[] {
	const isKept = target.closest("[contenteditable]") !== null;
	const isCell = target.closest("[data-cell]") !== null;
	return isKept || (isCell && !isFinger) ? [] : objectNamesAt(target);
}

/** Whether any of the objects named is selected. */
function hasSelected(names: readonly string[]): boolean {
	const selected = new Set(selectedObjects().map(({ name }) => name));
	return names.some((name) => selected.has(name));
}

/** Whether a finger drags what it is put on: a sizing handle or a selected object. Elsewhere it scrolls, and in crop mode it drags the crop. */
function isHeldByFinger(target: Element): boolean {
	if (croppedPicture()) return false;
	return target.closest("[data-sizes]") !== null || hasSelected(movedNames(target, true));
}

/** What a press at a point of the slide takes hold of, or null for a part of it that a drag moves nothing from. `aside` is how far the point is from what the command drags. */
function holdAt(target: Element, point: Point, isFinger: boolean): Hold | null {
	const pressed = target.closest<HTMLElement>("[data-sizes]");
	if (pressed !== null) {
		const name = pressed.dataset.sizes ?? "";
		const handle = pressed.dataset.handle as Handle;
		const aside = between(point, handlePoint(name, handle));
		return { kind: "handle", aside, name, handle, cursor: pressed.style.cursor };
	}
	const under = movedNames(target, isFinger);
	const [object] = under;
	if (object === undefined) return null;
	const from = graspPoint(object, point);
	return { kind: "objects", aside: between(point, from), from, under };
}

/** What a press on the slide under `layer` takes hold of, unless it is one with another button. */
function pressOn(event: MouseEvent, layer: HTMLElement, scale: number): Press | null {
	if (event.button !== 0) return null;
	// A mouse is followed by its mouse events, and a finger by its pointer events.
	const isFinger = event instanceof PointerEvent;
	const hold = holdAt(event.target as Element, pointOnLayer(event, layer, scale), isFinger);
	return hold && { hold, at: windowPoint(event) };
}

/** What letting go of `hold` at a point of the slide does. */
function outcomeOf(hold: Hold, point: Point, event: MouseEvent): Outcome {
	const { shift, ctrl, alt } = heldKeys(event);
	const to = between(point, hold.aside);
	if (hold.kind === "objects") {
		return { kind: "move", drag: { from: hold.from, to, shift, ctrl, alt } };
	}
	const drop = backmostDrop(hold.name, { handle: hold.handle, to, shift, ctrl, alt });
	return { kind: "resize", drop, cursor: hold.cursor };
}

/** Selects the object a drag takes hold of, or the group around it, unless it is selected. A press with Shift or Ctrl held leaves that to the drag. */
function selectHeld(session: Session, hold: Hold): void {
	if (hold.kind === "handle" || hasSelected(hold.under)) return;
	runCommand(session, "object.select", { objects: hold.under.slice(-1) });
}

function runOutcome(session: Session, outcome: Outcome): void {
	if (outcome.kind === "move") {
		const { from, to, ...held } = outcome.drag;
		runCommand(session, "object.drag", { ...from, toX: to.x, toY: to.y, ...held });
	} else {
		const { to, ...drop } = outcome.drop;
		runCommand(session, "object.resize", { ...drop, toX: to.x, toY: to.y });
	}
}

/** A smart guide at a place across or down the slide, in pixels. */
function SmartGuide(props: { at: number | null; scale: number; runs: "down" | "across" }) {
	const style = (at: number) => {
		const place = `${at * props.scale}px`;
		return props.runs === "down" ? { left: place } : { top: place };
	};
	return (
		<Show when={props.at !== null}>
			<div
				class={`move-resize__guide move-resize__guide--${props.runs}`}
				style={style(props.at ?? 0)}
			/>
		</Show>
	);
}

/** Where an outcome would leave the selected objects, and the smart guides it snaps them to. */
function previewOf(outcome: Outcome | null): ReturnType<typeof draggedPlaces> {
	if (outcome === null) return { places: [], guides: NO_GUIDES };
	if (outcome.kind === "move") return draggedPlaces(outcome.drag);
	return { places: [...resizedPlaces(outcome.drop).values()], guides: NO_GUIDES };
}

function cursorOf(outcome: Outcome | null): string {
	return outcome?.kind === "resize" ? outcome.cursor : "move";
}

/**
 * Moves the selected objects in `region`, the slide editor, as they are dragged, and resizes them by
 * their handles, showing where they will lie and the smart guides they snap to. The arrow keys move
 * and resize them too.
 */
export function MoveResize(props: {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
}) {
	const [outcome, setOutcome] = createSignal<Outcome | null>(null);
	let layer!: HTMLDivElement;
	let pressed: Press | null = null;
	const press = (event: MouseEvent) => {
		pressed = pressOn(event, layer, props.scale);
		if (pressed === null) return;
		event.preventDefault();
		// Text being edited keeps the focus.
		if (editedText() === null) props.region?.focus({ preventScroll: true });
	};
	const follow = (event: MouseEvent) => {
		if (pressed === null) return;
		const { hold, at } = pressed;
		const isDragged = isDrag(at, windowPoint(event));
		if (isDragged) selectHeld(props.session, hold);
		const point = pointOnLayer(event, layer, props.scale);
		setOutcome(isDragged ? outcomeOf(hold, point, event) : null);
	};
	const release = (event: MouseEvent) => {
		follow(event);
		const last = outcome();
		pressed = null;
		setOutcome(null);
		if (last !== null) runOutcome(props.session, last);
	};
	const preview = createMemo(() => previewOf(outcome()));
	const cancel = () => {
		pressed = null;
		setOutcome(null);
	};
	followPress(() => props.region, { press, follow, release, cancel }, isHeldByFinger);
	return (
		<div
			ref={layer}
			class="move-resize"
			classList={{ "move-resize--active": outcome() !== null }}
			style={{ cursor: cursorOf(outcome()) }}
			aria-hidden="true"
		>
			<PlaceOutlines places={preview().places} scale={props.scale} class="move-resize__place" />
			<SmartGuide at={preview().guides.x} scale={props.scale} runs="down" />
			<SmartGuide at={preview().guides.y} scale={props.scale} runs="across" />
			<ObjectKeys session={props.session} region={props.region} />
		</div>
	);
}
