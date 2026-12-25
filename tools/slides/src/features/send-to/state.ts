import type { Openware } from "@openware/tool-sdk";
import type {
	HeadlessFile,
	HeadlessSession,
	SlidesPrinted,
	SlidesSent,
} from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, optionalText } from "../../model/arguments.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { documentPackage, setProblem, slides } from "../../model/document.ts";
import { cancelPdf } from "../../model/pdf-job.ts";
import { t } from "../../text.ts";

/** The types of file a presentation is sent as, each with its media type. */
const MEDIA_TYPES = {
	pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
	pdf: "application/pdf",
} as const;

type SentType = keyof typeof MEDIA_TYPES;

const SENT_TYPES: readonly SentType[] = ["pptx", "pdf"];

/** What writes the presentation as each type of file, leaving it as unsaved as before. */
interface Writers {
	pptx(): HeadlessFile;
	pdf(): Promise<SlidesPrinted>;
}

/** Whether the presentation has slides, without which there is no PDF to send. */
export function hasSlidesToSend(): boolean {
	return slides().length > 0;
}

/** The presentation as a PDF, with its number of pages. Throws when every slide is hidden or there are none. */
async function writtenPdf(writers: Writers): Promise<Omit<SlidesSent, "app">> {
	if (slides().every(({ hidden }) => hidden)) throw new Error(t("problem.nothing-to-send"));
	const { name, bytes, pages } = await writers.pdf();
	return { name, bytes, count: pages };
}

/** Makes the file to send. The interface hands it to Openware; without the platform, the app that `args` name takes it. */
async function send(writers: Writers, args: Arguments): Promise<SlidesSent> {
	const app = optionalText(args, "app") ?? null;
	const type = choice(args, "as", { choices: SENT_TYPES, usual: "pptx" });
	if (type === "pdf") return { app, ...(await writtenPdf(writers)) };
	return { app, ...writers.pptx(), count: slides().length };
}

/** The command that sends the presentation, whose files `writers` make. */
export function sendCommands(writers: Writers): Commands {
	return {
		"file.send-to": {
			run: (args) => send(writers, args),
			disabled: () => documentPackage() === null,
		},
	};
}

/** Whether a PDF to send is being made, which the progress dialog shows. */
const [isMakingPdf, setMakingPdf] = createSignal(false);

export { isMakingPdf };

/** Stops making the PDF, so that nothing is sent. */
export function cancelSend(): void {
	cancelPdf();
	setMakingPdf(false);
}

/** What the interface sends with. */
export interface SendHost {
	readonly openware: Pick<Openware, "files">;
	readonly session: Pick<HeadlessSession, "run">;
}

/** The file to send, or null when it was cancelled or met a problem, which the alert then shows. */
async function makeFile(
	{ session }: SendHost,
	type: SentType,
): Promise<Pick<SlidesSent, "name" | "bytes"> | null> {
	const isCancelled = () => type === "pdf" && !isMakingPdf();
	setMakingPdf(type === "pdf");
	try {
		const file = (await session.run("file.send-to", { as: type })) as SlidesSent;
		return isCancelled() ? null : file;
	} catch {
		// The person asked for it, so it is no problem to tell them of.
		if (isCancelled()) setProblem(null);
		return null;
	} finally {
		setMakingPdf(false);
	}
}

/** Sends the presentation as File > Send To does: Openware asks which app takes the file. */
export async function requestSend(host: SendHost, type: SentType): Promise<void> {
	const file = await makeFile(host, type);
	if (file === null) return;
	const { name, bytes } = file;
	try {
		await host.openware.files.send([{ name, data: bytes, type: MEDIA_TYPES[type] }]);
	} catch {
		setProblem(t("problem.cannot-send", { file: name }));
	}
}
