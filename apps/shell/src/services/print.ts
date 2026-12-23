import { OpenwareError, type PrintRequest } from "@openware/tool-sdk";
import { isPdf, NOT_A_PDF, toArrayBuffer } from "@openware/tool-sdk/protocol";
import { desktopWindow } from "./desktop-window.ts";

/** How long the tab carries the document's name: browsers read it while the dialog opens. */
const TITLE_MS = 10_000;

/** How long pictures stay after the dialog closed: Safari on a phone says so while it still reads. */
const PICTURES_MS = 60_000;

interface Job {
	owner: object;
	/** Removes what the job put on the page. The print dialog may still read it until then. */
	clear: () => void;
}

let job: Job | undefined;
let preparing = false;

/** Names the print job, which browsers take from the page's title. */
function nameJob(name: string): void {
	const before = document.title;
	const title = name.replace(/\.pdf$/i, "");
	document.title = title;
	setTimeout(() => {
		if (document.title === title) document.title = before;
	}, TITLE_MS);
}

/** The PDF in the browser's own viewer, in a frame nobody sees. */
function openViewer(file: Blob): Promise<{ frame: HTMLIFrameElement; clear: () => void }> {
	const address = URL.createObjectURL(file);
	const frame = document.createElement("iframe");
	frame.className = "print-frame";
	frame.title = "Print";
	frame.tabIndex = -1;
	frame.setAttribute("aria-hidden", "true");
	const clear = () => {
		frame.remove();
		URL.revokeObjectURL(address);
	};
	return new Promise((resolve) => {
		frame.onload = () => resolve({ frame, clear });
		frame.src = address;
		document.body.append(frame);
	});
}

/**
 * Prints with the browser's own PDF viewer, which keeps text sharp at any size. Returns null where
 * the browser has none, or keeps the page out of it, as WebKit does.
 */
async function printInViewer(file: Blob, name: string): Promise<(() => void) | null> {
	if (!navigator.pdfViewerEnabled || desktopWindow() !== null) return null;
	const { frame, clear } = await openViewer(file);
	try {
		const { contentWindow } = frame;
		if (contentWindow === null) throw new Error("The viewer did not open");
		const print = contentWindow.print.bind(contentWindow);
		nameJob(name);
		print();
		return clear;
	} catch {
		clear();
		return null;
	}
}

async function printAsPictures(data: ArrayBuffer, name: string): Promise<() => void> {
	const { showPages } = await import("./print-pages.ts");
	const clear = await showPages(data);
	nameJob(name);
	// Pictures left behind would print in place of the page the person prints next.
	window.addEventListener("afterprint", () => setTimeout(clear, PICTURES_MS), { once: true });
	window.print();
	return clear;
}

/**
 * Opens the browser's print dialog on a PDF an app made. The app itself cannot: its frame may open
 * no dialog of the browser's, so an app reaches the printer only with files.print.
 */
export async function printFor(request: PrintRequest, owner: object): Promise<void> {
	if (preparing) throw new OpenwareError("UNAVAILABLE", "Another document is about to print");
	preparing = true;
	try {
		const data = await toArrayBuffer(request.data);
		if (!isPdf(data)) throw new OpenwareError("INVALID_REQUEST", NOT_A_PDF);
		job?.clear();
		job = undefined;
		const file = new Blob([data], { type: "application/pdf" });
		const clear =
			(await printInViewer(file, request.name)) ?? (await printAsPictures(data, request.name));
		job = { owner, clear };
	} finally {
		preparing = false;
	}
}

/** Removes what is left of `owner`'s last print, when the app's session ends. */
export function endPrinting(owner: object): void {
	if (job?.owner !== owner) return;
	job.clear();
	job = undefined;
}
