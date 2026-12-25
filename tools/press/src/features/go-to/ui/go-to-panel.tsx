import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { batch, createSignal, type JSX } from "solid-js";
import type { ItemKind } from "../../../model/browsing.ts";
import { SuggestBox } from "../../../shared/ui/suggest-box.tsx";
import { t } from "../../../text.ts";
import { goBeside, goToTyped, namesOf } from "../state.ts";
import { ItemList } from "./item-list.tsx";
import "./go-to-panel.css";

/** The Go To tab of the Find and Replace dialog: the kinds of item, the box for a number or a name, and the buttons that go there. */
export function GoToPanel(props: {
	session: HeadlessSession;
	/** What shows the problem that the last command met. */
	notice: JSX.Element;
	/** Takes the box once it is made. */
	onReady: (input: HTMLInputElement) => void;
	onClose: () => void;
}) {
	const [kind, setKind] = createSignal<ItemKind>("Page");
	const [typed, setTyped] = createSignal("");
	const isEmpty = () => typed().trim() === "";
	const choose = (next: ItemKind) =>
		batch(() => {
			if (next !== kind()) setTyped("");
			setKind(next);
		});
	const goThere = () => goToTyped(props.session, kind(), typed());
	return (
		<>
			<ItemList chosen={kind()} onChoose={choose} />
			<SuggestBox
				label={t(`go-to.enter-${kind()}`)}
				value={typed()}
				suggestions={namesOf(kind())}
				onReady={props.onReady}
				onType={setTyped}
				onEnter={goThere}
			/>
			<p class="go-to-panel__hint">{t("go-to.hint")}</p>
			{props.notice}
			<div class="go-to-panel__buttons">
				<button
					type="button"
					disabled={!isEmpty()}
					onClick={() => goBeside(props.session, kind(), -1)}
				>
					{t("go-to.previous")}
				</button>
				<button
					type="button"
					class="primary"
					onClick={() => (isEmpty() ? goBeside(props.session, kind(), 1) : goThere())}
				>
					{isEmpty() ? t("go-to.next") : t("go-to.go")}
				</button>
				<button type="button" onClick={() => props.onClose()}>
					{t("go-to.close")}
				</button>
			</div>
		</>
	);
}
