import { ChevronDown } from "lucide-solid";
import { createSignal, createUniqueId, For, Show } from "solid-js";
import { focusDocument } from "../../../shared/focus-document.ts";
import { ListOption } from "../../../shared/ui/list-option.tsx";
import { t } from "../../../text.ts";
import "./undo-history.css";

/** The place in a list of `count` that a key goes to from `at`, or undefined for a key that moves nowhere. */
function placeAfter(key: string, at: number, count: number): number | undefined {
	return new Map([
		["ArrowDown", Math.min(count - 1, at + 1)],
		["ArrowUp", Math.max(0, at - 1)],
		["Home", 0],
		["End", count - 1],
	]).get(key);
}

/** The class of a change, `isTaken` telling whether choosing the active one undoes it too. */
function changeClass(isTaken: boolean): string {
	return isTaken ? "undo-history__change undo-history__change--taken" : "undo-history__change";
}

/** The Undo list, which takes the focus as it opens. Choosing a change undoes it and those above it. */
function UndoList(props: {
	id: string;
	changes: readonly string[];
	onChoose: (step: number) => void;
	onClose: () => void;
	/** The focus went elsewhere. */
	onLeave: () => void;
}) {
	const [active, setActive] = createSignal(0);
	const optionId = (index: number) => `${props.id}-${index}`;
	const onKeyDown = (event: KeyboardEvent) => {
		const next = placeAfter(event.key, active(), props.changes.length);
		if (next !== undefined) setActive(next);
		else if (event.key === "Enter" || event.key === " ") props.onChoose(active() + 1);
		else if (event.key === "Escape") props.onClose();
		else return;
		event.preventDefault();
	};
	return (
		<div
			ref={(list) => queueMicrotask(() => list.focus())}
			id={props.id}
			role="listbox"
			tabIndex={0}
			class="menu__list undo-history__list"
			aria-label={t("edit.undo-list")}
			aria-activedescendant={optionId(active())}
			onKeyDown={onKeyDown}
			onFocusOut={() => props.onLeave()}
		>
			<For each={props.changes}>
				{(name, index) => (
					<ListOption
						id={optionId(index())}
						class={changeClass(index() <= active())}
						isActive={index() === active()}
						onPoint={() => setActive(index())}
						onChoose={() => props.onChoose(index() + 1)}
					>
						{name}
					</ListOption>
				)}
			</For>
		</div>
	);
}

/** The arrow beside Undo, which opens the list of the changes that can be undone, the newest first. */
export function UndoHistory(props: {
	changes: readonly string[];
	disabled: boolean | undefined;
	/** Takes the place of the change chosen, 1 for the newest. */
	onChoose: (step: number) => void;
}) {
	const [open, setOpen] = createSignal(false);
	const id = createUniqueId();
	let trigger: HTMLButtonElement | undefined;
	const close = () => {
		setOpen(false);
		trigger?.focus();
	};
	const choose = (step: number) => {
		setOpen(false);
		focusDocument();
		props.onChoose(step);
	};
	return (
		<div class="menu" role="none">
			<button
				ref={trigger}
				type="button"
				class="quiet undo-history__arrow"
				aria-label={t("edit.undo-history")}
				title={t("edit.undo-history")}
				disabled={props.disabled}
				aria-haspopup="listbox"
				aria-expanded={open()}
				aria-controls={open() ? id : undefined}
				onMouseDown={(event) => event.preventDefault()}
				onClick={() => (open() ? close() : setOpen(true))}
			>
				<ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
			</button>
			<Show when={open()}>
				<UndoList
					id={id}
					changes={props.changes}
					onChoose={choose}
					onClose={close}
					onLeave={() => setOpen(false)}
				/>
			</Show>
		</div>
	);
}
