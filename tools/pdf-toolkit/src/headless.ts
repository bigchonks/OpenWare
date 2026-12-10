import type { HeadlessFile, HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { commands as arrange, focusedPosition } from "./features/arrange/state.ts";
import { commands as blank } from "./features/blank/state.ts";
import { commands as bookmarks, placedBookmarks } from "./features/bookmarks/state.ts";
import { commands as remove } from "./features/delete/state.ts";
import { commands as duplicate } from "./features/duplicate/state.ts";
import { commands as history } from "./features/history/state.ts";
import { commands as images } from "./features/images/state.ts";
import { commands as interleave } from "./features/interleave/state.ts";
import { commands as merge } from "./features/merge/state.ts";
import { author, commands as metadata, title } from "./features/metadata/state.ts";
import { commands as nUp } from "./features/n-up/state.ts";
import { commands as pageNumbers } from "./features/page-numbers/state.ts";
import { pictureSize } from "./features/previews/logic/picture-size.ts";
import {
	MAX_THUMBNAIL,
	MIN_THUMBNAIL,
	commands as previews,
	thumbnailSize,
} from "./features/previews/state.ts";
import { commands as resize } from "./features/resize/state.ts";
import { commands as reverse } from "./features/reverse/state.ts";
import { commands as rotate } from "./features/rotate/state.ts";
import { commands as split } from "./features/split/state.ts";
import { commands as text } from "./features/text/state.ts";
import { commands as watermark } from "./features/watermark/state.ts";
import { openPdf, commands as workspace } from "./features/workspace/state.ts";
import type { Command } from "./model/command.ts";
import {
	buildPdf,
	closeDocument,
	documentName,
	pages,
	problem,
	selection,
} from "./model/document.ts";
import { pageName } from "./model/page-name.ts";

/** Every command this build implements, by id: each feature's state.ts exports its own. */
const COMMANDS = new Map<string, Command>(
	Object.entries({
		...workspace,
		...merge,
		...interleave,
		...images,
		...text,
		...metadata,
		...bookmarks,
		...arrange,
		...previews,
		...rotate,
		...remove,
		...history,
		...duplicate,
		...blank,
		...reverse,
		...resize,
		...pageNumbers,
		...watermark,
		...split,
		...nUp,
	}),
);

/** The ids of the commands whose controls are disabled now. */
function disabledCommands(): string[] {
	const off = [...COMMANDS].flatMap(([id, command]) => (command.disabled?.() ? [id] : []));
	return documentName() === null ? ["save", ...off] : off;
}

function state(): PdfState {
	const chosen = selection();
	return {
		name: documentName(),
		pages: pages().map((page) => ({
			name: pageName(page),
			rotation: page.rotation,
			picture: pictureSize(page.width, page.height, page.rotation, thumbnailSize()),
		})),
		selected: pages().flatMap((page, index) => (chosen.has(page.id) ? [index + 1] : [])),
		focused: focusedPosition(),
		disabled: disabledCommands(),
		title: title(),
		author: author(),
		bookmarks: placedBookmarks().map((bookmark) => bookmark.title),
		thumbnailSize: { value: thumbnailSize(), min: MIN_THUMBNAIL, max: MAX_THUMBNAIL },
		problem: problem(),
	};
}

async function save(): Promise<HeadlessFile> {
	const name = documentName();
	if (name === null) throw new Error("Open a PDF before saving.");
	return { name, bytes: await buildPdf() };
}

/** The PDF toolkit without its interface. The open document is the tool's one model, so a new
 * session starts with no document open. */
export function createSession(): HeadlessSession<PdfState> {
	closeDocument();
	return {
		async open(files) {
			// Open PDF takes one file, which replaces the open document.
			const [file] = files;
			if (file !== undefined) await openPdf(file.name, file.bytes);
		},
		async run(id, args = {}) {
			const command = COMMANDS.get(id);
			if (command === undefined) throw new Error(`${id} is not a command of the PDF toolkit.`);
			if (command.disabled?.()) return undefined;
			return await command.run(args);
		},
		state,
		save,
		commands: () => ["open", "save", ...COMMANDS.keys()],
	};
}
