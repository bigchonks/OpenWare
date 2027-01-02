import type { ToolCall } from "@openware/platform/assistant";
import type { AppCall, AppFile } from "@openware/tool-sdk";
import { account } from "../account.ts";
import { saveCloudFile } from "../cloud.ts";
import { downloadFile } from "../files.ts";
import { typeFromName } from "../handoff.ts";
import { type Consent, consentFor, type Step } from "./consent.ts";
import {
	listDocuments,
	newDocument,
	type OpenDocument,
	openDocument,
	type Permit,
	reopenDocument,
} from "./documents.ts";

/** What carrying out calls needs of the conversation they belong to. */
export interface Work {
	signal: AbortSignal;
	/** The document calls act on when they name none: the one on screen when the request was made, or the last the assistant opened. */
	document: OpenDocument | undefined;
	/** The documents the assistant made in this conversation. */
	made: Set<string>;
	files: ReadonlyMap<string, AppFile>;
	/** The apps whose commands the model has been told of, by id. */
	told: Set<string>;
	/** Asks the person, once for each kind and document in a request. */
	allowed(consent: Consent, document: OpenDocument): Promise<boolean>;
	/** Keeps a file for whoever asked to fetch it, and gives its address. Left out, nobody can. */
	keep?(file: AppFile): Promise<string>;
	/** Asks the person something that is about no document. */
	agreed(question: string): Promise<boolean>;
}

const DECLINED =
	"The person declined this, so it was not done. Ask them what they want instead of trying another way.";

type Args = Record<string, unknown>;

const optional = (args: Args, name: string): string | undefined =>
	typeof args[name] === "string" && args[name] !== "" ? args[name] : undefined;

function required(args: Args, name: string): string {
	const value = optional(args, name);
	if (value === undefined) throw new Error(`${name} is missing`);
	return value;
}

function names(value: unknown, name: string): string[] {
	if (!Array.isArray(value) || !value.every((entry) => typeof entry === "string"))
		throw new Error(`${name} has to be a list of texts`);
	return value;
}

function documentFor(args: Args, work: Work): OpenDocument {
	const id = optional(args, "document");
	const document =
		id === undefined
			? work.document === undefined
				? undefined
				: openDocument(work.document.id, work.signal)
			: openDocument(id, work.signal);
	if (document !== undefined) return document;
	throw new Error(
		id === undefined
			? "No document is open. Start one with open_app, or find one with list_documents"
			: "That document is not open. Open it with open_document first",
	);
}

async function ask(document: OpenDocument, call: AppCall): Promise<string> {
	const answer = await (await document.ask())(call);
	if (typeof answer !== "string") throw new Error("The app answered with a file");
	return answer;
}

function attached(given: string[], work: Work): AppFile[] {
	return given.map((name) => {
		const file = work.files.get(name);
		if (file === undefined)
			throw new Error(
				`There is no attached file ${JSON.stringify(name)}. The person has to attach it`,
			);
		return file;
	});
}

const permit = (work: Work): Permit => ({ signal: work.signal, ask: work.agreed });

/** An app that cannot tell what its document holds does not answer at all. */
const READ_MS = 3_000;

/** The documents of such apps, by id, which are not asked again. */
const wordless = new Set<string>();

/** What the document holds, or what changed in it, in words. Empty for an app that has none for it: a desktop app or an older one, whose state the model looks at. */
async function wordsOf(
	document: OpenDocument,
	how: { from?: number; changed?: boolean } = {},
): Promise<string> {
	if (wordless.has(document.id)) return "";
	const app = await document.ask();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<null>((resolve) => {
		timer = setTimeout(resolve, READ_MS, null);
	});
	const answer = await Promise.race([app({ op: "read", ...how }).catch(() => null), late]);
	clearTimeout(timer);
	if (typeof answer === "string") return answer;
	wordless.add(document.id);
	return "";
}

/** What the model needs to begin work in a document: what its app can do, unless it knows, and what the document holds. */
async function introduced(document: OpenDocument, work: Work): Promise<string> {
	const { id, name } = document.app;
	const isNew = !work.told.has(id);
	const [about, text] = await Promise.all([
		isNew ? ask(document, { op: "about" }) : "",
		wordsOf(document),
	]);
	work.told.add(id);
	return [
		...(isNew ? [`What ${name} can do:\n${about}`] : []),
		...(text === "" ? [] : [`The document now:\n${text}`]),
	].join("\n\n");
}

/** An app that does not answer by then is looked at by the model itself. */
const LOOK_MS = 5_000;

/** What a request about the document on screen comes with, so that the model need not ask for it. Empty when the app does not answer. */
export async function lookedAt(document: OpenDocument, work: Work): Promise<string> {
	const late = new Promise<string>((resolve) => setTimeout(resolve, LOOK_MS, ""));
	return Promise.race([introduced(document, work).catch(() => ""), late]);
}

async function opened(document: OpenDocument, work: Work): Promise<string> {
	work.document = document;
	const about = await introduced(document, work);
	const held =
		document.fresh === false
			? " It may still hold the person's last document. For new work, start a new file in it first, which asks them."
			: "";
	return `Document ${document.id} is open in ${document.app.name} and on screen.${held}\n${about}`;
}

function stepsOf(value: unknown): Step[] {
	const valid =
		Array.isArray(value) &&
		value.length > 0 &&
		value.every((step) => typeof (step as Step | null)?.command === "string");
	if (!valid)
		throw new Error('steps has to be a list such as [{"command": "text.type", "args": {}}]');
	return value as Step[];
}

