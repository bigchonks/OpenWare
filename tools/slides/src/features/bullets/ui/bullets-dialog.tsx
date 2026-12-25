import type { Openware } from "@openware/tool-sdk";
import { createMemo, createSignal, type JSX, Show } from "solid-js";
import { codedCharacter } from "../../../model/character-code.ts";
import { currentSlide } from "../../../model/document.ts";
import { paragraphsNow } from "../../../model/format-paragraphs.ts";
import { shownColour } from "../../../model/palette.ts";
import type { Session } from "../../../model/session.ts";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { OptionGrid } from "../../../shared/ui/option-grid.tsx";
import { TabList } from "../../../shared/ui/tab-list.tsx";
import { t } from "../../../text.ts";
import {
	AUTOMATIC,
	bulletsDialog,
	choosePicture,
	galleryStyles,
	isNumbering,
	type ListSettings,
	placeholderList,
	type ShownList,
	SIZE_RANGE,
	START_RANGE,
	shownList,
} from "../state.ts";
import { type ChosenSymbol, SymbolDialog } from "./symbol-dialog.tsx";
import "./bullets-dialog.css";

type Tab = "bullet" | "number";

/** What is counted in percent of the text's size. */
const PERCENT = { name: "percent", points: 1, step: 1 } as const;
const PANEL = "bullets-panel";

/** Makes the button that opens the colours, given what takes the name of the one chosen. */
export type ColourMenu = (current: string, choose: (colour: string) => void) => JSX.Element;

/** What the parts of the dialog show and change. */
interface PartProps {
	settings: ShownList;
	onType: (typed: ListSettings) => void;
}

/** The colour that a bullet of the colour named `name` shows on the slide, as #RRGGBB. */
function sampleColour(name: string): string | undefined {
	const slide = currentSlide();
	if (name === "" || slide === undefined) return undefined;
	const [paragraph] = paragraphsNow();
	const text = paragraph?.runs[0] ?? paragraph?.end;
	return name === AUTOMATIC ? text?.colour.hex : shownColour(name, slide.colours);
}

/** The size and colour, which bullets and numbers both have, and on the Numbered tab the first number. */
function LookFields(props: PartProps & { tab: Tab; colourMenu: ColourMenu }) {
	const colour = () => sampleColour(props.settings.colour);
	const chooseStart = (startAt: number | undefined) => {
		const isNumbered = isNumbering(props.settings.style);
		props.onType(isNumbered ? { startAt } : { startAt, style: "1. 2. 3." });
	};
	return (
		<div class="bullets-dialog__look">
			<NumberField
				label={t("list.size")}
				value={props.settings.size}
				{...SIZE_RANGE}
				unit={PERCENT}
				disabled={props.settings.style === "None"}
				onChange={(size) => props.onType({ size })}
			/>
			<div class="bullets-dialog__colour">
				{props.colourMenu(colour() ?? "", (name) => props.onType({ colour: name }))}
				<span class="bullets-dialog__swatch" style={{ "background-color": colour() }} />
			</div>
			<Show when={props.tab === "number"}>
				<NumberField
					label={t("list.start-at")}
					value={props.settings.startAt}
					{...START_RANGE}
					step={1}
					onChange={chooseStart}
				/>
			</Show>
		</div>
	);
}

/** The bullets that no gallery offers: a picture, or any character. */
function OtherBullets(props: {
	settings: ShownList;
	onPicture: () => void;
	onCustomise: () => void;
}) {
	return (
		<div class="bullets-dialog__others">
			<button type="button" onClick={() => props.onPicture()}>
				{t("bullets.picture")}
			</button>
			<button type="button" onClick={() => props.onCustomise()}>
				{t("bullets.customise")}
			</button>
			<span class="bullets-dialog__character" aria-hidden="true">
				{codedCharacter(props.settings.character)}
			</span>
		</div>
	);
}

