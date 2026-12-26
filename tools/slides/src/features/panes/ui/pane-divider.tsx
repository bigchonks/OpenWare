import { runCommand, type Session } from "../../../model/session.ts";
import { t } from "../../../text.ts";
import { sizeByKey } from "../logic/size-by-key.ts";
import { paneSize, type SizedPane, sizeRange } from "../state.ts";
import "./pane-divider.css";

/** Whether the window runs from right to left, where the thumbnail pane grows to the left. */
function isMirrored(): boolean {
	return document.documentElement.dir === "rtl";
}

/** The arrow keys that make a pane larger and smaller, which point the way its divider goes. */
function arrowsOf(pane: SizedPane): { larger: string; smaller: string } {
	if (pane === "notes") return { larger: "ArrowUp", smaller: "ArrowDown" };
	return isMirrored()
		? { larger: "ArrowLeft", smaller: "ArrowRight" }
		: { larger: "ArrowRight", smaller: "ArrowLeft" };
}

/** How far a pointer is along the way that a pane grows, in pixels. */
function placeAlong(pane: SizedPane, { clientX, clientY }: PointerEvent): number {
	if (pane === "notes") return -clientY;
	return isMirrored() ? -clientX : clientX;
}

/** Gives a pane the size nearest to the one asked for that it can have. */
function resize(session: Session, pane: SizedPane, asked: number): void {
	const { least, most } = sizeRange(pane);
	const size = Math.min(most, Math.max(least, Math.round(asked)));
	if (size !== paneSize(pane)) runCommand(session, "view.pane-size", { pane, size });
}

function isHeld({ ctrlKey, metaKey, altKey, shiftKey }: KeyboardEvent): boolean {
	return ctrlKey || metaKey || altKey || shiftKey;
}

/** The divider between a pane and the slide editor, which dragging or the arrow keys, Home and End move to size the pane. */
export function PaneDivider(props: { session: Session; pane: SizedPane }) {
	/** The drag that goes on: where the pointer pressed, and the pane's size then. */
	let drag: { readonly place: number; readonly size: number } | undefined;

	const start = (event: PointerEvent & { currentTarget: HTMLElement }) => {
		if (event.button !== 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		drag = { place: placeAlong(props.pane, event), size: paneSize(props.pane) };
	};
	const move = (event: PointerEvent) => {
		if (drag === undefined) return;
		const moved = placeAlong(props.pane, event) - drag.place;
		resize(props.session, props.pane, drag.size + moved);
	};
	const end = () => {
		drag = undefined;
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (isHeld(event)) return;
		const pane = { size: paneSize(props.pane), ...sizeRange(props.pane), ...arrowsOf(props.pane) };
		const size = sizeByKey(event.key, pane);
		if (size === undefined) return;
		event.preventDefault();
		resize(props.session, props.pane, size);
	};

	return (
		<hr
			class={`pane-divider pane-divider--${props.pane}`}
			tabindex="0"
			aria-label={t(`panes.${props.pane}-size`)}
			aria-orientation={props.pane === "notes" ? "horizontal" : "vertical"}
			aria-valuemin={sizeRange(props.pane).least}
			aria-valuemax={sizeRange(props.pane).most}
			aria-valuenow={paneSize(props.pane)}
			// The focus stays where it is while the divider is dragged, and no text is selected.
			onMouseDown={(event) => event.preventDefault()}
			onPointerDown={start}
			onPointerMove={move}
			onPointerUp={end}
			onPointerCancel={end}
			onKeyDown={onKeyDown}
		/>
	);
}
