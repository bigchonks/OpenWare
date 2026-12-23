import { createSignal, type JSX, Show } from "solid-js";
import { landingPosition } from "../logic/landing-position.ts";
import "./slide-dragging.css";

/** Where the dragged slides would land: before the slide at `index`, and the place of the line that shows it. */
interface Landing {
	readonly index: number;
	readonly left: number;
	readonly top: number;
	readonly width: number;
}

/** What dragged thumbnails carry, so that nothing else takes them. */
const DRAGGED_TYPE = "application/x-openware-slides";

function isCopying(event: DragEvent): boolean {
	return event.ctrlKey || event.metaKey;
}

function isSelected(option: Element): boolean {
	return option.getAttribute("aria-selected") === "true";
}

/** The landing for a pointer `y` pixels down the window: before the first thumbnail whose middle is below it. */
function landingAt(options: readonly Element[], y: number): Landing | null {
	const boxes = options.map((option) => option.getBoundingClientRect());
	const found = boxes.findIndex((box) => y < box.top + box.height / 2);
	const index = found === -1 ? boxes.length : found;
	const box = boxes[index] ?? boxes.at(-1);
	if (box === undefined) return null;
	return { index, left: box.left, width: box.width, top: found === -1 ? box.bottom : box.top };
}

type Run = (command: string, args: Readonly<Record<string, unknown>>) => void;

/** Follows a drag of the thumbnails in `area`, and runs what it does as commands. */
class SlideDrag {
	private readonly run: Run;
	private readonly area: () => HTMLElement | undefined;
	private readonly showLanding: (landing: Landing | null) => void;
	private isDragging = false;

	constructor(
		run: Run,
		area: () => HTMLElement | undefined,
		showLanding: (landing: Landing | null) => void,
	) {
		this.run = run;
		this.area = area;
		this.showLanding = showLanding;
	}

	private options(): Element[] {
		return [...(this.area()?.querySelectorAll("[role='option']") ?? [])];
	}

	readonly start = (event: DragEvent): void => {
		const option = (event.target as Element).closest("[role='option']");
		const { dataTransfer } = event;
		if (option === null || dataTransfer === null) return;
		this.isDragging = true;
		dataTransfer.effectAllowed = "copyMove";
		dataTransfer.setData(DRAGGED_TYPE, "slides");
		// The option itself is empty: the slide's picture lies beside it.
		dataTransfer.setDragImage(option.parentElement ?? option, event.offsetX, event.offsetY);
		if (isSelected(option)) return;
		this.run("slide.select", { slide: this.options().indexOf(option) + 1 });
	};

	readonly over = (event: DragEvent): void => {
		if (!this.isDragging) return;
		event.preventDefault();
		if (event.dataTransfer !== null) {
			event.dataTransfer.dropEffect = isCopying(event) ? "copy" : "move";
		}
		this.showLanding(landingAt(this.options(), event.clientY));
	};

	readonly leave = (event: DragEvent): void => {
		if (!this.area()?.contains(event.relatedTarget as Node | null)) this.showLanding(null);
	};

	readonly end = (): void => {
		this.isDragging = false;
		this.showLanding(null);
	};

	readonly drop = (event: DragEvent): void => {
		if (!this.isDragging) return;
		event.preventDefault();
		this.end();
		const options = this.options();
		const landing = landingAt(options, event.clientY);
		if (landing === null) return;
		const copy = isCopying(event);
		this.run("slide.move", {
			to: landingPosition(landing.index, options.map(isSelected), copy),
			copy,
		});
	};
}

/**
 * Lets a person drag the thumbnails inside it to move the selected slides, or to copy them with
 * Ctrl held, and shows a line where they will land. `run` runs a command for the thumbnail pane.
 */
export function SlideDragging(props: { run: Run; children: JSX.Element }) {
	const [landing, setLanding] = createSignal<Landing | null>(null);
	let area: HTMLDivElement | undefined;
	const drag = new SlideDrag(
		(command, args) => props.run(command, args),
		() => area,
		setLanding,
	);
	return (
		<div
			ref={area}
			class="slide-dragging"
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
						class="slide-dragging__line"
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
