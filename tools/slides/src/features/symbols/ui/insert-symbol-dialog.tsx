import { batch, createEffect, createMemo, createResource, createSignal } from "solid-js";
import { characterCode } from "../../../model/character-code.ts";
import { FONTS } from "../../../model/fonts.ts";
import { formatsNow } from "../../../model/format-text.ts";
import { requestFont } from "../../../model/request-font.ts";
import type { Session } from "../../../model/session.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { fontFamily } from "../../../shared/font-family.ts";
import { namedChoices } from "../../../shared/named-choices.ts";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { type GridOption, OptionGrid } from "../../../shared/ui/option-grid.tsx";
import { t } from "../../../text.ts";
import { characterName } from "../logic/character-name.ts";
import { type Subset, subsetOf } from "../logic/subset-of.ts";
import {
	CODE_SYSTEMS,
	type CodeSystem,
	codeOf,
	fontCharacters,
	lastSymbol,
	NORMAL_TEXT,
	recentSymbols,
	setLastSymbol,
	symbolDialog,
	symbolOf,
	systemName,
	UNICODE,
} from "../state.ts";
import "./insert-symbol-dialog.css";

const COLUMNS = 12;
const RECENT_COLUMNS = 10;

/** How many rows of a font's characters show at a time. */
const VISIBLE_ROWS = 5;

/** What a mark that goes over a letter is shown on. */
const MARK_HOLDER = "◌";

/** A character as the dialog shows it. */
function sampleOf(character: string): string {
	return /\p{M}/u.test(character) ? MARK_HOLDER + character : character;
}

/** A character's Unicode name, or the character and its code where Slides knows no name. */
function nameOf(character: string): string {
	const code = characterCode(character);
	return characterName(code) ?? t("symbol.option", { character, code });
}

function optionOf(character: string): GridOption {
	return { id: character, label: nameOf(character), sample: sampleOf(character) };
}

function fontName(font: string): string {
	return font === NORMAL_TEXT ? t("symbol.normal-text") : font;
}

/** The style of characters in a font that Openware has. */
function inFont(family: string): string {
	return `"${family}", sans-serif`;
}

/** The Unicode blocks that some characters are in, in order. */
function subsetsOf(characters: readonly string[]): Subset[] {
	return [...new Set(characters.flatMap((character) => subsetOf(character) ?? []))];
}

/** The dialog's font, and the characters it holds. */
function createFont() {
	const [font, setFont] = createSignal(NORMAL_TEXT);
	const textFont = formatsNow()[0]?.font ?? "";
	const family = createMemo(() => fontFamily(font() === NORMAL_TEXT ? textFont : font()));
	createEffect(() => requestFont(family()));
	// A font that does not load shows no characters; any is still chosen by its code.
	const [characters] = createResource(family, (name) => fontCharacters(name).catch(() => []), {
		initialValue: [],
	});
	return { font, setFont, family, characters: () => characters.latest };
}

/** The character chosen, by its code. */
function createChoice() {
	const [system, setSystem] = createSignal<CodeSystem>(UNICODE);
	const [code, setCode] = createSignal(characterCode(lastSymbol()));
	const character = createMemo(() => symbolOf(code(), system()));
	createEffect(() => {
		const chosen = character();
		if (chosen !== undefined) setLastSymbol(chosen);
	});
	const show = (shown: string | undefined, shownSystem: CodeSystem) =>
		batch(() => {
			setSystem(shownSystem);
			setCode((shown && codeOf(shown, shownSystem)) ?? "");
		});
	return {
		system,
		code,
		character,
		typeCode: setCode,
		/** Chooses a character, whose code shows in Unicode where the system has none for it. */
		choose(chosen: string): void {
			show(chosen, codeOf(chosen, system()) === undefined ? UNICODE : system());
		},
		/** Shows the code of the same character in another system, or none where that has none. */
		chooseSystem: (chosen: CodeSystem) => show(character(), chosen),
	};
}

type Choice = ReturnType<typeof createChoice>;

/** Characters to choose one of, or to insert one of with a double-click. */
function Characters(props: {
	label: string;
	/** The font that they show in. */
	family: string;
	characters: readonly string[];
	columns: number;
	/** How many rows show at a time, unless they all do. */
	visibleRows?: number | undefined;
	choice: Choice;
	onInsert: () => void;
}) {
	const options = createMemo(() => props.characters.map(optionOf));
	return (
		<div style={{ "font-family": inFont(props.family) }}>
			<OptionGrid
				label={props.label}
				options={options()}
				selected={props.choice.character() ?? ""}
				columns={props.columns}
				visibleRows={props.visibleRows}
				onSelect={({ id }) => props.choice.choose(id)}
				onAccept={props.onInsert}
			/>
		</div>
	);
}

