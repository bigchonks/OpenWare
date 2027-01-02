import type { FromHub, PageDocument } from "@openware/platform/agent-messages";
import type { AppFile } from "@openware/tool-sdk";
import { createEffect, createRoot, createSignal, on } from "solid-js";
import { account } from "../account.ts";
import { type Consent, UNDOABLE } from "../assistant/consent.ts";
import { type OpenDocument, openDocument, shownDocument } from "../assistant/documents.ts";
import { carryOut, type Work } from "../assistant/tools.ts";
import { desktopWindow } from "../desktop-window.ts";
import { modalState } from "../modal.ts";
import { sessions } from "../sessions.ts";
import { SHELL } from "../source.ts";
import { toastState } from "../toasts.ts";
import { agentApi } from "./agent-api.ts";
import { HubLink } from "./hub-link.ts";

// The person's own AI apps, such as Claude Code, work in the documents of this page through the
// account's hub (D90), with the same tools as Openware's assistant.

/** How long the sign of an app at work stays after its last call, so that it does not flicker. */
const LINGER_MS = 4_000;
/** How soon a page without an AI app asks again whether there is one. */
const AGAIN_MS = 5 * 60_000;
/** The one document of a desktop window, whose id other windows have too. */
const WINDOW_ID = "window";
const CHANGED = "openware-agents";

type Call = Extract<FromHub, { type: "call" }>;

/** What one app's calls have in common. */
interface Kept {
	document: OpenDocument | undefined;
	made: Set<string>;
	files: Map<string, AppFile>;
	told: Set<string>;
}

const page = crypto.randomUUID();
const kept = new Map<string, Kept>();
const running = new Map<string, AbortController>();
const [working, setWorking] = createSignal<string | null>(null);
const [connected, setConnected] = createSignal<{ names: string[]; paused: boolean }>();
let quiet: ReturnType<typeof setTimeout> | undefined;
let seen = 0;
let asked = 0;
let last: Promise<unknown> = Promise.resolve();

function documentsHere(): PageDocument[] {
	const shown = desktopWindow() === null ? undefined : shownDocument(AbortSignal.abort());
	if (shown !== undefined) return [{ id: page, title: shown.title, app: shown.app.name }];
	return sessions
		.open()
		.map((session) => ({ id: session.id, title: session.title(), app: session.tool.name }));
}

/** A call's arguments with the window's document under the id it has in this page. */
function inside(args: Record<string, unknown>): Record<string, unknown> {
	return args.document === page ? { ...args, document: WINDOW_ID } : args;
}

function askPerson(app: string, question: string, signal: AbortSignal): Promise<boolean> {
	signal.throwIfAborted();
	const request = { title: `${app} asks`, message: question, confirmLabel: "Allow" };
	return modalState.open({ kind: "confirm", source: SHELL, request });
}

/** The names of files in a call, which the app has to have sent. */
function filesIn(args: Record<string, unknown>): string[] {
	const steps = Array.isArray(args.steps) ? args.steps : [];
	const lists = [args.files, ...steps.map((step) => (step as { files?: unknown } | null)?.files)];
	const names = lists.flatMap((list) => (Array.isArray(list) ? list : []));
	return [...new Set(names.filter((name) => typeof name === "string"))];
}

async function receive(names: string[], files: Kept["files"]): Promise<void> {
	for (const name of names) {
		const file = await agentApi.sent(name);
		if (file !== undefined) files.set(name, file);
		else if (!files.has(name))
			throw new Error(`There is no file ${JSON.stringify(name)}. Send it with send_file first`);
	}
}