/** The dialog's settings, which start as the paragraphs have them. Only those a person changes are applied. */
function Settings(props: {
	openware: Openware;
	session: Session;
	colourMenu: ColourMenu;
	typed: ListSettings;
	onType: (typed: ListSettings) => void;
	onReset: () => void;
	onCustomise: () => void;
}) {
	const settings = createMemo(() => shownList(props.typed));
	const [tab, setTab] = createSignal<Tab>(isNumbering(shownList().style) ? "number" : "bullet");
	const styles = createMemo(() =>
		galleryStyles(tab()).map(({ name, label, sample }) => ({ id: name, name, label, sample })),
	);
	const chooseStyle = (id: string) => {
		const style = styles().find((each) => each.id === id)?.name;
		props.onType({ style, character: undefined, font: undefined });
	};
	const accept = () =>
		void bulletsDialog.run(props.session, "format.bullets-numbering", { ...props.typed });
	// The tool's frame lets no form submit, so Enter applies the settings by itself.
	const press = (event: KeyboardEvent) => {
		const isField =
			event.target instanceof HTMLElement && event.target.matches("input, [role='option']");
		if (event.key === "Enter" && isField) accept();
	};
	return (
		<div class="bullets-dialog__settings" role="none" onKeyDown={press}>
			<TabList
				label={t("list.title")}
				tabs={[
					{ id: "bullet", label: t("bullets.bulleted") },
					{ id: "number", label: t("numbering.numbered") },
				]}
				selected={tab()}
				panel={PANEL}
				onSelect={setTab}
			/>
			<div
				id={PANEL}
				class="bullets-dialog__settings"
				role="tabpanel"
				aria-labelledby={`${PANEL}-${tab()}`}
			>
				<OptionGrid
					label={t("list.styles")}
					options={styles()}
					selected={settings().style}
					columns={4}
					showsLabels
					onSelect={({ id }) => chooseStyle(id)}
				/>
				<LookFields
					settings={settings()}
					onType={props.onType}
					tab={tab()}
					colourMenu={props.colourMenu}
				/>
				<Show when={tab() === "bullet"}>
					<OtherBullets
						settings={settings()}
						onPicture={() => void choosePicture(props.openware, props.session)}
						onCustomise={props.onCustomise}
					/>
				</Show>
			</div>
			<DialogProblem text={bulletsDialog.problem()} />
			<OkCancel onOk={accept} onCancel={bulletsDialog.close}>
				<button type="button" class="bullets-dialog__reset" onClick={() => props.onReset()}>
					{t("list.reset")}
				</button>
			</OkCancel>
		</div>
	);
}

/** Asks for the bullet or numbering of the paragraphs. `colourMenu` opens the colours, and `onClosed` puts the focus back where it was. */
export function BulletsDialog(props: {
	openware: Openware;
	session: Session;
	colourMenu: ColourMenu;
	onClosed: () => void;
}) {
	const [typed, setTyped] = createSignal<ListSettings>({});
	const [isCustomising, setCustomising] = createSignal(false);
	const type = (changed: ListSettings) => setTyped((before) => ({ ...before, ...changed }));
	const insert = (chosen: ChosenSymbol) => {
		type({ ...chosen, style: undefined });
		setCustomising(false);
	};
	const close = () => {
		setTyped({});
		props.onClosed();
	};
	return (
		<>
			<ModalDialog
				title={t("list.title")}
				class="bullets-dialog"
				isOpen={bulletsDialog.isOpen()}
				firstField="[role='option'][tabindex='0']"
				onCancel={bulletsDialog.close}
				onClosed={close}
			>
				<Settings
					openware={props.openware}
					session={props.session}
					colourMenu={props.colourMenu}
					typed={typed()}
					onType={type}
					onReset={() => setTyped(placeholderList())}
					onCustomise={() => setCustomising(true)}
				/>
			</ModalDialog>
			<SymbolDialog
				isOpen={isCustomising()}
				onInsert={insert}
				onCancel={() => setCustomising(false)}
			/>
		</>
	);
}
