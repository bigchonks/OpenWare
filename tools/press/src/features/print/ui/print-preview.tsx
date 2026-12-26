import { ChevronLeft, ChevronRight } from "lucide-solid";
import { createMemo, createResource, createSignal, Show } from "solid-js";
import { type ChosenLayout, chosenSheets, layOutChosen } from "../../../model/chosen-pages.ts";
import type { PageSettings } from "../../../model/pdf-settings.ts";
import { type SketchedSheet, sketchSheet } from "../../../model/sketch-sheet.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { SheetMarks } from "../../../shared/ui/sheet-marks.tsx";
import { t } from "../../../text.ts";
import "./print-preview.css";

/** The sheets that settings print, or none while the page numbers typed so far name no pages. */
function sheetsFor(chosen: ChosenLayout, settings: PageSettings): number[][] {
	try {
		return chosenSheets(chosen, settings);
	} catch {
		return [];
	}
}

/** A sheet as it prints, as large as there is room for. */
function Sheet(props: { sheet: SketchedSheet; name: string }) {
	return (
		<svg
			class="print-preview__sheet"
			role="img"
			aria-label={props.name}
			viewBox={`0 0 ${props.sheet.width} ${props.sheet.height}`}
			style={{ "--print-preview-ratio": props.sheet.width / props.sheet.height }}
		>
			<SheetMarks marks={props.sheet.marks} />
		</svg>
	);
}

/** Shows one after another the sheets that the settings print. */
export function PrintPreview(props: { settings: PageSettings }) {
	const [asked, setAsked] = createSignal(0);
	const range = createMemo((): PageSettings["range"] =>
		props.settings.range === "selection" ? "selection" : "all",
	);
	const markup = createMemo(() => props.settings.markup);
	const [chosen] = createResource(
		() => ({ range: range(), markup: markup() }),
		(settings) => layOutChosen(settings),
	);
	const sheets = createMemo(() => {
		const laidOut = chosen.latest;
		return laidOut === undefined ? [] : sheetsFor(laidOut, props.settings);
	});
	const shown = createMemo(() => Math.max(0, Math.min(asked(), sheets().length - 1)));
	const sheet = createMemo(() => {
		const places = sheets()[shown()];
		const laidOut = chosen.latest;
		return places && laidOut && sketchSheet(laidOut, places, props.settings);
	});
	const name = () => t("print.sheet", { number: shown() + 1, count: sheets().length });
	const step = (label: string, by: 1 | -1) => ({
		label,
		disabled: sheets()[shown() + by] === undefined,
		run: () => void setAsked(shown() + by),
	});
	return (
		<section class="print-preview" aria-label={t("print.preview")}>
			<div class="print-preview__desk">
				<Show
					when={sheet()}
					fallback={<p>{chosen.loading ? t("print.loading") : t("print.no-pages")}</p>}
				>
					{(drawn) => <Sheet sheet={drawn()} name={name()} />}
				</Show>
			</div>
			<div class="print-preview__pages">
				<IconButton
					name={t("print.previous")}
					action={step(t("print.previous"), -1)}
					icon={ChevronLeft}
				/>
				<p aria-live="polite">
					<Show when={sheet()}>{name()}</Show>
				</p>
				<IconButton name={t("print.next")} action={step(t("print.next"), 1)} icon={ChevronRight} />
			</div>
		</section>
	);
}
