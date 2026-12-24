import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Move } from "lucide-solid";
import { createMemo, createSignal, For, onCleanup, onMount } from "solid-js";
import type { TableBlock } from "../../../model/stories.ts";
import { points } from "../../../shared/points.ts";
import { Tooltip } from "../../../shared/ui/tooltip.tsx";
import { t } from "../../../text.ts";
import { selectTable, type TableBox, tableAtCursor, tableNear, tablesOnPage } from "../state.ts";
import "./table-handles.css";

/** The handle at a table's top-left corner. A press on it reaches neither the text under it nor the focus. */
function TableHandle(props: { session: HeadlessSession; box: TableBox }) {
	const name = () => t("table-select.handle", { number: props.box.table.number });
	const onMouseDown = (event: MouseEvent) => {
		event.preventDefault();
		event.stopPropagation();
	};
	return (
		<div
			class="table-handles__place icon-button--small"
			role="none"
			style={{ left: points(props.box.left), top: points(props.box.top) }}
			onMouseDown={onMouseDown}
		>
			<Tooltip text={name()}>
				{(tip) => (
					<button
						type="button"
						class="icon-button__control"
						tabIndex={-1}
						aria-label={name()}
						aria-describedby={tip}
						onClick={() => selectTable(props.session, props.box.table)}
					>
						<Move size={16} strokeWidth={1.5} aria-hidden="true" />
					</button>
				)}
			</Tooltip>
		</div>
	);
}

/** The move handles of the tables on a page that the cursor or the pointer is in. */
export function TableHandles(props: { session: HeadlessSession; page: number }) {
	const [pointed, setPointed] = createSignal<TableBlock | undefined>();
	const boxes = createMemo(() => tablesOnPage(props.page));
	const shown = () => {
		const cursor = tableAtCursor();
		return boxes().filter(({ table, isStart }) => {
			return isStart && (table === cursor || table === pointed());
		});
	};
	let layer: HTMLDivElement | undefined;
	onMount(() => {
		const sheet = layer?.closest<HTMLElement>("[data-page]");
		const listening = new AbortController();
		const { signal } = listening;
		const follow = (event: PointerEvent) => {
			const area = sheet?.getBoundingClientRect();
			if (area === undefined) return;
			const place = { x: event.clientX - area.left, y: event.clientY - area.top };
			setPointed(() => tableNear(boxes(), place));
		};
		sheet?.addEventListener("pointermove", follow, { signal });
		sheet?.addEventListener("pointerleave", () => setPointed(undefined), { signal });
		onCleanup(() => listening.abort());
	});
	return (
		<div ref={layer} class="table-handles">
			<For each={shown()}>{(box) => <TableHandle session={props.session} box={box} />}</For>
		</div>
	);
}
