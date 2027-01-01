import type { GuideId, GuidePage } from "./guide-list.ts";

const READ: Record<GuideId, () => Promise<{ default: GuidePage }>> = {
	openware: () => import("virtual:guide/openware"),
	miner: () => import("virtual:guide/miner"),
	"default-miner": () => import("virtual:guide/default-miner"),
	rewards: () => import("virtual:guide/rewards"),
	validator: () => import("virtual:guide/validator"),
	scoring: () => import("virtual:guide/scoring"),
	incentives: () => import("virtual:guide/incentives"),
	architecture: () => import("virtual:guide/architecture"),
};

/** Reads a guide, each of which is a file of its own, so a page loads only the one it shows. */
export const readGuide = async (id: GuideId): Promise<GuidePage> => (await READ[id]()).default;

const COPIED_MS = 2000;

/** Makes the button on each block of code copy it, and say so for a moment. */
export function enableCopying(within: HTMLElement): void {
	for (const button of within.querySelectorAll<HTMLButtonElement>(".guide-code > button")) {
		button.addEventListener("click", async () => {
			await navigator.clipboard.writeText(button.nextElementSibling?.textContent ?? "");
			button.textContent = "Copied";
			setTimeout(() => {
				button.textContent = "Copy";
			}, COPIED_MS);
		});
	}
}

/** Draws the diagrams in an element, from the source each has in `data-diagram`. */
export async function drawDiagrams(within: HTMLElement): Promise<void> {
	const figures = [...within.querySelectorAll<HTMLElement>("[data-diagram]")];
	if (figures.length === 0) return;
	const { default: mermaid } = await import("mermaid");
	const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
	// It measures its labels, so the font they are drawn in has to be there and to be named.
	const fontFamily = '"Inter Variable", system-ui, sans-serif';
	await document.fonts?.load(`16px ${fontFamily}`);
	mermaid.initialize({ startOnLoad: false, theme: dark ? "dark" : "neutral", fontFamily });
	for (const [index, figure] of figures.entries()) {
		const { svg } = await mermaid.render(`diagram-${index}`, figure.dataset.diagram ?? "");
		figure.innerHTML = svg;
		// At its own size, which scrolls where there is no room: made to fit, its text is too small.
		const drawing = figure.querySelector("svg");
		drawing?.style.setProperty("inline-size", `${drawing.viewBox.baseVal.width}px`);
	}
}
