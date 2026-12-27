import { Move, MoveDiagonal2 } from "lucide-solid";
import { createMemo, createSignal, For } from "solid-js";
import type { TableBlock } from "../../model/stories.ts";
import { type TableBox, tableAtCursor, tableNear, tablesOnPage } from "../../model/table-boxes.ts";
import { points } from "../points.ts";
import { PointedLayer } from "./pointed-layer.tsx";
import { Tooltip } from "./tooltip.tsx";
import "./corner-handles.css";

/** What dragging a handle does: the one at the top-left corner moves the table, the one at the bottom-right corner sizes it. */
type HandleKind = "move" | "resize";

interface HandleProps {
	readonly kind: HandleKind;
	/** The name of the handle of the table with a number. */
	readonly nameOf: (number: number) => string;
	readonly onClick?: ((table: TableBlock) => void) | undefined;
}

/** The handle at a corner of a table, the box at a place of its page's. What a drag of it does is up to the pages, which its press reaches. */
function CornerHandle(props: HandleProps & { box: TableBox; at: number }) {
	const name = () => props.nameOf(props.box.table.number);
	const isMove = () => props.kind === "move";
	const place = () => {
		const { left, top, right, bottom } = props.box;
		return isMove()
			? { left: points(left), top: points(top) }
			: { left: points(right), top: points(bottom) };
	};
	return (
		<div
			class={`corner-handles__place corner-handles__place--${props.kind} icon-button--small`}
			role="none"
			data-table-handle={props.kind}
			data-table-box={props.at}
			style={place()}
		>
			<Tooltip text={name()}>
				{(tip) => (
					<button
						type="button"
						class="icon-button__control"
						tabIndex={-1}
						aria-label={name()}
						aria-describedby={tip}
						onClick={() => props.onClick?.(props.box.table)}
					>
						{isMove() ? (
							<Move size={16} strokeWidth={1.5} aria-hidden="true" />
						) : (
							<MoveDiagonal2 size={16} strokeWidth={1.5} aria-hidden="true" />
						)}
					</button>
				)}
			</Tooltip>
		</div>
	);
}

/** The handles of one kind of the tables on a page that the cursor or the pointer is in. */
export function CornerHandles(props: HandleProps & { page: number }) {
	const [pointed, setPointed] = createSignal<TableBlock | undefined>();
	const boxes = createMemo(() => tablesOnPage(props.page));
	const shown = () => {
		const cursor = tableAtCursor();
		return boxes().filter(({ table, isStart, isEnd }) => {
			const hasCorner = props.kind === "move" ? isStart : isEnd;
			return hasCorner && (table === cursor || table === pointed());
		});
	};
	return (
		<PointedLayer
			class="corner-handles"
			onPoint={(place) => setPointed(() => place && tableNear(boxes(), place))}
		>
			<For each={shown()}>
				{(box) => (
					<CornerHandle
						kind={props.kind}
						nameOf={props.nameOf}
						onClick={props.onClick}
						box={box}
						at={boxes().indexOf(box)}
					/>
				)}
			</For>
		</PointedLayer>
	);
}
