import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { AlignmentButtons } from "../features/alignment/index.ts";
import { BulletButtons } from "../features/bullets/index.ts";
import { FormattingMarksButton } from "../features/formatting-marks/index.ts";
import { IndentButtons } from "../features/indents/index.ts";
import { SpacingButton } from "../features/spacing/index.ts";
import type { CommandState } from "../model/command-actions.ts";
import { t } from "../text.ts";
import "./paragraph-toolbar.css";

/** The Paragraph toolbar, which the features that format paragraphs put their buttons in. */
export function ParagraphToolbar(props: { session: HeadlessSession; state: CommandState }) {
	return (
		<div role="toolbar" aria-label={t("toolbar.paragraph")} class="paragraph-toolbar">
			<BulletButtons session={props.session} state={props.state} />
			<IndentButtons session={props.session} state={props.state} />
			<AlignmentButtons session={props.session} state={props.state} />
			<SpacingButton session={props.session} state={props.state} />
			<FormattingMarksButton session={props.session} state={props.state} />
		</div>
	);
}