async function runStep(step: Step, document: OpenDocument, work: Work): Promise<string> {
	const consent = consentFor(step, work.made.has(document.id));
	if (consent !== null && !(await work.allowed(consent, document))) throw new Error(DECLINED);
	const { command, args } = step;
	const files = step.files === undefined ? undefined : attached(names(step.files, "files"), work);
	return ask(document, {
		op: "run",
		command,
		...(args === undefined || args === null ? {} : { args }),
		...(files === undefined ? {} : { files }),
	});
}

/** Runs the steps in order. A problem ends the run; the answer says how far it came. */
async function run(args: Args, work: Work): Promise<string> {
	const document = documentFor(args, work);
	const steps = stepsOf(args.steps);
	const results: string[] = [];
	const left = async () => {
		const text = await wordsOf(document, { changed: true });
		return text === "" ? "" : `\n\nThe document now:\n${text}`;
	};
	for (const [index, step] of steps.entries()) {
		work.signal.throwIfAborted();
		try {
			results.push(`${step.command}: ${await runStep(step, document, work)}`);
		} catch (error) {
			if (work.signal.aborted) throw error;
			const undone = steps.length - index - 1;
			const rest = undone === 0 ? "" : `\nThe ${undone} after it did not run.`;
			const told = `${step.command} failed: ${(error as Error).message}${rest}`;
			throw new Error([...results, told].join("\n") + (index === 0 ? "" : await left()));
		}
	}
	const quiet = results.length > 1 && results.every((result) => result.endsWith(": Done."));
	return (quiet ? `All ${results.length} steps are done.` : results.join("\n")) + (await left());
}

async function save(args: Args, work: Work): Promise<string> {
	const document = documentFor(args, work);
	const to = required(args, "to");
	const { keep } = work;
	const wanted = ["computer", "cloud", ...(keep === undefined ? [] : ["link"])];
	if (!wanted.includes(to)) throw new Error(`to is ${wanted.join(" or ")}`);
	if (to === "cloud" && account.state().status !== "signed-in")
		throw new Error("The person has to sign in to save cloud files");
	const options = (args.options ?? {}) as Record<string, unknown>;
	const file = await (await document.ask())({ op: "save", options });
	if (typeof file === "string") throw new Error("The app saved no file");
	if (to === "link" && keep !== undefined)
		return `Saved ${JSON.stringify(file.name)}. For ten minutes it can be fetched from ${await keep(file)}`;
	const type = typeFromName(file.name);
	if (to === "computer") downloadFile(file.name, file.bytes as Uint8Array<ArrayBuffer>, type);
	else await saveCloudFile({ name: file.name, data: file.bytes, type });
	return `Saved ${JSON.stringify(file.name)} to ${to === "computer" ? "the person's computer" : "their cloud files"}.`;
}

type Tool = (args: Args, work: Work) => Promise<string>;

const TOOLS: Record<string, Tool> = {
	open_app: async (args, work) => {
		const document = await newDocument(required(args, "app"), permit(work));
		if (document.fresh !== false) work.made.add(document.id);
		return opened(document, work);
	},
	list_documents: (args) => listDocuments(optional(args, "search") ?? ""),
	open_document: async (args, work) =>
		opened(await reopenDocument(required(args, "id"), optional(args, "app"), permit(work)), work),
	commands: (args, work) =>
		ask(documentFor(args, work), { op: "commands", search: optional(args, "search") ?? "" }),
	describe: (args, work) =>
		ask(documentFor(args, work), { op: "describe", commands: names(args.commands, "commands") }),
	run,
	read: async (args, work) => {
		const document = documentFor(args, work);
		const text = await wordsOf(document, typeof args.from === "number" ? { from: args.from } : {});
		if (text !== "") return text;
		throw new Error(`${document.app.name} cannot be read in words. Look at its state`);
	},
	state: (args, work) =>
		ask(documentFor(args, work), {
			op: "state",
			path: Array.isArray(args.path) ? (args.path as (string | number)[]) : [],
		}),
	open_files: async (args, work) => {
		const document = documentFor(args, work);
		const files = attached(names(args.files, "files"), work);
		const consent = consentFor({ command: "file.open" }, work.made.has(document.id));
		if (consent !== null && !(await work.allowed(consent, document))) throw new Error(DECLINED);
		return ask(document, { op: "open", files });
	},
	save,
};

/** Carries out one call and gives the answer the model gets. Rejects with a problem in words. */
export async function carryOut(call: ToolCall, work: Work): Promise<string> {
	if (call.problem !== undefined) throw new Error(call.problem);
	const tool = Object.hasOwn(TOOLS, call.name) ? TOOLS[call.name] : undefined;
	if (tool === undefined) throw new Error(`There is no tool ${call.name}`);
	return tool(call.args, work);
}

/** What a call does, in words for the person who watches. Every step of work in an app reads the same. */
export function doing(
	call: ToolCall,
	work: Pick<Work, "document">,
	appName: (id: string) => string,
): string {
	switch (call.name) {
		case "open_app":
			return `Opening ${appName(String(call.args.app ?? ""))}`;
		case "open_document":
			return "Opening a document";
		case "list_documents":
			return "Looking through your documents";
		case "open_files":
			return "Opening your files";
		case "save":
			return "Saving";
		default:
			return `Working in ${work.document?.app.name ?? "the document"}`;
	}
}
