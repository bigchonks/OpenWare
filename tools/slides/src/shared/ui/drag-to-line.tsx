import { createSignal, type JSX, Show } from "solid-js";
import { followFinger } from "../../model/follow-press.ts";
import "./drag-to-line.css";

/** Where what is dragged would land: before the item at `index`, and the place of the line that shows it. */
export interface Landing {
	readonly index: number;
	readonly left: number;
	readonly top: number;
	/** The line's length: its width, or its height for one that stands between two things in a row. */
	readonly width?: number;
	readonly height?: number;
}

/** Where the pointer is in the window, in pixels. */
interface Pointer {
	readonly x: number;
	readonly y: number;
}

/** What can be dragged, and what comes of it. */
export interface LineDragged {
	/** What the drag carries, so that nothing else takes it. */
	readonly type: string;
	/** Whether Ctrl copies what is dragged. */
	readonly copies: boolean;
	/** Starts a drag where the pointer is on something to drag. Gives what to show at the pointer, or null where there is nothing. */
	start(target: Element): Element | null;
	landingAt(area: Element, pointer: Pointer, copy: boolean): Landing | null;
	drop(index: number, copy: boolean): void;
}

/** Follows a drag of what `area` holds. */
class LineDrag {
	private readonly dragged: LineDragged;
	private readonly showLanding: (landing: Landing | null) => void;
	private isDragging = false;

	constructor(dragged: LineDragged, showLanding: (landing: Landing | null) => void) {
		this.dragged = dragged;
		this.showLanding = showLanding;
	}

	private isCopying(event: DragEvent): boolean {
		return this.dragged.copies && (event.ctrlKey || event.metaKey);
	}

	private landing(event: DragEvent & { currentTarget: Element }): Landing | null {
		const pointer = { x: event.clientX, y: event.clientY };
		return this.dragged.landingAt(event.currentTarget, pointer, this.isCopying(event));
	}

	readonly start = (event: DragEvent): void => {
		const { dataTransfer } = event;
		if (dataTransfer === null) return;
		const picture = this.dragged.start(event.target as Element);
		if (picture === null) return;
		this.isDragging = true;
		dataTransfer.effectAllowed = this.dragged.copies ? "copyMove" : "move";
		dataTransfer.setData(this.dragged.type, "dragged");
		dataTransfer.setDragImage(picture, event.offsetX, event.offsetY);
	};

	readonly over = (event: DragEvent & { currentTarget: Element }): void => {
		if (!this.isDragging) return;
		event.preventDefault();
		if (event.dataTransfer !== null) {
			event.dataTransfer.dropEffect = this.isCopying(event) ? "copy" : "move";
		}
		this.showLanding(this.landing(event));
	};

	readonly leave = (event: DragEvent & { currentTarget: Element }): void => {
		if (!event.currentTarget.contains(event.relatedTarget as Node | null)) this.showLanding(null);
	};

	readonly end = (): void => {
		this.isDragging = false;
		this.showLanding(null);
	};

	readonly drop = (event: DragEvent & { currentTarget: Element }): void => {
		if (!this.isDragging) return;
		event.preventDefault();
		const landing = this.landing(event);
		this.end();
		if (landing !== null) this.dragged.drop(landing.index, this.isCopying(event));
	};
}

/** What a finger drags: a selected item. Elsewhere it scrolls. */
const HELD_BY_FINGER = "[role='option'][aria-selected='true']";

/** Lets a person drag what is inside it to another place in its order, as `dragged` tells, and shows a line where it will land. A mouse drags as browsers do, and a finger what is selected. */
export function DragToLine(props: { dragged: LineDragged; children: JSX.Element }) {
	const [landing, setLanding] = createSignal<Landing | null>(null);
	const drag = new LineDrag(props.dragged, setLanding);
	let area: HTMLDivElement | undefined;
	let held = false;
	const landingAt = ({ clientX, clientY }: MouseEvent) =>
		area && held ? props.dragged.landingAt(area, { x: clientX, y: clientY }, false) : null;
	const cancel = () => {
		held = false;
		setLanding(null);
	};
	followFinger(
		() => area,
		{
			press: (event) => {
				held = props.dragged.start(event.target as Element) !== null;
			},
			follow: (event) => setLanding(landingAt(event)),
			release: (event) => {
				const landed = landingAt(event);
				cancel();
				if (landed !== null) props.dragged.drop(landed.index, false);
			},
			cancel,
		},
		(target) => target.closest(HELD_BY_FINGER) !== null,
	);
	return (
		<div
			ref={area}
			class="drag-to-line"
			role="none"
			onDragStart={drag.start}
			onDragOver={drag.over}
			onDragLeave={drag.leave}
			onDrop={drag.drop}
			onDragEnd={drag.end}
		>
			{props.children}
			<Show when={landing()}>
				{(place) => (
					<div
						class="drag-to-line__line"
						classList={{ "drag-to-line__line--upright": place().height !== undefined }}
						aria-hidden="true"
						style={{
							left: `${place().left}px`,
							top: `${place().top}px`,
							"--line-length": `${place().height ?? place().width ?? 0}px`,
						}}
					/>
				)}
			</Show>
		</div>
	);
}
