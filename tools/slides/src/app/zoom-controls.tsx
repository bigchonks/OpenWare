import { Maximize, ZoomIn, ZoomOut } from "lucide-solid";
import { createUniqueId } from "solid-js";
import { ZoomSlider } from "../features/zoom/index.ts";
import type { Session } from "../model/session.ts";
import { currentZoom } from "../model/zoom.ts";
import { Tooltip } from "../shared/ui/tooltip.tsx";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import type { MenuAction } from "./menu-list.tsx";
import "./zoom-controls.css";

/** The status bar's zoom: the buttons around the slider, the zoom in per cent, which opens the Zoom dialog, and the button that fits the slide. */
export function ZoomControls(props: {
	session: Session;
	actions: Readonly<Record<"zoomIn" | "zoomOut" | "choose" | "fit", MenuAction>>;
}) {
	const level = createUniqueId();
	const isDisabled = () => props.actions.choose.disabled ?? false;
	return (
		<div class="zoom-controls icon-button--small">
			<IconButton action={props.actions.zoomOut} icon={ZoomOut} />
			<Tooltip text={t("view.zoom")}>
				{(tip) => <ZoomSlider session={props.session} disabled={isDisabled()} describedBy={tip} />}
			</Tooltip>
			<IconButton action={props.actions.zoomIn} icon={ZoomIn} />
			<button
				type="button"
				class="zoom-controls__level"
				aria-describedby={level}
				disabled={isDisabled()}
				onClick={() => props.actions.choose.run()}
			>
				{/* The button is named Zoom level alone: the zoom it shows is its description. */}
				<span class="visually-hidden">{t("zoom.level")}</span>
				<span id={level} aria-hidden="true">
					{t("zoom.percent", { percent: currentZoom().percent })}
				</span>
			</button>
			<IconButton action={{ ...props.actions.fit, label: t("zoom.fit-slide") }} icon={Maximize} />
		</div>
	);
}
