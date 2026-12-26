import type { LucideProps } from "lucide-solid";
import { type Component, For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { Tooltip } from "./tooltip.tsx";
import "./tab-list.css";

/** A tab of a dialog or pane, with its name. */
interface Tab<Id extends string> {
	readonly id: Id;
	readonly label: string;
	/** Shows in place of the name, which a tooltip then tells. */
	readonly icon?: Component<LucideProps>;
}

/** The tabs of a dialog or pane; the arrow keys go from one to the next. The panel they show has the id `panel`, and each tab's own starts with it. */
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
	const button = (tab: Tab<Id>, tip?: string) => (
		<button
			type="button"
			role="tab"
			id={`${props.panel}-${tab.id}`}
			class="quiet tab-list__tab"
			classList={{ "icon-button__control": tab.icon !== undefined }}
			aria-label={tab.icon && tab.label}
			aria-describedby={tip}
			aria-selected={props.selected === tab.id}
			aria-controls={props.panel}
			tabindex={props.selected === tab.id ? 0 : -1}
			onClick={() => props.onSelect(tab.id)}
		>
			<Show when={tab.icon} fallback={tab.label}>
				{(icon) => <Dynamic component={icon()} size={20} strokeWidth={1.5} aria-hidden="true" />}
			</Show>
		</button>
	);
	return (
		<div ref={list} class="tab-list" role="tablist" aria-label={props.label} onKeyDown={press}>
			<For each={props.tabs}>
				{(tab) => (
					<Show when={tab.icon} fallback={button(tab)}>
						<Tooltip text={tab.label}>{(tip) => button(tab, tip)}</Tooltip>
					</Show>
				)}
			</For>
		</div>
	);
}
