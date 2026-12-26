import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import type { ParagraphTab } from "../../../model/paragraph-dialog.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { ParagraphTabs } from "../../../shared/ui/paragraph-tabs.tsx";
import { t } from "../../../text.ts";
import { givenOnly } from "../logic/given-only.ts";
import { acceptFormat, closeFormat, formatDialog, formatOpened, shownParagraph } from "../state.ts";

/** Asks for the paragraph formatting that text is found by, or gets as it is replaced. What is left blank counts for nothing. */
export function FindParagraphDialog(props: { session: HeadlessSession }) {
	const [typed, setTyped] = createSignal<Arguments>({});
	const [tab, setTab] = createSignal<ParagraphTab>("indents");
	const isOpen = () => formatDialog()?.kind === "paragraph";
	const title = () =>
		formatDialog()?.box === "replace"
			? t("advanced-find.replace-paragraph-title")
			: t("advanced-find.paragraph-title");
	const open = () => {
		setTyped({ ...formatOpened().paragraph });
		setTab("indents");
	};
	return (
		<DefineDialog
			open={isOpen()}
			title={title()}
			onOpen={open}
			onAccept={() => void acceptFormat(props.session, { paragraph: typed() })}
			onClose={closeFormat}
		>
			<ParagraphTabs
				settings={shownParagraph(typed())}
				chosen={tab()}
				onChoose={setTab}
				onChange={(changed) => setTyped(givenOnly({ ...typed(), ...changed }))}
			/>
		</DefineDialog>
	);
}
