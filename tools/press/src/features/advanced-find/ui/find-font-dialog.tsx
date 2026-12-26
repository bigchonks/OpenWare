import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { FONT_FAMILIES } from "@openware/typesetting";
import { createSignal, createUniqueId, For } from "solid-js";
import { colourChoices } from "../../../model/colour-choices.ts";
import type { Arguments } from "../../../model/command.ts";
import { FONT_SIZES } from "../../../model/font-sizes.ts";
import { FONT_STYLE_NAMES, TEXT_SWITCHES, UNDERLINE_NAMES } from "../../../model/text-settings.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { OwnChoice } from "../../../shared/ui/own-choice.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { givenOnly } from "../logic/given-only.ts";
import { acceptFormat, closeFormat, formatDialog, formatOpened } from "../state.ts";
import "./find-font-dialog.css";

/** A setting with a list, by the name the command takes, and what it can be. */
interface FontChoice {
	readonly name: string;
	readonly label: string;
	readonly choices: readonly { readonly value: string; readonly label: string }[];
}

function fontChoices(): FontChoice[] {
	const families = [...FONT_FAMILIES].sort((one, other) => one.localeCompare(other, "en"));
	return [
		{
			name: "font",
			label: t("advanced-find.font-name"),
			choices: families.map((value) => ({ value, label: value })),
		},
		{
			name: "style",
			label: t("advanced-find.font-style"),
			choices: FONT_STYLE_NAMES.map((value) => ({
				value,
				label: t(`advanced-find.style-${value}`),
			})),
		},
		{
			name: "size",
			label: t("advanced-find.size"),
			choices: FONT_SIZES.map((size) => ({ value: String(size), label: String(size) })),
		},
		{ name: "colour", label: t("advanced-find.colour"), choices: colourChoices() },
		{
			name: "underline",
			label: t("advanced-find.underline"),
			choices: UNDERLINE_NAMES.map((value) => ({
				value,
				label: t(`advanced-find.underline-${value}`),
			})),
		},
	];
}

/** The settings of the dialog, each blank until it is chosen. */
function FontSettings(props: { typed: Arguments; onType: (typed: Arguments) => void }) {
	const id = createUniqueId();
	const change = (changed: Arguments) => props.onType(givenOnly({ ...props.typed, ...changed }));
	const isOn = (name: string) => {
		const value = props.typed[name];
		return typeof value === "boolean" ? value : null;
	};
	const choose = (name: string, value: string) =>
		change({ [name]: name === "size" && value !== "" ? Number(value) : value });
	return (
		<div class="find-font-dialog">
			<div class="find-font-dialog__choices">
				<For each={fontChoices()}>
					{({ name, label, choices }) => (
						<OwnChoice
							label={label}
							unset={t("advanced-find.any")}
							value={String(props.typed[name] ?? "")}
							choices={choices}
							onChoose={(value) => choose(name, value)}
						/>
					)}
				</For>
			</div>
			<fieldset class="find-font-dialog__effects" aria-labelledby={id}>
				<legend id={id}>{t("advanced-find.effects")}</legend>
				<For each={TEXT_SWITCHES}>
					{(name) => (
						<TickBox
							label={t(`advanced-find.${name}`)}
							checked={isOn(name)}
							onChange={(on) => change({ [name]: on })}
						/>
					)}
				</For>
			</fieldset>
		</div>
	);
}

/** Asks for the font that text is found by, or gets as it is replaced. What is left blank counts for nothing. */
export function FindFontDialog(props: { session: HeadlessSession }) {
	const [typed, setTyped] = createSignal<Arguments>({});
	const isOpen = () => formatDialog()?.kind === "font";
	const title = () =>
		formatDialog()?.box === "replace"
			? t("advanced-find.replace-font-title")
			: t("advanced-find.font-title");
	return (
		<DefineDialog
			open={isOpen()}
			title={title()}
			onOpen={() => setTyped(formatOpened().font ?? {})}
			onAccept={() => void acceptFormat(props.session, { font: typed() })}
			onClose={closeFormat}
		>
			<FontSettings typed={typed()} onType={setTyped} />
		</DefineDialog>
	);
}
