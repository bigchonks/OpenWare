import { ChevronLeft, ChevronRight, type LucideProps } from "lucide-solid";
import {
	type Component,
	createEffect,
	createResource,
	createSignal,
	on,
	onCleanup,
	Show,
} from "solid-js";
import { screenSheet } from "../../../model/screen-canvas.ts";
import type { SheetSet } from "../../../model/sheets.ts";
import { Tooltip } from "../../../shared/ui/tooltip.tsx";
import { t } from "../../../text.ts";
import { type PrintSettings, previewSheets } from "../state.ts";
import "./page-preview.css";

/** How long the longer side of a page is drawn, and the room left free above and below it, in pixels. */
const LONGEST = 320;
const MARGIN = 16;

/** The page that a preview shows, by its place from 0, for settings that may give fewer pages than those before. */
function pageAt(count: number, wanted: number): number {
	return Math.max(0, Math.min(wanted, count - 1));
}

/** The picture of a page as it prints, which stays until the next one is drawn. */
function PagePicture(props: { set: SheetSet; page: number; label: string }) {
	let picture: HTMLCanvasElement | undefined;
	createEffect(
		on([() => props.set, () => props.page], ([set, page]) => {
			let isShown = true;
			onCleanup(() => {
				isShown = false;
			});
			const sheet = set.sheets[page];
			if (sheet === undefined) return;
			const { width, height } = sheet.size;
			const scale = LONGEST / Math.max(width, height);
			const show = (drawn: HTMLCanvasElement) => {
				if (!isShown || picture === undefined) return;
				picture.width = drawn.width;
				picture.height = drawn.height;
				picture.style.inlineSize = `${width * scale}px`;
				picture.getContext("2d")?.drawImage(drawn, 0, 0);
			};
			// A page that cannot be drawn leaves the one before.
			void screenSheet(sheet, set, scale * window.devicePixelRatio).then(show, () => undefined);
		}),
	);
	return <canvas ref={picture} class="page-preview__page" role="img" aria-label={props.label} />;
}

/** A button that goes to the page before or after. */
function StepButton(props: {
	label: string;
	icon: Component<LucideProps>;
	disabled: boolean;
	onStep: () => void;
}) {
	return (
		<Tooltip text={props.label}>
			{(tip) => (
				<button
					type="button"
					class="icon-button__control"
					aria-label={props.label}
					aria-describedby={tip}
					disabled={props.disabled}
					onClick={() => props.onStep()}
				>
					<props.icon size={20} strokeWidth={1.5} aria-hidden="true" />
				</button>
			)}
		</Tooltip>
	);
}

/** The pages as they print, one at a time. `settings` are undefined while they give no pages. */
export function PagePreview(props: { settings: PrintSettings | undefined }) {
	const [wanted, setWanted] = createSignal(0);
	const [laidOut] = createResource(
		() => props.settings,
		(settings) => previewSheets(settings).catch(() => undefined),
	);
	const set = () => (props.settings === undefined ? undefined : laidOut.latest);
	const count = () => set()?.sheets.length ?? 0;
	const page = () => pageAt(count(), wanted());
	return (
		<section class="page-preview" aria-label={t("print.preview")}>
			<div class="page-preview__room" style={{ "block-size": `${LONGEST + 2 * MARGIN}px` }}>
				<Show when={set()} fallback={<p class="page-preview__none">{t("print.no-pages")}</p>}>
					{(shown) => (
						<PagePicture
							set={shown()}
							page={page()}
							label={t("print.page", { number: page() + 1, count: count() })}
						/>
					)}
				</Show>
			</div>
			<div class="page-preview__pages">
				<StepButton
					label={t("print.previous-page")}
					icon={ChevronLeft}
					disabled={page() === 0}
					onStep={() => setWanted(page() - 1)}
				/>
				<p class="page-preview__number" aria-live="polite">
					<Show when={count() > 0}>{t("print.page", { number: page() + 1, count: count() })}</Show>
				</p>
				<StepButton
					label={t("print.next-page")}
					icon={ChevronRight}
					disabled={page() + 1 >= count()}
					onStep={() => setWanted(page() + 1)}
				/>
			</div>
		</section>
	);
}
