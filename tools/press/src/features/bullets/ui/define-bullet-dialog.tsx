import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createSignal, onCleanup } from "solid-js";
import {
	type LabelAlignment,
	type LabelFormat,
	previewPaper,
} from "../../../model/label-format.ts";
import { AlignmentField } from "../../../shared/ui/alignment-field.tsx";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { LabelFontDialog } from "../../../shared/ui/label-font-dialog.tsx";
import { LabelPreview } from "../../../shared/ui/label-preview.tsx";
import { t } from "../../../text.ts";
import {
	acceptBullet,
	choosePicture,
	closeDefineBullet,
	definingBullet,
	shownBullet,
} from "../state.ts";
import { BulletSymbolDialog, type ChosenSymbol } from "./bullet-symbol-dialog.tsx";
import "./define-bullet-dialog.css";

/** What the dialog sets. The bullet stays the paragraphs' own until a symbol or a picture is chosen. */
interface Chosen {
	readonly symbol: ChosenSymbol | undefined;
	readonly picture: HeadlessFile | undefined;
	readonly format: LabelFormat;
	readonly alignment: LabelAlignment;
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

/** How many items the preview shows. */
const ITEMS = 3;

/** Makes a bullet of a symbol or a picture, and stays open on a problem with it. */
export function DefineBulletDialog(props: { openware: Openware; session: HeadlessSession }) {
	const [chosen, setChosen] = createSignal(USUAL);
	const [asking, setAsking] = createSignal<"symbol" | "font" | null>(null);
	const change = (changed: Partial<Chosen>) => setChosen({ ...chosen(), ...changed });
	const address = pictureAddress(() => chosen().picture);
	const symbol = (): ChosenSymbol =>
		chosen().symbol ?? { character: shownBullet({}).character, font: "" };
	const takePicture = async () => {
		const picture = await choosePicture(props.openware);
		if (picture !== undefined) change({ picture });
	};
	return (
		<DefineDialog
			open={definingBullet()}
			title={t("bullets.define")}
			onOpen={() => setChosen(USUAL)}
			onAccept={() => void acceptBullet(props.session, settingsOf(chosen()))}
			onClose={closeDefineBullet}
			nested={
				<>
					<BulletSymbolDialog
						open={asking() === "symbol"}
						symbol={symbol()}
						textFont={previewPaper().font}
						onAccept={(taken) => change({ symbol: taken, picture: undefined })}
						onClose={() => setAsking(null)}
					/>
					<LabelFontDialog
						open={asking() === "font"}
						format={chosen().format}
						onAccept={(format) => change({ format })}
						onClose={() => setAsking(null)}
					/>
				</>
			}
		>
			<div class="define-bullet-dialog__sources">
				<button type="button" onClick={() => setAsking("symbol")}>
					{t("bullets.symbol")}
				</button>
				<button type="button" onClick={() => void takePicture()}>
					{t("bullets.picture")}
				</button>
				<button type="button" onClick={() => setAsking("font")}>
					{t("list-label.font")}
				</button>
			</div>
			<AlignmentField
				alignment={chosen().alignment}
				onChoose={(alignment) => change({ alignment })}
			/>
			<LabelPreview
				labels={Array.from({ length: ITEMS }, () => symbol().character)}
				picture={address()}
				format={{ ...chosen().format, font: symbol().font || undefined }}
				alignment={chosen().alignment}
			/>
		</DefineDialog>
	);
}
