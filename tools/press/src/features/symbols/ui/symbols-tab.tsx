import { createMemo, createSignal, For } from "solid-js";
import {
	CODE_KINDS,
	type CodeKind,
	characterOfCode,
	codeOfCharacter,
	unicodeOf,
} from "../../../model/character-codes.ts";
import { createFontSymbols } from "../../../model/font-symbols.ts";
import { shownLooks } from "../../../model/format-text.ts";
import { SymbolFields } from "../../../shared/ui/symbol-fields.tsx";
import { SymbolGrid } from "../../../shared/ui/symbol-grid.tsx";
import { t } from "../../../text.ts";
import { recentSymbols, type SymbolEntry, symbolName } from "../state.ts";
import "./symbols-tab.css";

type Change = (changed: Partial<SymbolEntry>) => void;

/** The code that chooses a character, as it is read now or else as Unicode. */
function entryOf(character: string, from: CodeKind): Pick<SymbolEntry, "code" | "from"> {
	const code = codeOfCharacter(character, from);
	return code === undefined
		? { code: unicodeOf(character), from: "Unicode (hex)" }
		: { code, from };
}

/** The code of the chosen character, and how it is read. */
function CodeFields(props: {
	entry: SymbolEntry;
	character: string;
	onReady: (input: HTMLInputElement) => void;
	onChange: Change;
	onInsert: () => void;
}) {
	const readAs = (from: CodeKind) => {
		const { character } = props;
		const code = character === "" ? undefined : codeOfCharacter(character, from);
		props.onChange({ from, code: code ?? props.entry.code });
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || event.isComposing) return;
		event.preventDefault();
		props.onInsert();
	};
	return (
		<div class="symbols-tab__row">
			<label class="field">
				{t("symbols.code")}
				<input
					ref={(input) => props.onReady(input)}
					type="text"
					autocomplete="off"
					spellcheck={false}
					value={props.entry.code}
					onInput={(event) => props.onChange({ code: event.currentTarget.value })}
					onKeyDown={onKeyDown}
				/>
			</label>
			<label class="field">
				{t("symbols.from")}
				<select
					value={props.entry.from}
					onChange={(event) => {
						const from = CODE_KINDS.find((kind) => kind === event.currentTarget.value);
						if (from !== undefined) readAs(from);
					}}
				>
					<For each={CODE_KINDS}>
						{(kind) => <option value={kind}>{t(`symbols.from-${kind}`)}</option>}
					</For>
				</select>
			</label>
		</div>
	);
}

/** Chooses a symbol among those of a font, the ones used last, or by its code. */
export function SymbolsTab(props: {
	entry: SymbolEntry;
	isOpen: boolean;
	/** Takes the box for the code once it is made. */
	onReady: (input: HTMLInputElement) => void;
	onChange: Change;
	onInsert: () => void;
}) {
	/** The subset last chosen from the list, for the grid to scroll to. */
	const [jump, setJump] = createSignal<{ readonly to: string }>();
	const character = createMemo(() => characterOfCode(props.entry.code, props.entry.from) ?? "");
	const textFont = createMemo(() => shownLooks()[0]?.font ?? "");
	const { family, subsets } = createFontSymbols(
		() => props.entry.font || textFont(),
		() => props.isOpen,
	);
	const characters = createMemo(() => subsets().flatMap((each) => each.characters));
	const subset = createMemo(() => subsets().find((each) => each.characters.includes(character())));
	const choose = (chosen: string) => props.onChange(entryOf(chosen, props.entry.from));
	const chooseSubset = (name: string) => {
		const first = subsets().find((each) => each.name === name)?.characters[0];
		if (first === undefined) return;
		choose(first);
		setJump({ to: first });
	};
	return (
		<>
			<SymbolFields
				font={props.entry.font}
				subsets={subsets()}
				subset={subset()?.name}
				onFont={(font) => props.onChange({ font })}
				onSubset={chooseSubset}
			/>
			<div class="symbols-tab__all">
				<SymbolGrid
					label={t("symbols.symbols")}
					characters={characters()}
					chosen={character()}
					font={family()}
					nameOf={symbolName}
					jump={jump()}
					onChoose={choose}
					onAccept={props.onInsert}
				/>
			</div>
			<div>
				<p class="symbols-tab__label" aria-hidden="true">
					{t("symbols.recent")}
				</p>
				<SymbolGrid
					label={t("symbols.recent")}
					characters={recentSymbols()}
					chosen={character()}
					font={family()}
					isShort={true}
					nameOf={symbolName}
					onChoose={choose}
					onAccept={props.onInsert}
				/>
			</div>
			<CodeFields
				entry={props.entry}
				character={character()}
				onReady={props.onReady}
				onChange={props.onChange}
				onInsert={props.onInsert}
			/>
		</>
	);
}
