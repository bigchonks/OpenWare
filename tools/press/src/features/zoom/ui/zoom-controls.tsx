import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { ZoomIn, ZoomOut } from "lucide-solid";
import { createMemo, createUniqueId } from "solid-js";
import { shownZoom } from "../../../model/shown-zoom.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import type { zoomActions } from "../state.ts";
import { ZoomSlider } from "./zoom-slider.tsx";
import "./zoom-controls.css";

/** The zoom at the end of the status bar: buttons to step it, the slider, and its per cent, which opens the Zoom dialog. */
export function ZoomControls(props: {
	session: HeadlessSession;
	actions: ReturnType<typeof zoomActions>;
}) {
	const percent = createMemo(() => shownZoom().percent);
	const keys = () => props.actions.keys;
	const level = createUniqueId();
	return (
		<div class="zoom-controls">
			<IconButton name={keys().zoomOut.label} action={keys().zoomOut} icon={ZoomOut} />
			<IconButton name={keys().zoomIn.label} action={keys().zoomIn} icon={ZoomIn} />
			<ZoomSlider session={props.session} percent={percent()} />
			<button
				type="button"
				class="quiet zoom-controls__level"
				title={t("zoom.level")}
				aria-describedby={level}
				onClick={() => props.actions.settings.run?.()}
			>
				{/* Its name is Zoom level alone: the zoom that it reads is its description. */}
				<span class="visually-hidden">{t("zoom.level")}</span>
				<span id={level} aria-hidden="true">
					{t("zoom.percent", { percent: percent() })}
				</span>
			</button>
		</div>
	);
}
