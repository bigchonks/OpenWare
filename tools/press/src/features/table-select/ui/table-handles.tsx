import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Move } from "lucide-solid";
import { createMemo, createSignal, For, onCleanup, onMount } from "solid-js";
import type { TableBlock } from "../../../model/stories.ts";
import { type TableBox, tablesOnPage } from "../../../model/table-boxes.ts";
import { followPointer } from "../../../shared/follow-pointer.ts";
import { points } from "../../../shared/points.ts";
import { Tooltip } from "../../../shared/ui/tooltip.tsx";
import { t } from "../../../text.ts";
import { selectTable, tableAtCursor, tableNear } from "../state.ts";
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
		const stop = followPointer(layer?.closest<HTMLElement>("[data-page]"), (place) =>
			setPointed(() => place && tableNear(boxes(), place)),
		);
		onCleanup(stop);
	});
	return (
		<div ref={layer} class="table-handles">
			<For each={shown()}>{(box) => <TableHandle session={props.session} box={box} />}</For>
		</div>
	);
}
