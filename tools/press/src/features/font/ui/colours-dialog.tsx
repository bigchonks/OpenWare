import { createEffect, createSignal, createUniqueId, For, Show } from "solid-js";
import { t } from "../../../text.ts";
import { closeColours, colourRequest } from "../state.ts";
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
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	let tabs: HTMLDivElement | undefined;
	createEffect(() => {
		const request = colourRequest();
		if (request === null) {
			dialog?.close();
			return;
		}
		setColour(request.current);
		dialog?.showModal();
	});
	const accept = () => {
		const request = colourRequest();
		closeColours();
		request?.choose(colour());
	};
	const onTabKey = (event: KeyboardEvent) => {
		if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
		event.preventDefault();
		setTab(tab() === "standard" ? "custom" : "standard");
		tabs?.querySelector<HTMLElement>("[aria-selected='true']")?.focus();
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
				<div ref={tabs} class="colours-dialog__tabs" role="tablist" aria-labelledby={`${id}-title`}>
					<For each={TABS}>
						{(each) => (
							<button
								type="button"
								role="tab"
								id={`${id}-${each}`}
								class="quiet"
								aria-selected={tab() === each}
								aria-controls={`${id}-panel`}
								tabindex={tab() === each ? 0 : -1}
								onClick={() => setTab(each)}
								onKeyDown={onTabKey}
							>
								{t(`colours.${each}`)}
							</button>
						)}
					</For>
				</div>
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
				<div class="colours-dialog__end">
					<p class="colours-dialog__preview">
						<Sample name={t("colours.new")} colour={colour()} />
						<Sample name={t("colours.current")} colour={colourRequest()?.current ?? colour()} />
					</p>
					<div class="colours-dialog__buttons">
						<button type="button" class="primary" onClick={accept}>
							{t("button.ok")}
						</button>
						<button type="button" onClick={() => closeColours()}>
							{t("button.cancel")}
						</button>
					</div>
				</div>
			</div>
		</dialog>
	);
}
