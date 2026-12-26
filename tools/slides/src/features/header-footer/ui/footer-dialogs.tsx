import type { Session } from "../../../model/session.ts";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { t } from "../../../text.ts";
import { dateTimeDialog, headerFooterDialog } from "../state.ts";
import { DateTimeForm } from "./date-time-form.tsx";
import { HeaderFooterForm } from "./header-footer-form.tsx";
import "./footer-dialogs.css";

/** The dialogs that ask which headers and footers slides and pages show, and how to write a date at the text cursor. `onClosed` puts the focus back where it was. */
export function FooterDialogs(props: { session: Session; onClosed: () => void }) {
	return (
		<>
			<ModalDialog
				title={t("header-footer.title")}
				class="header-footer-dialog"
				isOpen={headerFooterDialog.isOpen()}
				firstField="[role='tab'][aria-selected='true']"
				onCancel={headerFooterDialog.close}
				onClosed={props.onClosed}
			>
				<HeaderFooterForm session={props.session} />
			</ModalDialog>
			<ModalDialog
				title={t("date-time.title")}
				class="date-time-dialog"
				isOpen={dateTimeDialog.isOpen()}
				firstField="select"
				onCancel={dateTimeDialog.close}
				onClosed={props.onClosed}
			>
				<DateTimeForm session={props.session} />
			</ModalDialog>
		</>
	);
}
