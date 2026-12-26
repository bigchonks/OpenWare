import { ChevronDown } from "lucide-solid";
import { createEffect, createMemo, createSignal, createUniqueId, For, Show } from "solid-js";
import { completedText } from "../completed-text.ts";
import { focusDocument } from "../focus-document.ts";
import "./combo-box.css";
import { ListOption } from "./list-option.tsx";

/** Something a box lists: what choosing it gives, the text shown, and how that is drawn. */
interface Choice {
	readonly value: string;
	readonly label: string;
	/** The CSS properties its text is drawn with. */
	readonly sample?: Readonly<Record<string, string>>;
	/** Whether its text stands on a colour of its own. */
	readonly isOnPaper?: boolean;
}

interface ComboBoxProps {
	readonly label: string;
	/** The value of the selection, "" when it is mixed. */
	readonly value: string;
	/** What the box reads for the value where that is not the value itself. */
	readonly shown?: string;
	readonly groups: readonly { readonly label: string; readonly choices: readonly Choice[] }[];
	readonly disabled: boolean;
	readonly isNarrow?: boolean;
	/** Whether it is a setting of a dialog, which takes each change at once, keeps the focus, and has Enter and Escape for itself while no list is open. */
	readonly isInDialog?: boolean;
	/** Whether what is typed goes on as the first choice that starts so. */
	readonly completes?: boolean;
	readonly onReady?: (input: HTMLInputElement) => void;
	readonly onOpen?: () => void;
	/** Takes the value of a choice, or what was typed when it is none. */
	readonly onChoose: (value: string) => void;
}

function createBoxState(props: ComboBoxProps) {
	const [open, setOpen] = createSignal(false);
	/** The number of the choice the arrow keys are on, or -1 while the text typed counts. */
	const [active, setActive] = createSignal(-1);
	const choices = createMemo(() => props.groups.flatMap((group) => group.choices));
	return { id: createUniqueId(), open, setOpen, active, setActive, choices };
}

type BoxState = ReturnType<typeof createBoxState>;

/** What the keys and the pointer do in a box. */
class BoxControl {
	private readonly props: ComboBoxProps;
	private readonly state: BoxState;
	private input: HTMLInputElement | undefined;
	/** Whether a dialog's box holds what was typed, which stays as it is. */
	private isTyped = false;

	constructor(props: ComboBoxProps, state: BoxState) {
		this.props = props;
		this.state = state;
	}

	attach(input: HTMLInputElement): void {
		this.input = input;
		this.props.onReady?.(input);
	}

	/** Shows a value in place of anything typed. */
	showValue(value: string): void {
		if (this.input !== undefined) this.input.value = value;
	}

	/** Shows the value that the box has now, but for one that a dialog's box got by typing. */
	follow(value: string): void {
		if (!this.isTyped) this.showValue(value);
	}

	show(): void {
		if (this.state.open()) return;
		this.state.setActive(-1);
		this.state.setOpen(true);
		this.props.onOpen?.();
	}

	/** Takes the focus, which selects the text for typing to replace. WebKit's own press would unselect it. */
	press(event: MouseEvent): void {
		if (event.button !== 0 || document.activeElement === this.input) return;
		event.preventDefault();
		this.input?.focus();
	}

	leave(): void {
		this.state.setOpen(false);
		if (this.props.isInDialog !== true) focusDocument();
	}

	choose(value: string): void {
		this.leave();
		this.isTyped = false;
		this.props.onChoose(value);
	}

	/** The key's action, or undefined for a key that is the text's or the dialog's. */
	actionOf(key: string): (() => void) | undefined {
		const isEnding = key === "Enter" || key === "Escape";
		if (this.props.isInDialog && isEnding) {
			// Enter accepts the dialog unless it takes the choice that the arrow keys are on.
			const isLeft = !this.state.open() || (key === "Enter" && this.state.active() < 0);
			return isLeft ? undefined : () => this.leave();
		}
		return new Map([
			["ArrowDown", () => this.moveBy(1)],
			["ArrowUp", () => this.moveBy(-1)],
			["Enter", () => this.accept()],
			["Escape", () => this.leave()],
		]).get(key);
	}

	/** Takes a change of the text: goes on with it where it completes, and hands it to a dialog. */
	type(isTyping: boolean): void {
		this.state.setActive(-1);
		this.complete(isTyping);
		if (this.props.isInDialog !== true) return;
		this.isTyped = true;
		this.props.onChoose(this.typedValue());
	}

