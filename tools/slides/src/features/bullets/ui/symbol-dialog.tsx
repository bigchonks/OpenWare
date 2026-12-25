import { createSignal } from "solid-js";
import { characterCode, codedCharacter } from "../../../model/character-code.ts";
import { FONTS } from "../../../model/fonts.ts";
import { requestFont } from "../../../model/request-font.ts";
import { fontFamily } from "../../../shared/font-family.ts";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { OptionGrid } from "../../../shared/ui/option-grid.tsx";
import { t } from "../../../text.ts";
import "./symbol-dialog.css";

/** A character chosen as a bullet: its code point in hex and its font, or undefined for the text's. */
export interface ChosenSymbol {
	readonly character: string;
	readonly font: string | undefined;
}

/** The characters offered, which suit a list. Any other is chosen by its code. */
const SYMBOLS = [..."•◦‣⁃▪▫■□◆◇●○◉◎★☆✦✧✓✔✗✘☑☐→⇒➔➢➤►▶▷❖❑❒✱✳–—»›¶§†‡©®€£#*+"];
const COLUMNS = 10;

/** What the choice of the text's own font is called where fonts are listed by name. */
const TEXT_FONT = "text";

function SymbolSettings(props: { onInsert: (chosen: ChosenSymbol) => void; onCancel: () => void }) {
	const [font, setFont] = createSignal(TEXT_FONT);
	const [code, setCode] = createSignal(characterCode(SYMBOLS[0] ?? ""));
	const [problem, setProblem] = createSignal<string | null>(null);
	const character = () => codedCharacter(code().trim());
	const options = SYMBOLS.map((symbol) => {
		const id = characterCode(symbol);
		return { id, label: t("symbol.option", { character: symbol, code: id }), sample: symbol };
	});
	const fonts = () => [
		{ value: TEXT_FONT, label: t("symbol.normal-text") },
		...FONTS.map((name) => ({ value: name as string, label: name })),
	];
	const chooseFont = (name: string) => {
		if (name !== TEXT_FONT) requestFont(fontFamily(name));
		setFont(name);
	};
	const chooseCode = (typed: string) => {
		setProblem(null);
		setCode(typed);
	};
	const insert = () => {
		if (character() === undefined) setProblem(t("problem.character"));
		else {
			const chosen = font() === TEXT_FONT ? undefined : font();
			props.onInsert({ character: code().trim().toUpperCase(), font: chosen });
		}
	};
	const family = () => (font() === TEXT_FONT ? undefined : `"${fontFamily(font())}", sans-serif`);
	return (
		<div class="symbol-dialog__settings">
			<ChoiceField
				label={t("symbol.font")}
				value={font()}
				choices={fonts()}
				onChange={chooseFont}
			/>
			<div style={{ "font-family": family() }}>
				<OptionGrid
					label={t("symbol.symbols")}
					options={options}
					selected={code().trim().toUpperCase()}
					columns={COLUMNS}
					onSelect={({ id }) => chooseCode(id)}
				/>
			</div>
			<div class="symbol-dialog__code">
				<label class="field">
					{t("symbol.code")}
					<input
						value={code()}
						onInput={(event) => chooseCode(event.currentTarget.value)}
						onKeyDown={(event) => event.key === "Enter" && insert()}
					/>
				</label>
				<span class="symbol-dialog__sample" aria-hidden="true" style={{ "font-family": family() }}>
					{character()}
				</span>
			</div>
			<DialogProblem text={problem()} />
			<DialogButtons>
				<button type="button" class="primary" onClick={insert}>
					{t("symbol.insert")}
				</button>
				<button type="button" onClick={() => props.onCancel()}>
					{t("dialog.cancel")}
				</button>
			</DialogButtons>
		</div>
	);
}

/** Asks for a character, which Insert gives to `onInsert`. */
export function SymbolDialog(props: {
	isOpen: boolean;
	onInsert: (chosen: ChosenSymbol) => void;
	onCancel: () => void;
}) {
	return (
		<ModalDialog
			title={t("symbol.title")}
			class="symbol-dialog"
			isOpen={props.isOpen}
			firstField="[role='option'][tabindex='0']"
			onCancel={props.onCancel}
		>
			<SymbolSettings onInsert={props.onInsert} onCancel={props.onCancel} />
		</ModalDialog>
	);
}
