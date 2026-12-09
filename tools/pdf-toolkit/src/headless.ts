import type { HeadlessFile, HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { commands as reverse } from "./features/reverse/state.ts";
import { commands as rotate } from "./features/rotate/state.ts";
import { commands as split } from "./features/split/state.ts";
import { openPdf, commands as workspace } from "./features/workspace/state.ts";
import type { Command, Commands } from "./model/commands.ts";
import { documentName, openDocument, pages, sources } from "./model/document.ts";
import { clearProblem, problem } from "./model/problem.ts";
import { clearSelection, selected } from "./model/selection.ts";
import { toPdf } from "./model/to-pdf.ts";

/** Every feature's commands: each feature's state.ts exports its own as `commands`. */
const FEATURES: Commands[] = [reverse, rotate, split, workspace];
const COMMANDS = new Map<string, Command>(FEATURES.flatMap((feature) => Object.entries(feature)));
/** The tiles show no picture of their page and there is no Thumbnail size slider yet. */
const NO_PICTURE = { width: 0, height: 0 };

function disabled(): string[] {
	const off = [...COMMANDS].filter(([, command]) => command.enabled?.() === false);
	const ids = off.map(([id]) => id);
	return pages().length === 0 ? ["save", ...ids] : ids;
}

function state(): PdfState {
	const chosen = selected();
	return {
		name: documentName() || null,
		pages: pages().map((page) => ({
			name: page.label,
			rotation: page.rotation,
			picture: NO_PICTURE,
		})),
		selected: pages().flatMap((page, index) => (chosen.has(page.key) ? [index + 1] : [])),
		focused: null,
		disabled: disabled(),
		title: "",
		author: "",
		bookmarks: [],
		thumbnailSize: { value: 0, min: 0, max: 0 },
		problem: problem() || null,
	};
}

/** The PDF toolkit without its interface. The open document is the tool's one model, so a new
 * session starts by closing it. */
export function createSession(): HeadlessSession<PdfState> {
	openDocument("", []);
	clearSelection();
	clearProblem();
	return {
		async open(files: readonly HeadlessFile[]) {
			// Open PDF takes one file, which replaces the open document.
			const [file] = files;
			if (file !== undefined) await openPdf(file.name, file.bytes);
		},
		async run(id, args = {}) {
			const command = COMMANDS.get(id);
			if (command === undefined) throw new Error(`${id} is not a command of this build.`);
			// A command whose control is disabled changes nothing.
			return command.enabled?.() === false ? undefined : await command.run(args);
		},
		state,
		async save() {
			return { name: documentName(), bytes: await toPdf(pages(), sources()) };
		},
		commands: () => ["open", "save", ...COMMANDS.keys()],
	};
}
