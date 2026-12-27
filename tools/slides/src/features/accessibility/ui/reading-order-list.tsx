import { createEffect, createMemo, For, onMount, Show } from "solid-js";
import { runCommand, type Session } from "../../../model/session.ts";
import { extentLanding } from "../../../shared/extent-landing.ts";
import { keyTarget } from "../../../shared/key-target.ts";
import { DragToLine, type Landing, type LineDragged } from "../../../shared/ui/drag-to-line.tsx";
import { t } from "../../../text.ts";
import { readingOrder, readingPlace } from "../state.ts";
import "./reading-order-list.css";

function optionsIn(area: Element | undefined): HTMLElement[] {
	return [...(area?.querySelectorAll<HTMLElement>("[role='option']") ?? [])];
}

/** The landing for a pointer `y` pixels down the window: before one of the options, or after the last. */
function landingIn(area: Element, y: number): Landing | null {
	const places = optionsIn(area).map((option) => option.getBoundingClientRect());
	const index = extentLanding(places, y);
	const last = places.at(-1);
	if (last === undefined) return null;
	return { index, left: last.left, width: last.width, top: places[index]?.top ?? last.bottom };
}

/** The drag of an object by its option, which `session` moves in the reading order. */
function draggedOption(session: () => Session): LineDragged {
	let from = -1;
	return {
		type: "application/x-openware-reading-order",
		copies: false,
		start(target) {
			const option = target.closest<HTMLElement>("[role='option']");
			from = option === null ? -1 : optionsIn(option.parentElement ?? undefined).indexOf(option);
			return option;
		},
		landingAt: (area, { y }) => landingIn(area, y),
		drop(index) {
			const objects = readingOrder();
			// The object leaves its own place, so that those after it move up.
			const place = index > from ? index - 1 : index;
			const object = objects[from]?.name;
			if (object === undefined || place === from) return;
			// The command counts from the front of the slide, which is read last.
			runCommand(session(), "object.reorder", { object, to: objects.length - place });
		},
	};
}

/** The objects of the current slide, the first read first. A click or an arrow key selects one, and a drag moves it. `disabled` is on in a view that shows no objects to change. */
export function ReadingOrderList(props: { session: Session; disabled: boolean }) {
	let list: HTMLDivElement | undefined;
	const names = createMemo(() => readingOrder().map(({ name }) => name));
	const select = (place: number) => {
		const name = names()[place];
		if (name === undefined || props.disabled) return;
		runCommand(props.session, "object.select", { objects: [name] });
		optionsIn(list)[place]?.focus();
	};
	const onKeyDown = (event: KeyboardEvent, place: number) => {
		const target = keyTarget(event.key, place, names().length);
		const chosen = event.key === " " || event.key === "Enter" ? place : target;
		if (chosen === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
		event.preventDefault();
		select(chosen);
	};
	/** The place of the option that Tab moves to. */
	const stop = () => Math.max(0, readingPlace());
	createEffect(() => optionsIn(list)[readingPlace()]?.scrollIntoView({ block: "nearest" }));
	onMount(() => optionsIn(list)[stop()]?.focus({ preventScroll: true }));
	return (
		<Show
			when={names().length > 0}
			fallback={<p class="reading-order__empty">{t("selection-pane.empty")}</p>}
		>
			<DragToLine dragged={draggedOption(() => props.session)}>
				<div
					ref={list}
					class="reading-order"
					role="listbox"
					aria-label={t("reading-order.objects")}
					aria-disabled={props.disabled}
				>
					<For each={names()}>
						{(name, place) => (
							<div
								class="reading-order__object"
								role="option"
								aria-selected={readingPlace() === place()}
								aria-disabled={props.disabled}
								tabIndex={stop() === place() ? 0 : -1}
								draggable={!props.disabled}
								title={name}
								onClick={() => select(place())}
								onKeyDown={(event) => onKeyDown(event, place())}
							>
								<span class="reading-order__number" aria-hidden="true">
									{place() + 1}
								</span>
								<span class="reading-order__name">{name}</span>
							</div>
						)}
					</For>
				</div>
			</DragToLine>
		</Show>
	);
}