	/** Goes on with what is typed as the first choice that starts so, that part selected. */
	private complete(isTyping: boolean): void {
		const { input } = this;
		if (input === undefined || !isTyping || this.props.completes !== true) return;
		const typed = input.value;
		const labels = this.state.choices().map((choice) => choice.label);
		input.value = completedText(typed, labels);
		input.setSelectionRange(typed.length, input.value.length);
	}

	private accept(): void {
		const chosen = this.state.choices()[this.state.active()];
		this.choose(chosen?.value ?? this.typedValue());
	}

	/** What the text in the box stands for: the choice it names, or itself. */
	private typedValue(): string {
		const text = this.input?.value ?? "";
		const small = text.trim().toLowerCase();
		const listed = this.state.choices().find((choice) => choice.label.toLowerCase() === small);
		return listed?.value ?? text;
	}

	private moveBy(step: 1 | -1): void {
		this.show();
		const { choices, active, setActive } = this.state;
		const chosen = choices().findIndex((choice) => choice.value === this.props.value);
		const from = active() < 0 ? chosen : active();
		const start = from < 0 && step < 0 ? 0 : from;
		const next = (start + step + choices().length) % choices().length;
		setActive(next);
		const choice = choices()[next];
		this.showValue(choice?.label ?? "");
		if (this.props.isInDialog !== true || choice === undefined) return;
		this.isTyped = false;
		this.props.onChoose(choice.value);
	}
}

function Option(props: { choice: Choice; state: BoxState; onChoose: () => void }) {
	const number = () => props.state.choices().indexOf(props.choice);
	return (
		<ListOption
			id={`${props.state.id}-${number()}`}
			class="combo-box__option"
			isActive={number() === props.state.active()}
			onChoose={props.onChoose}
		>
			<span
				class="combo-box__sample"
				classList={{ "combo-box__sample--paper": props.choice.isOnPaper }}
				style={props.choice.sample}
			>
				{props.choice.label}
			</span>
		</ListOption>
	);
}

/** The choices under the box, in groups under their names. */
function OptionList(props: { box: ComboBoxProps; state: BoxState; control: BoxControl }) {
	return (
		<div
			id={`${props.state.id}-list`}
			role="listbox"
			tabindex="-1"
			class="combo-box__list"
			aria-label={props.box.label}
			hidden={!props.state.open()}
			onMouseDown={(event) => event.preventDefault()}
		>
			<For each={props.state.open() ? props.box.groups : []}>
				{(group) => (
					<>
						<Show when={group.label}>
							<p class="combo-box__heading" aria-hidden="true">
								{group.label}
							</p>
						</Show>
						<For each={group.choices}>
							{(choice) => (
								<Option
									choice={choice}
									state={props.state}
									onChoose={() => props.control.choose(choice.value)}
								/>
							)}
						</For>
					</>
				)}
			</For>
		</div>
	);
}

/** A text box with a list to choose from. Enter takes what it holds, and Escape leaves it as it was. */
export function ComboBox(props: ComboBoxProps) {
	const state = createBoxState(props);
	const control = new BoxControl(props, state);
	const shown = () => props.shown ?? props.value;
	createEffect(() => control.follow(shown()));
	const onKeyDown = (event: KeyboardEvent) => {
		const act = event.isComposing ? undefined : control.actionOf(event.key);
		if (act === undefined) return;
		event.preventDefault();
		if (props.isInDialog) event.stopPropagation();
		act();
	};
	const onBlur = () => {
		state.setOpen(false);
		control.follow(shown());
	};
	const activeId = () =>
		state.open() && state.active() >= 0 ? `${state.id}-${state.active()}` : undefined;
	return (
		<span
			class="combo-box"
			classList={{ "combo-box--narrow": props.isNarrow, "combo-box--field": props.isInDialog }}
		>
			<input
				ref={(input) => control.attach(input)}
				type="text"
				role="combobox"
				class="combo-box__input"
				autocomplete="off"
				spellcheck={false}
				title={props.label}
				aria-label={props.label}
				aria-autocomplete={props.completes ? "inline" : "none"}
				aria-expanded={state.open()}
				aria-controls={`${state.id}-list`}
				aria-activedescendant={activeId()}
				disabled={props.disabled}
				onFocus={(event) => event.currentTarget.select()}
				onMouseDown={(event) => control.press(event)}
				onClick={() => control.show()}
				onInput={(event) => control.type(event.inputType === "insertText")}
				onKeyDown={onKeyDown}
				onBlur={onBlur}
			/>
			<ChevronDown class="combo-box__arrow" size={16} strokeWidth={1.5} aria-hidden="true" />
			<OptionList box={props} state={state} control={control} />
		</span>
	);
}