/** The font's characters, with the font and the Unicode block to look in. */
function FontCharacters(props: {
	font: ReturnType<typeof createFont>;
	choice: Choice;
	onInsert: () => void;
}) {
	const subsets = createMemo(() => subsetsOf(props.font.characters()));
	const subset = () => {
		const own = subsetOf(props.choice.character() ?? "");
		return own !== undefined && subsets().includes(own) ? own : "";
	};
	const chooseSubset = (chosen: Subset) => {
		const first = props.font.characters().find((character) => subsetOf(character) === chosen);
		if (first !== undefined) props.choice.choose(first);
	};
	return (
		<>
			<div class="insert-symbol-dialog__row">
				<ChoiceField
					label={t("symbol.font")}
					value={props.font.font()}
					choices={namedChoices([NORMAL_TEXT, ...FONTS], fontName)}
					onChange={props.font.setFont}
				/>
				<ChoiceField
					label={t("symbol.subset")}
					value={subset()}
					choices={namedChoices(subsets(), (name) => t(`subset.${name}`))}
					onChange={chooseSubset}
				/>
			</div>
			<Characters
				label={t("symbol.symbols")}
				family={props.font.family()}
				characters={props.font.characters()}
				columns={COLUMNS}
				visibleRows={VISIBLE_ROWS}
				choice={props.choice}
				onInsert={props.onInsert}
			/>
		</>
	);
}

/** The chosen character and its name, and its code, which chooses another when one is typed. */
function ChosenCharacter(props: { family: string; choice: Choice }) {
	const character = () => props.choice.character() ?? "";
	return (
		<>
			<p class="insert-symbol-dialog__chosen">
				<span
					class="insert-symbol-dialog__sample"
					aria-hidden="true"
					style={{ "font-family": inFont(props.family) }}
				>
					{sampleOf(character())}
				</span>
				<span>{character() === "" ? "" : nameOf(character())}</span>
			</p>
			<div class="insert-symbol-dialog__row">
				<label class="field">
					{t("symbol.code")}
					<input
						type="text"
						autocomplete="off"
						spellcheck={false}
						value={props.choice.code()}
						onFocus={(event) => event.currentTarget.select()}
						onInput={(event) => props.choice.typeCode(event.currentTarget.value)}
					/>
				</label>
				<ChoiceField
					label={t("symbol.from")}
					value={props.choice.system()}
					choices={namedChoices(CODE_SYSTEMS, systemName)}
					onChange={props.choice.chooseSystem}
				/>
			</div>
		</>
	);
}

function Settings(props: { session: Session }) {
	const font = createFont();
	const choice = createChoice();
	const [hasInserted, setHasInserted] = createSignal(false);
	const insert = () => {
		const args = { character: choice.code(), from: choice.system(), font: font.font() };
		const onDone = () => setHasInserted(true);
		void symbolDialog.runInPlace(props.session, "insert.symbol", { args, onDone });
	};
	return (
		<div class="insert-symbol-dialog__settings" role="none" onKeyDown={acceptOnEnter(insert)}>
			<FontCharacters font={font} choice={choice} onInsert={insert} />
			<div class="insert-symbol-dialog__recent">
				<p>{t("symbol.recent")}</p>
				<Characters
					label={t("symbol.recent")}
					family={font.family()}
					characters={recentSymbols()}
					columns={RECENT_COLUMNS}
					choice={choice}
					onInsert={insert}
				/>
			</div>
			<ChosenCharacter family={font.family()} choice={choice} />
			<DialogProblem text={symbolDialog.problem()} />
			<DialogButtons>
				<button type="button" class="primary" onClick={insert}>
					{t("symbol.insert")}
				</button>
				<button type="button" onClick={symbolDialog.close}>
					{hasInserted() ? t("pane.close") : t("dialog.cancel")}
				</button>
			</DialogButtons>
		</div>
	);
}

/** Types characters at the text cursor, staying open for the next one. `onClosed` puts the focus back in what is edited. */
export function InsertSymbolDialog(props: { session: Session; onClosed: () => void }) {
	return (
		<ModalDialog
			title={t("symbol.title")}
			class="insert-symbol-dialog"
			isOpen={symbolDialog.isOpen()}
			firstField="input"
			onCancel={symbolDialog.close}
			onClosed={props.onClosed}
		>
			<Settings session={props.session} />
		</ModalDialog>
	);
}
