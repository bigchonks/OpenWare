import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { List, ListOrdered, PaintBucket } from "lucide-solid";
import { createMemo } from "solid-js";
import { AlignmentButtons } from "../features/alignment/index.ts";
import { BorderIcon, boxActions } from "../features/borders-shading/index.ts";
import { bulletActions } from "../features/bullets/index.ts";
import { FormattingMarksButton } from "../features/formatting-marks/index.ts";
import { IndentButtons } from "../features/indents/index.ts";
import { numberingActions } from "../features/numbering/index.ts";
import { SpacingButton } from "../features/spacing/index.ts";
import type { CommandState } from "../model/command-actions.ts";
import { t } from "../text.ts";
import { SplitButton } from "./split-button.tsx";
import "./paragraph-toolbar.css";

/** The Paragraph toolbar, which the features that format paragraphs put their buttons in. */
export function ParagraphToolbar(props: { session: HeadlessSession; state: CommandState }) {
	const bullets = createMemo(() => bulletActions(props.session, props.state));
	const box = createMemo(() => boxActions(props.session, props.state));
	const numbering = createMemo(() => numberingActions(props.session, props.state));
	return (
		<div role="toolbar" aria-label={t("toolbar.paragraph")} class="paragraph-toolbar">
			<SplitButton actions={bullets()} icon={List} arrow={t("bullets.choose")} />
			<SplitButton actions={numbering()} icon={ListOrdered} arrow={t("numbering.choose")} />
			<IndentButtons session={props.session} state={props.state} />
			<AlignmentButtons session={props.session} state={props.state} />
			<SpacingButton session={props.session} state={props.state} />
			<SplitButton actions={box().shading} icon={PaintBucket} arrow={t("shading.choose")} />
			<SplitButton actions={box().borders} icon={BorderIcon} arrow={t("borders.choose")} />
			<FormattingMarksButton session={props.session} state={props.state} />
		</div>
	);
}
