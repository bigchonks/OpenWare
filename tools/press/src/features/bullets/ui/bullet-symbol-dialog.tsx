import { FONT_FAMILIES } from "@openware/typesetting";
import { createEffect, createMemo, createSignal, For, type JSX } from "solid-js";
import { faceFor, fontVersion, loadWantedFonts } from "../../../model/fonts.ts";
import { moveInRows } from "../../../shared/move-in-rows.ts";
import { SettingDialog } from "../../../shared/ui/setting-dialog.tsx";
import { t } from "../../../text.ts";
import { symbolSubsets } from "../logic/symbol-subsets.ts";
import { typedCharacter } from "../logic/typed-character.ts";
import "./bullet-symbol-dialog.css";

/** A character chosen as a bullet, with the font that holds it, "" for that of the text. */
export interface ChosenSymbol {
	readonly character: string;
	readonly font: string;
}

function codeOf(character: string): string {
	return (character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0");
}

/** Draws characters in the font they are chosen from. */
function drawnIn(font: string): JSX.CSSProperties {
	return { "font-family": `"${font}"` };
}

/** The characters of a font, which the arrow keys go through. */
function SymbolGrid(props: {
	characters: readonly string[];
	chosen: string;
	font: string;
	onChoose: (character: string) => void;
	onAccept: () => void;
}) {
	let grid: HTMLDivElement | undefined;
	/** The one character that Tab goes to: the chosen one, or the first where that is not among them. */
	const reached = createMemo(() =>
		props.characters.includes(props.chosen) ? props.chosen : props.characters[0],
	);
	createEffect(() => {
		if (props.characters.length === 0) return;
		grid?.querySelector("[aria-selected='true']")?.scrollIntoView({ block: "nearest" });
	});
	const onKeyDown = (event: KeyboardEvent) => {
		const options = [...(grid?.querySelectorAll<HTMLElement>("[role='option']") ?? [])];
		if (!moveInRows(options, event.key)) return;
		event.preventDefault();
		const focused = options.find((option) => option.matches(":focus"));
		props.onChoose(focused?.textContent ?? props.chosen);
	};
	const onOptionKey = (event: KeyboardEvent, character: string) => {
		if (event.key !== "Enter" && event.key !== " ") return;
		event.preventDefault();
		props.onChoose(character);
		if (event.key === "Enter") props.onAccept();
	};
	return (
		<div
			ref={grid}
			class="bullet-symbol-dialog__grid"
			role="listbox"
			tabindex={-1}
			aria-label={t("bullets.symbols")}
			style={drawnIn(props.font)}
			onKeyDown={onKeyDown}
		>
			<For each={props.characters}>
				{(character) => (
					<div
						role="option"
						class="bullet-symbol-dialog__symbol"
						aria-selected={props.chosen === character}
						tabIndex={reached() === character ? 0 : -1}
						onClick={() => props.onChoose(character)}
						onDblClick={() => props.onAccept()}
						onKeyDown={(event) => onOptionKey(event, character)}
					>
						{character}
					</div>
				)}
			</For>
		</div>
	);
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
	const shownFont = () => font() || props.textFont;
	const face = createMemo(() => {
		fontVersion();
		return faceFor({ font: shownFont(), bold: false, italic: false });
	});
	createEffect(() => {
		if (props.open && face().bytes === undefined) void loadWantedFonts();
	});
	const subsets = createMemo(() => {
		if (!props.open || face().bytes === undefined) return [];
		return symbolSubsets((codePoint) => face().advance(codePoint) !== undefined);
	});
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
			<label class="field">
				{t("bullets.symbol-font")}
				<select value={font()} onChange={(event) => setFont(event.currentTarget.value)}>
					<option value="">{t("bullets.normal-text")}</option>
					<For each={FONT_FAMILIES}>{(family) => <option value={family}>{family}</option>}</For>
				</select>
			</label>
			<label class="field">
				{t("bullets.subset")}
				<select onChange={(event) => setSubsetName(event.currentTarget.value)}>
					<For each={subsets()}>
						{(each) => (
							<option value={each.name} selected={each.name === subset()?.name}>
								{t(`bullets.${each.name}`)}
							</option>
						)}
					</For>
				</select>
			</label>
			<SymbolGrid
				characters={subset()?.characters ?? []}
				chosen={character()}
				font={face().family}
				onChoose={setCharacter}
				onAccept={acceptChosen}
			/>
			<label class="field">
				{t("bullets.code")}
				<input
					type="text"
					autocomplete="off"
					spellcheck={false}
					value={codeOf(character())}
					onChange={(event) => {
						typeCode(event.currentTarget.value);
						event.currentTarget.value = codeOf(character());
					}}
				/>
			</label>
		</SettingDialog>
	);
}
