import type { HeadlessSession, PressZoom } from "@openware/tool-sdk/headless";
import { createSignal, createUniqueId, For } from "solid-js";
import { LEAST_ZOOM, MOST_ZOOM } from "../../../model/zoom.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { t } from "../../../text.ts";
import { acceptZoom, closeZoom, openingZoom, zooming, zoomSettings } from "../state.ts";
import { PagesGrid } from "./pages-grid.tsx";
import "./zoom-dialog.css";

/** The percentages to choose from. */
const PERCENTS = [200, 100, 75];

/** What a zoom can fit to the window, each with the key of its name. */
const FITS = [
	["page-width", "zoom.page-width"],
	["text-width", "zoom.text-width"],
	["whole-page", "zoom.whole-page"],
	["many-pages", "zoom.many-pages"],
] as const;

interface ChoicesProps {
	readonly settings: PressZoom;
	readonly onChange: (settings: PressZoom) => void;
}

/** The zooms to choose from, as radio buttons. None is on while Per cent holds another. */
function ZoomChoices(props: ChoicesProps) {
	const name = createUniqueId();
	const choosePercent = (percent: number) =>
		props.onChange({ ...props.settings, fit: "none", percent });
	const chooseFit = (fit: PressZoom["fit"]) => {
		const { across, down } = props.settings;
		props.onChange(zoomSettings({ fit, across, down }));
	};
	return (
		<fieldset class="zoom-dialog__choices">
			<legend>{t("zoom.to")}</legend>
			<For each={PERCENTS}>
				{(percent) => (
					<label>
						<input
							type="radio"
							name={name}
							checked={props.settings.fit === "none" && props.settings.percent === percent}
							onChange={() => choosePercent(percent)}
						/>
						{t("zoom.percent", { percent })}
					</label>
				)}
			</For>
			<For each={FITS}>
				{([fit, label]) => (
					<label>
						<input
							type="radio"
							name={name}
							checked={props.settings.fit === fit}
							onChange={() => chooseFit(fit)}
						/>
						{t(label)}
					</label>
				)}
			</For>
		</fieldset>
	);
}

/** Asks for the zoom of the view that is shown, and stays open on a problem with it. */
export function ZoomDialog(props: { session: HeadlessSession }) {
	const [settings, setSettings] = createSignal(openingZoom());
	const typePercent = (percent: number) => setSettings({ ...settings(), fit: "none", percent });
	return (
		<DefineDialog
			open={zooming()}
			title={t("zoom.title")}
			onOpen={() => setSettings(openingZoom())}
			onAccept={() => void acceptZoom(props.session, settings())}
			onClose={closeZoom}
		>
			<div class="zoom-dialog__settings">
				<ZoomChoices settings={settings()} onChange={setSettings} />
				<PagesGrid
					chosen={settings()}
					onChoose={(pages) => setSettings(zoomSettings({ fit: "many-pages", ...pages }))}
				/>
			</div>
			<label class="field zoom-dialog__percent">
				{t("zoom.per-cent")}
				<input
					type="number"
					autofocus
					min={LEAST_ZOOM}
					max={MOST_ZOOM}
					value={settings().percent}
					onFocus={(event) => event.currentTarget.select()}
					onInput={(event) => typePercent(event.currentTarget.valueAsNumber)}
				/>
			</label>
		</DefineDialog>
	);
}
