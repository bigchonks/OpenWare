import { For } from "solid-js";
import "./tab-list.css";

/** A tab of a dialog, with its name. */
interface Tab<Id extends string> {
	readonly id: Id;
	readonly label: string;
}

/** The tabs of a dialog; the arrow keys go from one to the next. The panel they show has the id `panel`, and each tab's own starts with it. */
export function TabList<Id extends string>(props: {
	label: string;
	tabs: readonly Tab<Id>[];
	selected: Id;
	panel: string;
	onSelect: (id: Id) => void;
}) {
	let list: HTMLDivElement | undefined;
	const press = (event: KeyboardEvent) => {
		const steps = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
		if (steps === undefined) return;
		event.preventDefault();
		const at = props.tabs.findIndex((tab) => tab.id === props.selected);
		const next = props.tabs.at((at + steps) % props.tabs.length);
		if (next !== undefined) props.onSelect(next.id);
		list?.querySelector<HTMLElement>("[aria-selected='true']")?.focus();
	};
	return (
		<div ref={list} class="tab-list" role="tablist" aria-label={props.label} onKeyDown={press}>
			<For each={props.tabs}>
				{(tab) => (
					<button
						type="button"
						role="tab"
						id={`${props.panel}-${tab.id}`}
						class="quiet tab-list__tab"
						aria-selected={props.selected === tab.id}
						aria-controls={props.panel}
						tabindex={props.selected === tab.id ? 0 : -1}
						onClick={() => props.onSelect(tab.id)}
					>
						{tab.label}
					</button>
				)}
			</For>
		</div>
	);
}
