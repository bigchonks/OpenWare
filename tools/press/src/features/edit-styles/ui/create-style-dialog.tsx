import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, Show } from "solid-js";
import { closeStyleDialog, styleDialog } from "../../../model/style-dialogs.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { t } from "../../../text.ts";
import { acceptNew, NOTHING_TYPED, newDraft } from "../state.ts";
import { StyleForm } from "./style-form.tsx";

/** Asks for the name of a new style from the formatting at the cursor, and for its other settings once Modify is pressed. */
export function CreateStyleDialog(props: { session: HeadlessSession }) {
	const [typed, setTyped] = createSignal(NOTHING_TYPED);
	const [isShort, setIsShort] = createSignal(true);
	const open = () => {
		setTyped(NOTHING_TYPED);
		setIsShort(true);
	};
	return (
		<DefineDialog
			open={styleDialog()?.kind === "create"}
			title={t("edit-styles.create-title")}
			isWide={!isShort()}
			others={
				<Show when={isShort()}>
					<button type="button" onClick={() => setIsShort(false)}>
						{t("edit-styles.modify")}
					</button>
				</Show>
			}
			onOpen={open}
			onAccept={() => void acceptNew(props.session, typed())}
			onClose={closeStyleDialog}
		>
			<StyleForm
				read={newDraft}
				typed={typed()}
				isNew={true}
				isShort={isShort()}
				onType={setTyped}
			/>
		</DefineDialog>
	);
}
