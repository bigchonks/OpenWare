import { createUniqueId, type JSX } from "solid-js";
import { indexAfterKey } from "../index-after-key.ts";

/** A listbox under its label, which keeps the focus itself and moves among its options with the keys. */
export function LabelledList(props: {
	label: string;
	labelClass: string;
	class: string;
	count: number;
	/** The index of the active option, or -1 while none is. */
	at: number;
	onMove: (index: number) => void;
	/** Enter or a double-click took the active option. Without it, Enter is left to what is around the list. */
	onAccept?: (() => void) | undefined;
	/** The options, given the id that each one needs by its index. */
	children: (optionId: (index: number) => string) => JSX.Element;
}) {
	const id = createUniqueId();
	const optionId = (index: number) => `${id}-${index}`;
	const accept = () => {
		if (props.at >= 0) props.onAccept?.();
	};
	const onKeyDown = (event: KeyboardEvent) => {
		const isAccepting = event.key === "Enter" && props.onAccept !== undefined && props.at >= 0;
		const next = indexAfterKey(event.key, props.at, props.count);
		if (isAccepting) accept();
		else if (next !== undefined) props.onMove(next);
		else return;
		event.preventDefault();
	};
	return (
		<div>
			<p id={`${id}-label`} class={props.labelClass}>
				{props.label}
			</p>
			<div
				class={props.class}
				role="listbox"
				tabIndex={0}
				aria-labelledby={`${id}-label`}
				aria-activedescendant={props.at < 0 ? undefined : optionId(props.at)}
				onKeyDown={onKeyDown}
				onDblClick={accept}
			>
				{props.children(optionId)}
			</div>
		</div>
	);
}
