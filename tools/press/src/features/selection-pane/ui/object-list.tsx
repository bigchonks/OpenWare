import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, Index } from "solid-js";
import { selectsSeveral } from "../../../model/touch.ts";
import { dropSide } from "../../../shared/drop-side.ts";
import { indexAfterKey } from "../../../shared/index-after-key.ts";
import { t } from "../../../text.ts";
import { canRename, followItem, type PaneItem, renameItem, selectItem } from "../state.ts";
import { ObjectItem } from "./object-item.tsx";
import "./object-list.css";

/** Whether a click or a key press adds to what is selected. */
function isAdding(event: MouseEvent): boolean {
	return event.ctrlKey || event.metaKey || selectsSeveral();
}

/** The objects of the page, which are clicked to select them, double-clicked to rename them and dragged to reorder them. The arrow keys move among them. */
export function ObjectList(props: { session: HeadlessSession; items: readonly PaneItem[] }) {
	/** The place of the object whose name is being typed, or -1 for none. */
	const [renamed, setRenamed] = createSignal(-1);
	/** Whether the last press adds to what is selected. */
	let adds = false;
	let list: HTMLUListElement | undefined;
	const rows = () => [...(list?.children ?? [])];
	const nameAt = (index: number) =>
		rows()[index]?.querySelector<HTMLElement>(".object-item__name") ?? undefined;
	const indexOf = (item: PaneItem) => props.items.findIndex(({ name }) => name === item.name);
	const startRenaming = (index: number) => {
		if (canRename()) setRenamed(index);
	};
	const endRenaming = (index: number) => {
		setRenamed(-1);
		nameAt(index)?.focus();
	};
	const drag = followItem(props.session, {
		elements: rows,
		onClick: (item) => {
			nameAt(indexOf(item))?.focus();
			selectItem(props.session, item, adds);
		},
	});
	const onPointerDown = (event: PointerEvent & { currentTarget: HTMLElement }) => {
		adds = isAdding(event);
		drag.press(event);
	};
	const onDblClick = (event: MouseEvent) => {
		// The list holds the pointer from a press on, so the click tells of no row itself.
		const index = rows().findIndex((row) => {
			const { top, bottom } = row.getBoundingClientRect();
			return top <= event.clientY && event.clientY < bottom;
		});
		if (index >= 0 && !isAdding(event)) startRenaming(index);
	};
	const onKeyDown = (event: KeyboardEvent) => {
		const at = rows().findIndex((row) => row.contains(event.target as Node));
		const next = indexAfterKey(event.key, at, props.items.length);
		if (event.key === "F2") startRenaming(at);
		else if (next !== undefined) nameAt(next)?.focus();
		else return;
		event.preventDefault();
	};
	return (
		<ul
			ref={list}
			class="object-list"
			classList={{ "object-list--dragging": drag.gap() !== undefined }}
			aria-label={t("selection-pane.objects")}
			onKeyDown={onKeyDown}
			onDblClick={onDblClick}
			onPointerDown={onPointerDown}
			onPointerMove={drag.move}
			onPointerUp={drag.release}
			onPointerCancel={drag.cancel}
		>
			<Index each={props.items}>
				{(item, index) => (
					<ObjectItem
						session={props.session}
						item={item()}
						isRenaming={index === renamed()}
						dropSide={dropSide(index, props.items.length, drag.gap())}
						onSelect={(event) => selectItem(props.session, item(), isAdding(event))}
						onRename={(name) => renameItem(props.session, item(), name, () => endRenaming(index))}
						onKeepName={() => endRenaming(index)}
						onLeave={() => setRenamed(-1)}
					/>
				)}
			</Index>
		</ul>
	);
}
