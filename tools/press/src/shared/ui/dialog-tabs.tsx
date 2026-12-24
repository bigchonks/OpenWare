import { For } from "solid-js";
import "./dialog-tabs.css";

/** How far each arrow key moves along the tabs. */
const STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 };

/** The tabs of a dialog, whose panel has the id `<id>-panel` and is named by the tab `<id>-<key>`. */
export function DialogTabs<Tab extends string>(props: {
	id: string;
	/** The id of the element that names them all. */
	labelledBy: string;
	tabs: readonly { readonly key: Tab; readonly label: string }[];
	chosen: Tab;
	onChoose: (tab: Tab) => void;
}) {
	let list: HTMLDivElement | undefined;
	const onKeyDown = (event: KeyboardEvent) => {
		const step = STEPS[event.key];
		if (step === undefined) return;
		event.preventDefault();
		const at = props.tabs.findIndex(({ key }) => key === props.chosen);
		const next = props.tabs.at((at + step) % props.tabs.length);
		if (next !== undefined) props.onChoose(next.key);
		list?.querySelector<HTMLElement>("[aria-selected='true']")?.focus();
	};
	return (
		<div ref={list} class="dialog-tabs" role="tablist" aria-labelledby={props.labelledBy}>
			<For each={props.tabs.map(({ key }) => key)}>
				{(key) => (
					<button
						type="button"
						role="tab"
						id={`${props.id}-${key}`}
						class="quiet"
						aria-selected={props.chosen === key}
						aria-controls={`${props.id}-panel`}
						tabindex={props.chosen === key ? 0 : -1}
						onClick={() => props.onChoose(key)}
						onKeyDown={onKeyDown}
					>
						{props.tabs.find((tab) => tab.key === key)?.label}
					</button>
				)}
			</For>
		</div>
	);
}
