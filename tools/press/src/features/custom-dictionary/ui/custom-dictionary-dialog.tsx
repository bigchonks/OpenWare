import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { customWords } from "../../../model/custom-dictionary.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { NameList } from "../../../shared/ui/name-list.tsx";
import { t } from "../../../text.ts";
import { closeWords, editWords, isEditingWords } from "../state.ts";

/** Lists the words of the user's own dictionary, to add more and delete some. Each change applies at once. */
export function CustomDictionaryDialog(props: { session: HeadlessSession }) {
	const [typed, setTyped] = createSignal("");
	const [chosen, setChosen] = createSignal<string | null>(null);
	let field: HTMLInputElement | undefined;
	const at = () => customWords().indexOf(chosen() ?? "");
	/** Makes the dialog ready for another word. The button that was pressed is disabled then, and would lose the focus. */
	const clear = () => {
		setTyped("");
		setChosen(null);
		field?.focus();
	};
	const add = () => {
		if (typed() !== "") void editWords(props.session, { add: typed() }, clear);
	};
	const drop = () => {
		const word = chosen();
		if (word !== null) void editWords(props.session, { delete: word }, clear);
	};
	return (
		<DefineDialog
			open={isEditingWords()}
			title={t("custom-dictionary.title")}
			acceptLabel={t("custom-dictionary.add")}
			cancelLabel={t("custom-dictionary.close")}
			isIncomplete={typed() === ""}
			others={
				<button type="button" disabled={at() < 0} onClick={drop}>
					{t("custom-dictionary.delete")}
				</button>
			}
			onOpen={clear}
			onAccept={add}
			onClose={closeWords}
		>
			<label class="field">
				{t("custom-dictionary.word")}
				<input
					ref={field}
					type="text"
					autocomplete="off"
					spellcheck={false}
					value={typed()}
					onInput={(event) => setTyped(event.currentTarget.value)}
				/>
			</label>
			<NameList
				label={t("custom-dictionary.list")}
				names={customWords()}
				at={at()}
				onChoose={setChosen}
			/>
		</DefineDialog>
	);
}
