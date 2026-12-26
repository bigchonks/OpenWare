import type { HeadlessSession } from "@openware/tool-sdk/headless";
import type { JSX } from "solid-js";
import { StyleBox } from "../../../shared/ui/style-box.tsx";
import { t } from "../../../text.ts";
import { chooseStyle, type StyleState, shownStyle } from "../state.ts";
import "./styles-toolbar.css";

/** The Styles toolbar: the box with the style of the selection, and the buttons after it. */
export function StylesToolbar(props: {
	session: HeadlessSession;
	state: StyleState;
	children: JSX.Element;
}) {
	return (
		<div role="toolbar" class="styles-toolbar" aria-label={t("styles.styles")}>
			<StyleBox
				label={t("styles.style")}
				value={props.state.styleBox}
				shown={shownStyle(props.state)}
				disabled={props.state.disabled.includes("style.apply")}
				completes={true}
				onChoose={(style) => chooseStyle(props.session, style)}
			/>
			{props.children}
		</div>
	);
}
