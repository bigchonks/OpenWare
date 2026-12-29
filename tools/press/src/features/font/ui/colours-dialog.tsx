import { createEffect, createSignal, createUniqueId, Show } from "solid-js";
import { closeColours, colourRequest } from "../../../model/colour-request.ts";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { DialogTabs } from "../../../shared/ui/dialog-tabs.tsx";
import { SliderField } from "../../../shared/ui/slider-field.tsx";
import { t } from "../../../text.ts";
import { CustomColour } from "./custom-colour.tsx";
import { StandardColours } from "./standard-colours.tsx";
import "./colours-dialog.css";

const TABS = ["standard", "custom"] as const;

type Tab = (typeof TABS)[number];

/** A colour of the preview with its name. */
function Sample(props: { name: string; colour: string }) {
	return (
		<span>
			{props.name}
			<span class="colours-dialog__sample" style={{ "background-color": props.colour }} />
		</span>
	);
}

/** Asks for any colour, one of a honeycomb or one of the user's own, and hands it to what opened it. */
export function ColoursDialog() {
	const [tab, setTab] = createSignal<Tab>("standard");
	const [colour, setColour] = createSignal("#000000");
	const [transparency, setTransparency] = createSignal(0);
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	createEffect(() => {
		const request = colourRequest();
		if (request === null) {
			dialog?.close();
			return;
		}
		setColour(request.current);
		setTransparency(request.transparency ?? 0);
		dialog?.showModal();
	});
	const accept = () => {
		const request = colourRequest();
		closeColours();
		request?.choose(colour(), transparency());
	};
	return (
		<dialog
			ref={dialog}
			class="colours-dialog"
			aria-labelledby={`${id}-title`}
			onCancel={() => closeColours()}
		>
			<div class="colours-dialog__content">
				<h2 id={`${id}-title`}>{t("colours.title")}</h2>
				<DialogTabs
					id={id}
					labelledBy={`${id}-title`}
					tabs={TABS.map((key) => ({ key, label: t(`colours.${key}`) }))}
					chosen={tab()}
					onChoose={setTab}
				/>
				<div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${tab()}`}>
					<Show when={colourRequest()}>
						<Show
							when={tab() === "standard"}
							fallback={<CustomColour colour={colour()} onChange={setColour} onAccept={accept} />}
						>
							<StandardColours colour={colour()} onChoose={setColour} onAccept={accept} />
						</Show>
					</Show>
				</div>
				<Show when={colourRequest()?.transparency !== undefined}>
					<SliderField
						label={t("colours.transparency")}
						range={[0, 100]}
						unit={t("colours.percent")}
						value={transparency()}
						onType={setTransparency}
						onChange={setTransparency}
					/>
				</Show>
				<div class="colours-dialog__end">
					<p class="colours-dialog__preview">
						<Sample name={t("colours.new")} colour={colour()} />
						<Sample name={t("colours.current")} colour={colourRequest()?.current ?? colour()} />
					</p>
					<DialogButtons onAccept={accept} onCancel={closeColours} />
				</div>
			</div>
		</dialog>
	);
}
