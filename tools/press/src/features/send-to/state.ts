import type { HeadlessFile, PressSent } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, optionalText } from "../../model/arguments.ts";
import { type Arguments, Cancelled, type Command, type Commands } from "../../model/command.ts";
import { documentName, problem, setProblem } from "../../model/document.ts";
import { withoutExtension } from "../../model/file-name.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { pdfProgress, runPdfJob } from "../../model/pdf-job.ts";
import { pageSettings, USUAL_PARTS } from "../../model/pdf-settings.ts";
import { currentLayout } from "../../model/state.ts";
import { writeDocument } from "../../model/write-document.ts";
import type { Host } from "../../model/write-file.ts";
import { t } from "../../text.ts";

/** The types of file the document is sent as, each with its MIME type. */
const FILE_TYPES = {
	docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	pdf: "application/pdf",
} as const;

type SentFormat = keyof typeof FILE_TYPES;

const FORMATS: readonly SentFormat[] = ["docx", "pdf"];

/** How long a file is made before a dialog shows how far that is, in milliseconds. */
const MOMENT = 500;

/** A file to send, and its number of pages. */
interface SentFile extends HeadlessFile {
	readonly pages: number;
}

/** Whether the file to send has been in the making for more than a moment. */
const [isTakingLong, setIsTakingLong] = createSignal(false);

/** Whether the dialog that shows how far the file is shows now. */
export function isPreparing(): boolean {
	return isTakingLong() && pdfProgress() !== null;
}

/** The document as Save writes it, its changes still unsaved. */
function documentFile(name: string): SentFile {
	const file = `${name}.docx`;
	const { bytes } = writeDocument("docx", file);
	return { name: file, bytes, pages: currentLayout().pages.length };
}

/** The document as Export to PDF makes it with the settings it opens with. */
async function pdfFile(name: string): Promise<SentFile> {
	const { bytes, sheets } = await runPdfJob({ ...pageSettings({}), ...USUAL_PARTS });
	return { name: `${name}.pdf`, bytes, pages: sheets };
}

/** Makes the file to send. The interface hands it over, as a session has no platform: it answers as if the app named took it. */
async function sendTo(args: Arguments): Promise<PressSent> {
	const app = optionalText(args, "app") ?? null;
	const format = choice(args, "as", { choices: FORMATS, usual: "docx" });
	const name = withoutExtension(documentName());
	const file = await (format === "pdf" ? pdfFile(name) : documentFile(name));
	return { app, ...file };
}

const fileSendTo: Command = { run: sendTo };

export const commands: Commands = { "file.send-to": fileSendTo };

/** Has the session make the file, with a dialog once that takes more than a moment. */
async function prepare({ session }: Host, format: SentFormat): Promise<PressSent> {
	const timer = setTimeout(() => setIsTakingLong(true), MOMENT);
	try {
		return (await session.run("file.send-to", { as: format })) as PressSent;
	} finally {
		clearTimeout(timer);
		setIsTakingLong(false);
	}
}

/** Sends the document through Openware, which asks the person which app takes it and says how that went. */
async function send(host: Host, format: SentFormat): Promise<void> {
	if (pdfProgress() !== null) return;
	try {
		const { name, bytes } = await prepare(host, format);
		await host.openware.files.send([{ name, data: bytes, type: FILE_TYPES[format] }]);
	} catch (error) {
		if (error instanceof Cancelled || problem() !== null) return;
		setProblem(t("problem.cannot-send", { file: documentName() }));
	}
}

/** The Send To item of the File menu. */
export function sendToMenu(host: Host): MenuAction {
	const document: MenuAction = {
		label: t("send-to.document"),
		run: () => void send(host, "docx"),
	};
	const pdf: MenuAction = { label: t("send-to.pdf"), run: () => void send(host, "pdf") };
	return { label: t("send-to.menu"), submenu: [document, pdf] };
}
