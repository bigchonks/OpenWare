import type { JSX } from "solid-js";
import type { PageItem, SelectMode } from "../../../model/document.ts";
import { pageName, pageSource } from "../../../model/page-name.ts";
import "./page-tile.css";

function keyMode(event: KeyboardEvent): SelectMode | null {
	if (event.key !== " " && event.key !== "Enter") return null;
	return event.ctrlKey || event.metaKey ? "toggle" : "single";
}

function clickMode(event: MouseEvent): SelectMode {
	if (event.shiftKey) return "range";
	return event.ctrlKey || event.metaKey ? "toggle" : "single";
}

/** One page in the Pages list: its position, its file and its shape, turned with its rotation.
 * A click, or Space or Enter, selects it through `onSelect`. */
export function PageTile(props: {
	page: PageItem;
	position: number;
	selected: boolean;
	onSelect: (mode: SelectMode) => void;
	children: JSX.Element;
}) {
	return (
		<div
			class="page-tile"
			role="option"
			tabIndex={0}
			draggable={true}
			data-page-id={props.page.id}
			aria-selected={props.selected}
			onClick={(event) => props.onSelect(clickMode(event))}
			onKeyDown={(event) => {
				const mode = keyMode(event);
				if (mode === null) return;
				event.preventDefault();
				props.onSelect(mode);
			}}
		>
			{props.children}
			<span class="page-tile__position" aria-hidden="true">
				{props.position}
			</span>
			<span class="page-tile__file" aria-hidden="true">
				{pageSource(props.page)}
			</span>
			<span class="visually-hidden">{pageName(props.page)}</span>
		</div>
	);
}
