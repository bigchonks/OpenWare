import { createSignal, createUniqueId, For } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { currentZoom, fittedPercent, LEAST_ZOOM, MOST_ZOOM } from "../../../model/zoom.ts";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { t } from "../../../text.ts";
import { zoomDialog } from "../state.ts";
import "./zoom-dialog.css";

/** A zoom in per cent, NaN while Per cent is blank, or "fit" for the one that fits the window. */
type Zoom = number | "fit";

/** The zooms to choose from. */
const CHOICES: readonly Zoom[] = ["fit", 400, 200, 150, 100, 66, 50, 33];

const PER_CENT = { name: "percent", points: 1, step: 1 } as const;

function zoomName(zoom: Zoom): string {
	return zoom === "fit" ? t("zoom.fit") : t("zoom.percent", { percent: zoom });
}

/** What Per cent reads for a zoom: null leaves it blank. */
function shownPercent(zoom: Zoom): number | null {
	if (zoom === "fit") return fittedPercent();
	return Number.isNaN(zoom) ? null : zoom;
}

/** The zooms to choose from as radio buttons. */
function ZoomChoices(props: { chosen: Zoom; onChoose: (zoom: Zoom) => void }) {
	const group = createUniqueId();
	return (
		<fieldset class="zoom-dialog__choices">
			<legend>{t("zoom.to")}</legend>
			<For each={CHOICES}>
				{(zoom) => (
					<label class="zoom-dialog__choice">
						<input
							type="radio"
							name={group}
							checked={props.chosen === zoom}
							onChange={() => props.onChoose(zoom)}
						/>
						{zoomName(zoom)}
					</label>
				)}
			</For>
		</fieldset>
	);
}

/** Asks for the zoom of the view that shows. `onClosed` puts the focus back where it was. The tool's frame lets no form submit, so Enter applies the zoom by itself. */
export function ZoomDialog(props: { session: Session; onClosed: () => void }) {
	/** What a person chose, or null while the dialog shows the zoom it opened with. */
	const [chosen, setChosen] = createSignal<Zoom | null>(null);
	const zoom = (): Zoom => chosen() ?? (currentZoom().fit ? "fit" : currentZoom().percent);
	const accept = () => {
		const asked = zoom();
		const args = asked === "fit" ? { fit: true } : { percent: asked };
		void zoomDialog.run(props.session, "view.zoom", args);
	};
	const press = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
		// Else the browser goes on to press the button that opened the dialog, which gets the focus back.
		event.preventDefault();
		accept();
	};
	const forget = () => {
		setChosen(null);
		props.onClosed();
	};
	return (
		<ModalDialog
			title={t("view.zoom")}
			class="zoom-dialog"
			isOpen={zoomDialog.isOpen()}
			firstField="input:checked, input[type='number']"
			onCancel={zoomDialog.close}
			onClosed={forget}
		>
			<div class="zoom-dialog__settings" role="none" onKeyDown={press}>
				<ZoomChoices chosen={zoom()} onChoose={setChosen} />
				<NumberField
					label={t("zoom.per-cent")}
					value={shownPercent(zoom())}
					least={LEAST_ZOOM}
					most={MOST_ZOOM}
					unit={PER_CENT}
					onChange={(typed) => setChosen(typed ?? Number.NaN)}
				/>
				<DialogProblem text={zoomDialog.problem()} />
				<OkCancel onOk={accept} onCancel={zoomDialog.close} />
			</div>
		</ModalDialog>
	);
}
