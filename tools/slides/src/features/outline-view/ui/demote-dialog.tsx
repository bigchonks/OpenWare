import type { Session } from "../../../model/session.ts";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { t } from "../../../text.ts";
import { answerDemote, isAskingDemote } from "../state.ts";
import "./demote-dialog.css";

/** Asks whether a slide may go with its notes and graphics as its title is demoted. `onClosed` puts the focus back where it was. */
export function DemoteDialog(props: { session: Session; onClosed: () => void }) {
	return (
		<ModalDialog
			title={t("outline-view.demote")}
			class="demote-dialog"
			isOpen={isAskingDemote()}
			firstField="button"
			onCancel={() => answerDemote(props.session, false)}
			onClosed={props.onClosed}
		>
			<p>{t("outline-view.demote-question")}</p>
			<OkCancel
				onOk={() => answerDemote(props.session, true)}
				onCancel={() => answerDemote(props.session, false)}
			/>
		</ModalDialog>
	);
}
