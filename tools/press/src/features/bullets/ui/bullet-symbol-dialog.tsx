import { createMemo, createSignal } from "solid-js";
import { unicodeOf } from "../../../model/character-codes.ts";
import { createFontSymbols } from "../../../model/font-symbols.ts";
import { SettingDialog } from "../../../shared/ui/setting-dialog.tsx";
import { SymbolFields } from "../../../shared/ui/symbol-fields.tsx";
import { SymbolGrid } from "../../../shared/ui/symbol-grid.tsx";
import { t } from "../../../text.ts";
import { typedCharacter } from "../logic/typed-character.ts";

/** A character chosen as a bullet, with the font that holds it, "" for that of the text. */
export interface ChosenSymbol {
	readonly character: string;
	readonly font: string;
}

/** Asks for the character of a bullet, one of a font's or one by its code. */
export function BulletSymbolDialog(props: {
	open: boolean;
	symbol: ChosenSymbol;
	/** The font of the text beside the bullet. */
	textFont: string;
	onAccept: (symbol: ChosenSymbol) => void;
	onClose: () => void;
}) {
	const [character, setCharacter] = createSignal("");
	const [font, setFont] = createSignal("");
	/** The subset chosen from the list, "" for the one that holds the character. */
	const [subsetName, setSubsetName] = createSignal("");
	const fill = () => {
		setCharacter(props.symbol.character);
		setFont(props.symbol.font);
		setSubsetName("");
	};
	const { family, subsets } = createFontSymbols(
		() => font() || props.textFont,
		() => props.open,
	);
	const subset = createMemo(
		() =>
			subsets().find((each) => each.name === subsetName()) ??
			subsets().find((each) => each.characters.includes(character())) ??
			subsets()[0],
	);
	const typeCode = (code: string) => {
		const held = subsets().flatMap((each) => each.characters);
		const typed = typedCharacter(code, held);
		if (typed === undefined) return;
		setCharacter(typed);
		setSubsetName("");
	};
	const accept = () => props.onAccept({ character: character(), font: font() });
	const acceptChosen = () => {
		accept();
		props.onClose();
	};
	return (
		<SettingDialog
			open={props.open}
			title={t("bullets.symbol")}
			isWide={true}
			onOpen={fill}
			onAccept={accept}
			onClose={props.onClose}
		>
			<SymbolFields
				font={font()}
				subsets={subsets()}
				subset={subset()?.name}
				onFont={setFont}
				onSubset={setSubsetName}
			/>
			<SymbolGrid
				label={t("symbols.symbols")}
				characters={subset()?.characters ?? []}
				chosen={character()}
				font={family()}
				onChoose={setCharacter}
				onAccept={acceptChosen}
			/>
			<label class="field">
				{t("symbols.code")}
				<input
					type="text"
					autocomplete="off"
					spellcheck={false}
					value={unicodeOf(character())}
					onChange={(event) => {
						typeCode(event.currentTarget.value);
						event.currentTarget.value = unicodeOf(character());
					}}
				/>
			</label>
		</SettingDialog>
	);
}