async function answerCall({ app, connection, tool, args }: Call, signal: AbortSignal) {
	const own = desktopWindow() !== null && tool === "list_documents";
	if (own)
		return documentsHere()
			.map(({ id, title, app: name }) => `${id}  ${JSON.stringify(title)}  ${name}, open now`)
			.join("\n");
	const held = kept.get(connection) ?? {
		document: undefined,
		made: new Set(),
		files: new Map(),
		told: new Set(),
	};
	kept.set(connection, held);
	const before = held.document && openDocument(held.document.id, signal);
	await receive(filesIn(args), held.files);
	const agreed = new Map<string, Promise<boolean>>();
	const work: Work = {
		signal,
		document: shownDocument(signal) ?? before,
		made: held.made,
		files: held.files,
		told: held.told,
		keep: (file) => agentApi.keep(file),
		agreed: (question) => askPerson(app, question, signal),
		allowed: (consent: Consent, document) => {
			// The person watches, and takes back what they do not want with Undo.
			if (consent.kind === UNDOABLE) return Promise.resolve(true);
			const key = `${consent.kind} ${document.id}`;
			const answer = agreed.get(key) ?? askPerson(app, consent.question(document.title), signal);
			agreed.set(key, answer);
			return answer;
		},
	};
	const text = await carryOut({ id: "", name: tool, args: inside(args) }, work);
	held.document = work.document;
	return text;
}

function show(app: string): void {
	clearTimeout(quiet);
	setWorking(app);
}

function rest(): void {
	clearTimeout(quiet);
	quiet = setTimeout(() => setWorking(null), LINGER_MS);
}

async function take(call: Call): Promise<void> {
	const ending = new AbortController();
	running.set(call.id, ending);
	const { signal } = ending;
	show(call.app);
	// What was stopped may hang, and the next call does not wait for it.
	const stopped = new Promise<never>((_, reject) => {
		signal.addEventListener("abort", () => reject(signal.reason), { once: true });
	});
	const answer = await Promise.race([answerCall(call, signal), stopped])
		.then((text) => ({ ok: true, text }))
		.catch((error: unknown) => ({
			ok: false,
			text: error instanceof Error ? error.message : String(error),
		}));
	running.delete(call.id);
	if (running.size === 0) rest();
	if (!signal.aborted) link.say({ type: "answer", id: call.id, ...answer });
}

function hear(message: FromHub): void {
	if (message.type === "apps") setConnected({ names: message.names, paused: message.paused });
	else if (message.type === "who")
		link.say({ type: "here", id: message.id, seen, open: documentsHere() });
	else if (message.type === "cancel") running.get(message.id)?.abort();
	// One after another, as each acts on what the one before selected.
	else last = last.then(() => take(message));
}

function lost(): void {
	for (const ending of running.values()) ending.abort();
	setConnected(undefined);
}

const link = new HubLink({ hear, lost });

function look(): void {
	asked = Date.now();
	link.open();
}

/** Another page of this browser let an app in, or ended or paused one. */
const channel = typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel(CHANGED);

const used = () => {
	seen = Date.now();
	if (account.who().status === "signed-in" && account.agentsOn() && seen - asked > AGAIN_MS) look();
};

export const agents = {
	/** The AI app at work in this page now, or null. */
	working,
	/** The apps that may work here, or undefined while there are none. */
	connected,
	/** Asks the hub again, as an app was let in. */
	changed(): void {
		channel?.postMessage(null);
		look();
	},
	/** Ends what the apps do now, and lets them do nothing until the person says so. */
	async stop(): Promise<void> {
		for (const ending of running.values()) ending.abort();
		clearTimeout(quiet);
		setWorking(null);
		await agentApi.pause(true);
		toastState.show(SHELL, "Your AI apps are paused", "info", {
			action: { label: "Let them go on", run: () => void agentApi.pause(false) },
		});
	},
	/** Connects this page while somebody is signed in. Returns what ends it. */
	watch(): () => void {
		if (document.hasFocus()) seen = Date.now();
		const events = ["focus", "pointerdown", "keydown"];
		for (const name of events) window.addEventListener(name, used, { capture: true });
		if (channel) channel.onmessage = look;
		const stop = createRoot((dispose) => {
			createEffect(
				on([() => account.who(), account.agentsOn], ([{ status }, isOn]) => {
					if (status === "signed-in" && isOn) look();
					else if (status === "signed-out") {
						kept.clear();
						link.close();
					}
				}),
			);
			return dispose;
		});
		return () => {
			stop();
			link.close();
			for (const name of events) window.removeEventListener(name, used, { capture: true });
		};
	},
};
