import { createSignal, type JSX, Show } from "solid-js";
import "./drag-to-line.css";

/** Where what is dragged would land: before the item at `index`, and the place of the line that shows it. */
export interface Landing {
	readonly index: number;
	readonly left: number;
	readonly top: number;
	readonly width: number;
}

/** What can be dragged, and what comes of it. */
export interface LineDragged {
	/** What the drag carries, so that nothing else takes it. */
	readonly type: string;
	/** Whether Ctrl copies what is dragged. */
	readonly copies: boolean;
	/** Starts a drag where the pointer is on something to drag. Gives what to show at the pointer, or null where there is nothing. */
	start(target: Element): Element | null;
	/** The landing for a pointer `y` pixels down the window. */
	landingAt(area: Element, y: number, copy: boolean): Landing | null;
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
		return this.dragged.landingAt(event.currentTarget, event.clientY, this.isCopying(event));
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

/** Lets a person drag what is inside it up and down, as `dragged` tells, and shows a line where it will land. */
export function DragToLine(props: { dragged: LineDragged; children: JSX.Element }) {
	const [landing, setLanding] = createSignal<Landing | null>(null);
	const drag = new LineDrag(props.dragged, setLanding);
	return (
		<div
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
						aria-hidden="true"
						style={{
							left: `${place().left}px`,
							top: `${place().top}px`,
							width: `${place().width}px`,
						}}
					/>
				)}
			</Show>
		</div>
	);
}
