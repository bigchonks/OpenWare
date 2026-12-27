import { askedQuestion, closeQuestion } from "../model/asked-question.ts";
import { DefineDialog } from "../shared/ui/define-dialog.tsx";
import { t } from "../text.ts";

/** Asks what a command asks before it goes on, which Yes has it do. */
export function QuestionDialog() {
	return (
		<DefineDialog
			open={askedQuestion() !== null}
			title={askedQuestion()?.title ?? ""}
			acceptLabel={t("button.yes")}
			onOpen={() => undefined}
			onAccept={() => askedQuestion()?.accept()}
			onClose={closeQuestion}
		>
			<p>{askedQuestion()?.text}</p>
		</DefineDialog>
	);
}
