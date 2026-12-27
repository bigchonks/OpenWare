import { runCommand, type Session } from "../../../model/session.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { t } from "../../../text.ts";
import "./background-actions.css";

/** What the Format Background pane offers below the fill. Slides does not have what hides the master's graphics and what applies a background to all slides yet, so these never apply. */
export function BackgroundActions(props: { session: Session; canReset: boolean }) {
	return (
		<>
			<CheckField
				label={t("format-background.hide-graphics")}
				checked={false}
				disabled
				onChange={() => undefined}
			/>
			<div class="background-actions">
				<button type="button" disabled>
					{t("format-background.apply-to-all")}
				</button>
				<button
					type="button"
					disabled={!props.canReset}
					onClick={() => runCommand(props.session, "design.reset-background")}
				>
					{t("format-background.reset")}
				</button>
			</div>
		</>
	);
}
