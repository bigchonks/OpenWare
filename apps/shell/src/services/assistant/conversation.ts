import type { Message, ToolCall } from "@openware/platform/assistant";
import type { AppFile } from "@openware/tool-sdk";
import { type Accessor, batch, createRoot, createSignal, type Setter } from "solid-js";
import { releases } from "../../releases.ts";
import { ApiError } from "../api.ts";
import { type OpenDocument, shownDocument } from "./documents.ts";
import { type KeptIn, keep, restored, whole } from "./history.ts";
import { askAssistant } from "./stream.ts";
import { carryOut, doing, lookedAt, type Work } from "./tools.ts";
import { settle, THINKING, Transcript, type Turn } from "./transcript.ts";

/** The answers one request may take. A model that goes round in circles ends here. */
const MAX_ANSWERS = 60;
const CUT = "\n\n(This answer was cut short. Ask to go on.)";
const TOO_LONG =
	"\n\nThis took more steps than one request may take. Ask to go on if it is not finished.";
/** Shown when the model ends its work without a word. */
const NOTHING_SAID = "Done.";
const FAILED = "The assistant could not answer. Try again";

export interface Services {
	ask: typeof askAssistant;
	carryOut: typeof carryOut;
	look: typeof lookedAt;
	shown: (signal: AbortSignal) => OpenDocument | undefined;
	storage: KeptIn;
}

/** What the person was looking at, told to the model with the request. */
function situation(document: OpenDocument | undefined, made: boolean, files: string[]): string {
	const screen =
		document === undefined
			? "No document is on screen."
			: `On screen: document ${document.id}, ${JSON.stringify(document.title)}, in the app ${document.app.id}${made ? ", which you made" : ""}.`;
	const attached = files.length === 0 ? "" : ` Attached files: ${JSON.stringify(files)}.`;
	return `(${screen}${attached})`;
}

const appName = (id: string) => releases.find(id)?.name ?? "an app";

/** A conversation with the assistant, which works in the person's own window. */
export class Conversation {
	/** Whether the assistant is at work on the last request. */
	readonly working: Accessor<boolean>;
	/** Whether the conversation has gone on beside a document. */
	readonly moved: Accessor<boolean>;
	private readonly setWorking: Setter<boolean>;
	private readonly setMoved: Setter<boolean>;
	private readonly transcript: Transcript;
	private readonly services: Services;
	private readonly made: Set<string>;
	private readonly files = new Map<string, AppFile>();
	private history: Message[];
	private ending = new AbortController();

	constructor(services: Services) {
		const kept = restored(services.storage);
		this.services = services;
		this.transcript = new Transcript(kept.turns);
		this.history = kept.history;
		this.made = new Set(kept.made);
		[this.working, this.setWorking] = createSignal(false);
		[this.moved, this.setMoved] = createSignal(kept.moved);
	}

	get turns(): readonly Turn[] {
		return this.transcript.turns;
	}

	send(request: string, attached: readonly AppFile[]): void {
		if (this.working()) return;
		for (const { name, bytes } of attached) this.files.set(name, { name, bytes });
		const names = attached.map((file) => file.name);
		const document = this.services.shown(this.ending.signal);
		const about = situation(document, document !== undefined && this.made.has(document.id), names);
		this.history = [...whole(this.history), { role: "user", text: `${request}\n\n${about}` }];
		batch(() => {
			this.transcript.start(request, names);
			if (document !== undefined) this.setMoved(true);
		});
		void this.work(true);
	}

	/** Goes on with the last request after it failed. */
	retry(): void {
		if (this.working() || this.turns.at(-1)?.state !== "failed") return;
		this.transcript.change((turn) => {
			turn.state = "working";
			turn.doing = THINKING;
			turn.problem = "";
		});
		this.history = whole(this.history);
		void this.work();
	}

	stop(): void {
		if (!this.working()) return;
		this.end();
		this.history = whole(this.history);
		this.transcript.change(settle);
		this.keep();
	}

	/** The person's answer to a question of the assistant. */
	answer(question: number, allowed: boolean): void {
		this.transcript.answer(question, allowed);
	}

