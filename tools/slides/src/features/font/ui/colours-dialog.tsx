import { createEffect, createSignal, For, Show, untrack } from "solid-js";
import {
	answerColour,
	type ColourRequest,
	colourRequest,
	dismissColour,
} from "../../../model/colour-request.ts";
import { type CustomColour, customColour } from "../../../model/custom-colour.ts";
import { hexColour } from "../../../model/named-colour.ts";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { t } from "../../../text.ts";
import { CustomColourFields } from "./custom-colour-fields.tsx";
import { StandardColours } from "./standard-colours.tsx";
import "./colours-dialog.css";

const TABS = ["standard", "custom"] as const;

type Tab = (typeof TABS)[number];

/** The dialog's tabs; the arrow keys go from one to the other. */
function TabList(props: { tab: Tab; onSelect: (tab: Tab) => void }) {
	let list: HTMLDivElement | undefined;
	const press = (event: KeyboardEvent) => {
		if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
		event.preventDefault();
		props.onSelect(props.tab === "standard" ? "custom" : "standard");
		list?.querySelector<HTMLElement>("[aria-selected='true']")?.focus();
	};
	return (
		<div
			ref={list}
			class="colours-dialog__tabs"
			role="tablist"
			aria-label={t("colours.title")}
			onKeyDown={press}
		>
			<For each={TABS}>
				{(tab) => (
					<button
						type="button"
						role="tab"
						id={`colours-tab-${tab}`}
						class="quiet colours-dialog__tab"
						aria-selected={props.tab === tab}
						aria-controls="colours-panel"
						tabindex={props.tab === tab ? 0 : -1}
						onClick={() => props.onSelect(tab)}
					>
						{t(`colours.${tab}`)}
					</button>
				)}
			</For>
		</div>
	);
}

/** How transparent the colour is, as a slider and a number that move together. */
function TransparencyField(props: { value: number; onChange: (value: number) => void }) {
	const change = (input: HTMLInputElement) => {
		const value = input.valueAsNumber;
		if (value >= 0 && value <= 100) props.onChange(value);
	};
	return (
		<div class="colours-dialog__transparency">
			<span aria-hidden="true">{t("colours.transparency")}</span>
			<input
				type="range"
				min="0"
				max="100"
				aria-label={t("colours.transparency")}
				value={props.value}
				onInput={(event) => change(event.currentTarget)}
			/>
			<input
				type="number"
				min="0"
				max="100"
				aria-label={t("colours.transparency")}
				value={props.value}
				onInput={(event) => change(event.currentTarget)}
			/>
			<span aria-hidden="true">%</span>
		</div>
	);
}

/** A colour with its name beside it. */
function Preview(props: { label: string; hex: string; transparency: number }) {
	return (
		<div class="colours-dialog__preview">
			<span
				class="colours-dialog__sample"
				style={{ "background-color": props.hex, opacity: 1 - props.transparency / 100 }}
			/>
			{props.label}
		</div>
	);
}

/** The dialog's settings, which start as the colour in use. */
function ColourSettings(props: { request: ColourRequest }) {
	const current = untrack(() => props.request.current);
	const [tab, setTab] = createSignal<Tab>("standard");
	const [colour, setColour] = createSignal(customColour(current));
	/** What Hex reads while it is no colour yet. */
	const [typed, setTyped] = createSignal<string | null>(null);
	const [transparency, setTransparency] = createSignal(0);
	const [hasProblem, setHasProblem] = createSignal(false);
	const change = (changed: CustomColour) => {
		setColour(changed);
		setTyped(null);
		setHasProblem(false);
	};
	const typeHex = (text: string) => {
		const hex = hexColour(text.trim());
		if (hex === undefined) setTyped(text);
		else change(customColour(hex));
	};
	const accept = () => {
		if (typed() === null) answerColour({ colour: colour().hex, transparency: transparency() });
		else {
			setTab("custom");
			setHasProblem(true);
		}
	};
	return (
		<div class="colours-dialog__settings">
			<TabList tab={tab()} onSelect={setTab} />
			<div
				id="colours-panel"
				class="colours-dialog__panel"
				role="tabpanel"
				aria-labelledby={`colours-tab-${tab()}`}
			>
				<Show
					when={tab() === "custom"}
					fallback={<StandardColours onChoose={(hex) => change(customColour(hex))} />}
				>
					<CustomColourFields
						colour={colour()}
						hex={typed() ?? colour().hex}
						hasProblem={hasProblem()}
						onChange={change}
						onTypeHex={typeHex}
						onAccept={accept}
					/>
				</Show>
			</div>
			<TransparencyField value={transparency()} onChange={setTransparency} />
			<div class="colours-dialog__previews">
				<Preview label={t("colours.new")} hex={colour().hex} transparency={transparency()} />
				<Preview label={t("colours.current")} hex={current} transparency={0} />
			</div>
			<DialogButtons>
				<button type="button" class="primary" onClick={accept}>
					{t("dialog.ok")}
				</button>
				<button type="button" onClick={dismissColour}>
					{t("dialog.cancel")}
				</button>
			</DialogButtons>
		</div>
	);
}

/** Asks for any colour, for the colour menu whose More Colours opened it. */
export function ColoursDialog() {
	let dialog: HTMLDialogElement | undefined;
	const request = () => {
		const asked = colourRequest();
		return asked?.tool === "dialog" ? asked : null;
	};
	createEffect(() => {
		if (request() === null) dialog?.close();
		else dialog?.showModal();
	});
	return (
		<dialog
			ref={dialog}
			class="colours-dialog"
			aria-labelledby="colours-title"
			onCancel={dismissColour}
		>
			<h2 id="colours-title">{t("colours.title")}</h2>
			<Show when={request()}>{(asked) => <ColourSettings request={asked()} />}</Show>
		</dialog>
	);
}
