import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createSignal, createUniqueId, For, onCleanup, Show } from "solid-js";
import { problem } from "../../../model/document.ts";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { t } from "../../../text.ts";
import {
	ALIGNMENTS,
	acceptBullet,
	type BulletAlignment,
	type BulletFormat,
	choosePicture,
	closeDefineBullet,
	definingBullet,
	previewPaper,
	shownBullet,
} from "../state.ts";
import { BulletFontDialog } from "./bullet-font-dialog.tsx";
import { BulletPreview } from "./bullet-preview.tsx";
import { BulletSymbolDialog, type ChosenSymbol } from "./bullet-symbol-dialog.tsx";
import "./define-bullet-dialog.css";

/** What the dialog sets. The bullet stays the paragraphs' own until a symbol or a picture is chosen. */
interface Chosen {
	readonly symbol: ChosenSymbol | undefined;
	readonly picture: HeadlessFile | undefined;
	readonly format: BulletFormat;
	readonly alignment: BulletAlignment;
}

const USUAL: Chosen = { symbol: undefined, picture: undefined, format: {}, alignment: "Left" };

/** The command's arguments for what was chosen. */
function settingsOf({ symbol, picture, format, alignment }: Chosen) {
	const files = picture === undefined ? undefined : [picture];
	const character = symbol?.character;
	return { character, font: symbol?.font || undefined, files, format, alignment };
}

/** The address of the picture chosen, let go once another takes its place. */
function pictureAddress(picture: () => HeadlessFile | undefined) {
	const [address, setAddress] = createSignal<string>();
	createEffect(() => {
		const file = picture();
		if (file === undefined) {
			setAddress(undefined);
			return;
		}
		const url = URL.createObjectURL(new Blob([file.bytes.slice()]));
		setAddress(url);
		onCleanup(() => URL.revokeObjectURL(url));
	});
	return address;
}

/** Makes a bullet of a symbol or a picture, and stays open on a problem with it. */
export function DefineBulletDialog(props: { openware: Openware; session: HeadlessSession }) {
	const [chosen, setChosen] = createSignal(USUAL);
	const [asking, setAsking] = createSignal<"symbol" | "font" | null>(null);
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	createEffect(() => {
		if (!definingBullet()) {
			dialog?.close();
			return;
		}
		setChosen(USUAL);
		dialog?.showModal();
	});
	const change = (changed: Partial<Chosen>) => setChosen({ ...chosen(), ...changed });
	const chooseAlignment = (name: string) =>
		change({ alignment: ALIGNMENTS.find((each) => each === name) ?? USUAL.alignment });
	const address = pictureAddress(() => chosen().picture);
	const symbol = (): ChosenSymbol =>
		chosen().symbol ?? { character: shownBullet({}).character, font: "" };
	const takePicture = async () => {
		const picture = await choosePicture(props.openware);
		if (picture !== undefined) change({ picture });
	};
	return (
		<dialog
			ref={dialog}
			class="define-bullet-dialog"
			aria-labelledby={`${id}-title`}
			onCancel={() => closeDefineBullet()}
		>
			<Show when={definingBullet()}>
				<div class="define-bullet-dialog__form">
					<h2 id={`${id}-title`}>{t("bullets.define")}</h2>
					<Show when={problem()}>
						{(message) => (
							<p role="alert" class="notice notice--danger">
								{message()}
							</p>
						)}
					</Show>
					<div class="define-bullet-dialog__sources">
						<button type="button" onClick={() => setAsking("symbol")}>
							{t("bullets.symbol")}
						</button>
						<button type="button" onClick={() => void takePicture()}>
							{t("bullets.picture")}
						</button>
						<button type="button" onClick={() => setAsking("font")}>
							{t("bullets.font")}
						</button>
					</div>
					<label class="field">
						{t("bullets.alignment")}
						<select
							value={chosen().alignment}
							onChange={(event) => chooseAlignment(event.currentTarget.value)}
						>
							<For each={ALIGNMENTS}>
								{(alignment) => <option value={alignment}>{t(`bullets.${alignment}`)}</option>}
							</For>
						</select>
					</label>
					<BulletPreview
						{...symbol()}
						picture={address()}
						format={chosen().format}
						alignment={chosen().alignment}
					/>
					<DialogButtons
						onAccept={() => void acceptBullet(props.session, settingsOf(chosen()))}
						onCancel={closeDefineBullet}
					/>
				</div>
				<BulletSymbolDialog
					open={asking() === "symbol"}
					symbol={symbol()}
					textFont={previewPaper().font}
					onAccept={(taken) => change({ symbol: taken, picture: undefined })}
					onClose={() => setAsking(null)}
				/>
				<BulletFontDialog
					open={asking() === "font"}
					format={chosen().format}
					onAccept={(format) => change({ format })}
					onClose={() => setAsking(null)}
				/>
			</Show>
		</dialog>
	);
}
