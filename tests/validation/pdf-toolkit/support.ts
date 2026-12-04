import { type PdfPageSummary, type PdfSummary, pdfSummary } from "@openware/e2e/documents";
import type {
	HeadlessFile,
	HeadlessSession,
	PdfState,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import { fixture, opened, session } from "../../harness/validation.ts";

export type Pdf = HeadlessSession<PdfState>;

export { fixture };

/** The PDF toolkit with no document open. */
export function emptyToolkit(): Promise<Pdf> {
	return session<PdfState>();
}

/** The PDF toolkit with `name` open, alpha.pdf unless another is named. */
export function openPdf(name = "alpha.pdf"): Promise<Pdf> {
	return opened<PdfState>(name);
}

/** The names of the pages, in order, as the Pages list shows them. */
export function pageNames(tool: Pdf): string[] {
	return tool.state().pages.map((page) => page.name);
}

/** The names of alpha.pdf's pages, in the order given. */
export function alphaTiles(...numbers: number[]): string[] {
	return numbers.map((number) => `alpha.pdf page ${number}`);
}

/** The text on each of alpha.pdf's pages, in the order given. */
export function alpha(...numbers: number[]): string[] {
	return numbers.map((number) => `Alpha page ${number}`);
}

/** Selects the page at the first position, then adds each other one, as Control and a click does. */
export async function selectPages(tool: Pdf, ...positions: number[]): Promise<void> {
	const [first, ...others] = positions;
	if (first === undefined) return;
	await tool.run("pages.select", { position: first });
	for (const position of others) await tool.run("pages.select", { position, mode: "toggle" });
}

/** A command's result, which should be a file. */
export function asFile(result: unknown): HeadlessFile {
	const file = result as Partial<HeadlessFile> | null;
	if (typeof file?.name !== "string" || !(file.bytes instanceof Uint8Array)) {
		throw new Error("The command did not resolve with a file (a name and bytes)");
	}
	return { name: file.name, bytes: file.bytes };
}

/** Runs a command that makes a file and returns that file. */
export async function runForFile(
	tool: Pdf,
	command: string,
	args?: Record<string, unknown>,
): Promise<HeadlessFile> {
	return asFile(await tool.run(command, args));
}

/** Saves the document as Save PDF does and reads the saved PDF. */
export async function savePdf(tool: Pdf): Promise<PdfSummary> {
	return pdfSummary((await tool.save()).bytes);
}

export function texts(summary: PdfSummary): string[] {
	return summary.pages.map((page) => page.text);
}

/** Bookmarks without their children: each one's title and page. */
export function outline(summary: PdfSummary): { title: string; page: number | null }[] {
	return summary.bookmarks.map(({ title, page }) => ({ title, page }));
}

/** The page's width and height as it shows, counting its rotation. */
export function shownSize(page: PdfPageSummary): { width: number; height: number } {
	const { width, height, rotation } = page;
	return rotation % 180 === 0 ? { width, height } : { width: height, height: width };
}

/** Runs `action`, which meets a problem, and returns the problem an alert then shows. */
export async function problemAfter(tool: Pdf, action: () => Promise<unknown>): Promise<string> {
	await action().catch(() => undefined);
	return tool.state().problem ?? "";
}
