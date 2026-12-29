import { ChevronDown } from "lucide-solid";
import { createEffect, createSignal, createUniqueId, For, type JSX, Show } from "solid-js";
import "./choice-box.css";

/** Something a box lists: what choosing it gives, and the text that shows it. */
export interface Choice {
	readonly value: string;
	readonly label: string;
	readonly style?: JSX.CSSProperties;
}

interface ChoiceGroup {
	/** The heading over its choices, or empty for none. */
	readonly label: string;
	readonly choices: readonly Choice[];
}

/** A place in a list of `count` after or before `active`, going round at its ends. */
function placeAfter(active: number, count: number, key: "ArrowDown" | "ArrowUp"): number {
	if (key === "ArrowDown") return (active + 1) % count;
	return (Math.max(active, 0) - 1 + count) % count;
}

interface BoxProps {
	readonly label: string;
	readonly value: string;
	readonly groups: readonly ChoiceGroup[];
	readonly disabled: boolean;
	readonly isNarrow?: boolean;
	readonly onOpen?: () => void;
	readonly onChoose: (value: string) => void;
}

/** What a person does with a box: what is typed in it, whether its list is open, and what is picked out there. */
class BoxState {
	private readonly props: BoxProps;
	private readonly typed = createSignal<string | null>(null);
	private readonly opened = createSignal(false);
	private readonly picked = createSignal(-1);

	constructor(props: BoxProps) {
		this.props = props;
	}

	readonly choices = () => this.props.groups.flatMap((group) => group.choices);
	readonly text = () => this.typed[0]() ?? this.props.value;
	readonly isOpen = () => this.opened[0]();
	/** The place in the list of the choice picked out, or -1 while none is. */
	readonly active = () => (this.isOpen() ? this.picked[0]() : -1);

	/** Opens the list with the choice that the box reads picked out, if it is there. */
	readonly show = (): void => {
		this.props.onOpen?.();
		const text = this.text().trim().toLowerCase();
		this.picked[1](this.choices().findIndex((choice) => choice.label.toLowerCase() === text));
		this.opened[1](true);
	};

	readonly reset = (): void => {
		this.typed[1](null);
		this.opened[1](false);
	};

	readonly type = (text: string): void => {
		this.typed[1](text);
		this.show();
	};

	readonly choose = (value: string): void => {
		this.reset();
		this.props.onChoose(value);
	};

	/** Gives the choice picked out in the list, else what is typed, if anything is. */
	private commit(): void {
		const value = this.choices()[this.active()]?.value ?? this.typed[0]();
		if (value === null) this.reset();
		else this.choose(value);
	}

	private step(key: "ArrowDown" | "ArrowUp"): void {
		if (this.isOpen()) this.picked[1](placeAfter(this.active(), this.choices().length, key));
		else this.show();
	}

	readonly press = (event: KeyboardEvent): void => {
		if (event.isComposing) return;
		const keys: Readonly<Record<string, () => void>> = {
			ArrowDown: () => this.step("ArrowDown"),
			ArrowUp: () => this.step("ArrowUp"),
			Enter: () => this.commit(),
			Escape: this.reset,
		};
		if (event.key === "Tab" && this.typed[0]() !== null) this.commit();
		const answer = keys[event.key];
		if (answer === undefined) return;
		event.preventDefault();
		answer();
	};
}

/** Room on each side of a box's arrow that belongs to it, in pixels. */
const AROUND_ARROW = 8;

/** Whether a press falls on the arrow of the box that it is in, or beside it, as browsers give a finger's press there to the text. */
function isOnArrow({
	clientX,
	currentTarget,
}: {
	clientX: number;
	currentTarget: Element;
}): boolean {
	const arrow = currentTarget.querySelector("svg")?.getBoundingClientRect();
	if (arrow === undefined) return false;
	return clientX >= arrow.left - AROUND_ARROW && clientX <= arrow.right + AROUND_ARROW;
}

/** A group's choices under its heading, if it has one. */
function ChoiceGroupItems(props: { label: string; children: JSX.Element }) {
	return (
		<Show when={props.label !== ""} fallback={props.children}>
			<fieldset class="choice-box__group" aria-label={props.label}>
				<p class="choice-box__heading" aria-hidden="true">
					{props.label}
				</p>
				{props.children}
			</fieldset>
		</Show>
	);
}

/** The list under a box. The focus stays in the box, which tells of the choice picked out. */
function ChoiceList(props: {
	id: string;
	label: string;
	groups: readonly ChoiceGroup[];
	state: BoxState;
}) {
	let list: HTMLDivElement | undefined;
	createEffect(() => {
		const { state, id } = props;
		const option = list?.querySelector(`[id="${id}-${state.active()}"]`);
		option?.scrollIntoView({ block: "nearest" });
	});
	const option = (choice: Choice) => {
		const index = props.state.choices().findIndex((each) => each.value === choice.value);
		return (
			<button
				type="button"
				id={`${props.id}-${index}`}
				role="option"
				tabindex="-1"
				aria-selected={index === props.state.active()}
				class="choice-box__option"
				style={choice.style}
				onMouseDown={(event) => event.preventDefault()}
				onClick={() => props.state.choose(choice.value)}
			>
				{choice.label}
			</button>
		);
	};
	return (
		<div
			ref={list}
			id={props.id}
			class="choice-box__list"
			role="listbox"
			tabindex="-1"
			aria-label={props.label}
		>
			<For each={props.groups}>
				{(group) => (
					<ChoiceGroupItems label={group.label}>
						<For each={group.choices}>{option}</For>
					</ChoiceGroupItems>
				)}
			</For>
		</div>
	);
}

/**
 * A box to type a value in or choose one from the list under it (the WAI-ARIA editable combobox).
 * Enter and Tab give what is typed or picked out; leaving the box any other way gives nothing.
 */
export function ChoiceBox(props: BoxProps) {
	const state = new BoxState(props);
	const id = createUniqueId();
	const list = () => (state.isOpen() ? id : undefined);
	const picked = () => (state.active() < 0 ? undefined : `${id}-${state.active()}`);
	let input: HTMLInputElement | undefined;
	/** A press on the box selects its text, to type over, unless it has the focus; one on its arrow opens or closes the list too. */
	const press = (event: MouseEvent & { currentTarget: Element }) => {
		const isOnText = event.target === input && !isOnArrow(event);
		if (props.disabled || (isOnText && document.activeElement === input)) return;
		event.preventDefault();
		input?.focus();
		if (isOnText) return;
		if (state.isOpen()) state.reset();
		else state.show();
	};
	return (
		<div class="choice-box" classList={{ "choice-box--narrow": props.isNarrow }}>
			<div class="choice-box__field" role="none" onMouseDown={press}>
				<input
					ref={input}
					type="text"
					role="combobox"
					autocomplete="off"
					spellcheck={false}
					aria-label={props.label}
					aria-autocomplete="none"
					aria-expanded={state.isOpen()}
					aria-controls={list()}
					aria-activedescendant={picked()}
					disabled={props.disabled}
					value={state.text()}
					onInput={(event) => state.type(event.currentTarget.value)}
					onKeyDown={state.press}
					onFocus={() => input?.select()}
					onBlur={state.reset}
				/>
				<ChevronDown class="choice-box__arrow" size={16} strokeWidth={1.5} aria-hidden="true" />
			</div>
			<Show when={state.isOpen()}>
				<ChoiceList id={id} label={props.label} groups={props.groups} state={state} />
			</Show>
		</div>
	);
}