	/** Leaves the conversation for a new one. */
	clear(): void {
		this.end();
		this.history = [];
		this.made.clear();
		this.files.clear();
		batch(() => {
			this.transcript.clear();
			this.setMoved(false);
		});
		keep(this.services.storage, null);
	}

	private end(): void {
		this.ending.abort();
		this.setWorking(false);
	}

	private keep(): void {
		keep(this.services.storage, {
			turns: this.transcript.turns,
			history: this.history,
			made: [...this.made],
			moved: this.moved(),
		});
	}

	/** The apps whose commands are told of in what is kept of the conversation, by id. */
	private told(): Set<string> {
		const texts = this.history.map(({ text }) => text);
		const isTold = (name: string) => texts.some((text) => text.includes(`What ${name} can do:`));
		return new Set(releases.tools().flatMap(({ id, name }) => (isTold(name) ? [id] : [])));
	}

	/** Gives the model the document on screen with the request, which saves it an answer to ask for it. */
	private async look(work: Work): Promise<void> {
		const request = this.history.at(-1);
		if (work.document === undefined || request?.role !== "user") return;
		const seen = await this.services.look(work.document, work);
		work.signal.throwIfAborted();
		if (seen === "") return;
		this.history = [
			...this.history.slice(0, -1),
			{ ...request, text: `${request.text}\n\n${seen}` },
		];
	}

	private async work(isNew = false): Promise<void> {
		this.ending = new AbortController();
		const { signal } = this.ending;
		this.setWorking(true);
		this.keep();
		try {
			const work = this.workFor(signal);
			if (isNew) await this.look(work);
			await this.answers(work);
			this.transcript.change((turn) => {
				turn.state = "done";
			});
		} catch (error) {
			// Stopped or left: what took this conversation's place is not this request's to change.
			if (signal.aborted) return;
			this.failed(error);
		}
		this.setWorking(false);
		this.keep();
	}

	private workFor(signal: AbortSignal): Work {
		const agreed = new Map<string, Promise<boolean>>();
		return {
			signal,
			document: this.services.shown(signal),
			made: this.made,
			files: this.files,
			told: this.told(),
			agreed: (question) => this.transcript.ask(question, signal),
			allowed: (consent, document) => {
				const key = `${consent.kind} ${document.id}`;
				const answer =
					agreed.get(key) ?? this.transcript.ask(consent.question(document.title), signal);
				agreed.set(key, answer);
				return answer;
			},
		};
	}

	/** Asks the model and does what it calls for, until it answers without a call. */
	private async answers(work: Work): Promise<void> {
		const write = (text: string) => {
			if (!work.signal.aborted) this.transcript.write(text);
		};
		for (let count = 0; count < MAX_ANSWERS; count += 1) {
			const { message, cut } = await this.services.ask(this.history, work.signal, write);
			work.signal.throwIfAborted();
			this.history.push(message);
			for (const call of message.calls) await this.call(call, work);
			this.keep();
			if (message.calls.length > 0) continue;
			if (cut) write(CUT);
			else if (message.text.trim() === "") write(NOTHING_SAID);
			return;
		}
		write(TOO_LONG);
	}

	private async call(call: ToolCall, work: Work): Promise<void> {
		const before = work.document;
		this.transcript.act(doing(call, work, appName));
		const answer = await this.services.carryOut(call, work).then(
			(text) => ({ text }),
			(error: unknown) => ({
				text: error instanceof Error ? error.message : String(error),
				failed: true,
			}),
		);
		work.signal.throwIfAborted();
		this.history.push({ role: "tool", id: call.id, ...answer });
		if (work.document !== before) this.setMoved(true);
	}

	private failed(error: unknown): void {
		const known = error instanceof ApiError && error.message !== "";
		this.transcript.change((turn) => {
			turn.state = "failed";
			turn.final = error instanceof ApiError && error.code === "OUT_OF_CREDITS";
			turn.problem = known ? error.message : FAILED;
		});
	}
}

function tabStorage(): KeptIn {
	try {
		return sessionStorage;
	} catch {
		return undefined;
	}
}

/** The conversation of this tab. It goes with the person from page to page and through a reload. */
export const conversation = createRoot(
	() =>
		new Conversation({
			ask: askAssistant,
			carryOut,
			look: lookedAt,
			shown: shownDocument,
			storage: tabStorage(),
		}),
);
