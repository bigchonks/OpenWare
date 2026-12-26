import { FONT_FAMILIES } from "@openware/typesetting";
import { For } from "solid-js";
import type { BlockName, SymbolSubset } from "../../model/symbol-subsets.ts";
import { t } from "../../text.ts";

/** The boxes that choose the font of a symbol, "" standing for that of the text, and the Unicode block to look in. */
export function SymbolFields(props: {
	font: string;
	subsets: readonly SymbolSubset[];
	subset: BlockName | undefined;
	onFont: (font: string) => void;
	onSubset: (name: string) => void;
}) {
	return (
		<>
			<label class="field">
				{t("symbols.font")}
				<select value={props.font} onChange={(event) => props.onFont(event.currentTarget.value)}>
					<option value="">{t("symbols.normal-text")}</option>
					<For each={FONT_FAMILIES}>{(family) => <option value={family}>{family}</option>}</For>
				</select>
			</label>
			<label class="field">
				{t("symbols.subset")}
				<select onChange={(event) => props.onSubset(event.currentTarget.value)}>
					<For each={props.subsets}>
						{({ name }) => (
							<option value={name} selected={name === props.subset}>
								{t(`unicode-block.${name}`)}
							</option>
						)}
					</For>
				</select>
			</label>
		</>
	);
}
