import { ChevronDown } from "lucide-solid";
import { createEffect, createMemo, createSignal, createUniqueId, For, Show } from "solid-js";
import { focusDocument } from "../../../shared/focus-document.ts";
import { completedText } from "../logic/completed-text.ts";
import "./combo-box.css";

/** Something a box lists: what choosing it gives, the text shown, and the font it is drawn in. */
interface Choice {
	readonly value: string;
	readonly label: string;
	readonly font?: string;
}

interface ComboBoxProps {
	readonly label: string;
	/** The value of the selection, "" when it is mixed. */
	readonly value: string;
	readonly groups: readonly { readonly label: string; readonly choices: readonly Choice[] }[];
	readonly disabled: boolean;
	readonly isNarrow?: boolean;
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
		focusDocument();
	}

	choose(value: string): void {
		this.leave();
		this.props.onChoose(value);
	}

	/** The key's action, or undefined for a key that is the text's. */
	actionOf(key: string): (() => void) | undefined {
		return new Map([
			["ArrowDown", () => this.moveBy(1)],
			["ArrowUp", () => this.moveBy(-1)],
			["Enter", () => this.accept()],
			["Escape", () => this.leave()],
		]).get(key);
	}

	/** Goes on with what is typed as the first choice that starts so, that part selected. */
	complete(isTyping: boolean): void {
		this.state.setActive(-1);
		const { input } = this;
		if (input === undefined || !isTyping || this.props.completes !== true) return;
		const typed = input.value;
		const labels = this.state.choices().map((choice) => choice.label);
		input.value = completedText(typed, labels);
		input.setSelectionRange(typed.length, input.value.length);
	}

	private accept(): void {
		const chosen = this.state.choices()[this.state.active()];
		if (chosen === undefined) this.takeText();
		else this.choose(chosen.value);
	}

	/** Takes the text in the box: the choice it names, or itself. */
	private takeText(): void {
		const text = this.input?.value ?? "";
		const small = text.trim().toLowerCase();
		const listed = this.state.choices().find((choice) => choice.label.toLowerCase() === small);
		this.choose(listed?.value ?? text);
	}

	private moveBy(step: 1 | -1): void {
		this.show();
		const { choices, active, setActive } = this.state;
		const chosen = choices().findIndex((choice) => choice.value === this.props.value);
		const from = active() < 0 ? chosen : active();
		const start = from < 0 && step < 0 ? 0 : from;
		const next = (start + step + choices().length) % choices().length;
		setActive(next);
		this.showValue(choices()[next]?.label ?? "");
	}
}

/** Draws a font's name in the font. */
function drawnIn(font: string | undefined): Record<string, string> {
	return font === undefined ? {} : { "font-family": `"${font}"` };
}

function Option(props: { choice: Choice; state: BoxState; onChoose: () => void }) {
	const number = () => props.state.choices().indexOf(props.choice);
	const isActive = () => number() === props.state.active();
	let option: HTMLDivElement | undefined;
	createEffect(() => {
		if (isActive()) option?.scrollIntoView({ block: "nearest" });
	});
	const onMouseDown = (event: MouseEvent) => {
		event.preventDefault();
		if (event.button === 0) props.onChoose();
	};
	return (
		<div
			ref={option}
			id={`${props.state.id}-${number()}`}
			role="option"
			tabIndex={-1}
			class="combo-box__option"
			aria-selected={isActive()}
			style={drawnIn(props.choice.font)}
			onMouseDown={onMouseDown}
		>
			{props.choice.label}
		</div>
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
	createEffect(() => control.showValue(props.value));
	const onKeyDown = (event: KeyboardEvent) => {
		const act = event.isComposing ? undefined : control.actionOf(event.key);
		if (act === undefined) return;
		event.preventDefault();
		act();
	};
	const onBlur = () => {
		state.setOpen(false);
		control.showValue(props.value);
	};
	const activeId = () => (state.active() < 0 ? undefined : `${state.id}-${state.active()}`);
	return (
		<span class="combo-box" classList={{ "combo-box--narrow": props.isNarrow }}>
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
				onInput={(event) => control.complete(event.inputType === "insertText")}
				onKeyDown={onKeyDown}
				onBlur={onBlur}
			/>
			<ChevronDown class="combo-box__arrow" size={16} strokeWidth={1.5} aria-hidden="true" />
			<OptionList box={props} state={state} control={control} />
		</span>
	);
}
