import {
	CLOSED,
	type FromRoom,
	type LiveFile,
	type LivePerson,
	PING,
	PONG,
	type ShareRole,
	type ToRoom,
	type Version,
} from "@openware/platform/live-messages";
import { personColour } from "@openware/platform/person-colours";
import { editsBetween, type Json, withEdits } from "@openware/platform/state-edits";
import type { JsonValue, OtherPerson, SessionChange } from "@openware/tool-sdk";

/** Between two changes sent, so that typing goes out as words and not letters. */
const GAP_MS = 600;
/** Between two places sent, and how long one waits for the change that it belongs to. */
const PLACE_MS = 120;
const PING_MS = 25_000;
const PONG_MS = 10_000;
const RETRY_MS = [500, 1_000, 2_000, 5_000, 10_000, 30_000];

/** How the document's changes are getting on. */
export type LiveStatus =
	| { state: "saving" }
	| { state: "saved" }
	| { state: "failed"; problem: string };

/** Why a document is no longer open together. */
export type LiveEnd = "gone" | "no-access" | "full";

export interface LiveOptions {
	/** Opens the connection to the document's room. */
	connect: () => WebSocket;
	/** What the app's document was made from, for the first change it is told of. */
	base: JsonValue;
	/** Puts the state's files that the document lacks into it. Answers those it put in. */
	sendFiles: (state: JsonValue) => Promise<LiveFile[]>;
	/** Whether the person can still open the document, asked when connecting fails. */
	allowed: () => Promise<boolean>;
	tell: (change: SessionChange) => void;
	/** Where the app said the person is before the document went live. */
	place: JsonValue;
	/** The others who can change the document, with where each is. */
	onPlaces: (people: OtherPerson[]) => void;
	onTitle: (title: string) => void;
	onPeople: (people: LivePerson[]) => void;
	onRole: (role: ShareRole) => void;
	onFiles: (files: LiveFile[]) => void;
	onStatus: (status: LiveStatus) => void;
	onEnd: (why: LiveEnd) => void;
}

interface Save {
	state: JsonValue;
	title: string;
}

/** A save on its way, with the mark of the version it makes. */
interface Sending extends Save {
	mark: string;
}

const LOST = "The connection was lost. Your changes are sent once it is back.";

/**
 * A document open in this tab that other people have open too. The room has everybody's version. The
 * app's saves go there when they were made from the latest one; any other is left, as the app hears
 * of the change it missed and saves again with that in it (the SDK's `session.follow`).
 */
export class LiveSession {
	private readonly options: LiveOptions;
	private socket: WebSocket | undefined;
	private held: (Version & { state: JsonValue }) | undefined;
	/** The version of the last change that was somebody else's. */
	private theirs = 0;
	private base: JsonValue | undefined;
	private title = "";
	private you: string | undefined;
	private place: JsonValue;
	/** Whether the others have not heard of `place` yet. */
	private placeDue = true;
	private placing: ReturnType<typeof setTimeout> | undefined;
	private others: LivePerson[] = [];
	private readonly places = new Map<string, JsonValue>();
	private role: ShareRole = "view";
	private waiting: Save | undefined;
	private sending: Sending | undefined;
	private busy = false;
	/** Whether the room said what it has since the page connected. Nothing is sent before. */
	private greeted = false;
	private lastSent = 0;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private connecting: ReturnType<typeof setTimeout> | undefined;
	private pinging: ReturnType<typeof setTimeout> | undefined;
	private failures = 0;
	private ended = false;
	private problem: string | null = null;
	private idle: (() => void)[] = [];

	constructor(options: LiveOptions) {
		this.options = options;
		this.base = options.base;
		this.place = options.place;
		this.connect();
		window.addEventListener("online", this.online);
	}

	/** The document as the app should show it when its page starts again. */
	current(): JsonValue {
		return this.waiting?.state ?? this.sending?.state ?? this.held?.state ?? this.options.base;
	}

	/** What everybody has. */
	shared(): JsonValue {
		return this.held?.state ?? this.options.base;
	}

	/** The app's page started and was given `current`. */
	loaded(): void {
		if (this.held === undefined) return;
		this.base = this.held.state;
		this.tellApp(false);
		this.tellPlaces();
	}

	/** Takes a save of the app, made from `version`. */
	save(state: JsonValue, title: string, version: number | undefined): void {
		if (this.role !== "edit" || version === undefined || version < this.theirs) return;
		this.waiting = { state, title };
		this.showStatus();
		this.sendSoon();
	}

	/** Shows the others where the person is, with the change that they made there. */
	showPlace(place: JsonValue): void {
		this.place = place;
		this.placeDue = true;
		this.placeSoon();
	}

	/** Resolves once the room has everything, or after `ms`. */
	settled(ms: number): Promise<void> {
		if (this.waiting === undefined && this.sending === undefined) return Promise.resolve();
		return new Promise((resolve) => {
			this.idle.push(resolve);
			setTimeout(resolve, ms);
		});
	}

	close(): void {
		this.ended = true;
		clearTimeout(this.timer);
		clearTimeout(this.placing);
		clearTimeout(this.connecting);
		clearTimeout(this.pinging);
		window.removeEventListener("online", this.online);
		this.socket?.close(1000);
		this.socket = undefined;
	}

	/** Sends what waits at once, without its files, as the page goes. */
	flush(): void {
		if (this.waiting !== undefined && this.sending === undefined) this.post(this.waiting);
	}

	/** Connects anew, as somebody else is signed in now. */
	again(): void {
		const { socket } = this;
		this.socket = undefined;
		socket?.close(1000);
		this.connect();
	}

	private readonly online = () => {
		if (this.socket !== undefined || this.ended) return;
		this.failures = 0;
		this.connect();
	};

	private connect(): void {
		clearTimeout(this.connecting);
		let opened = false;
		this.greeted = false;
		const socket = this.options.connect();
		this.socket = socket;
		socket.onopen = () => {
			opened = true;
			const { held } = this;
			const have = held && { version: held.version, mark: held.mark };
			const sent = this.sending?.mark;
			this.say({
				type: "hello",
				...(have === undefined ? {} : { have }),
				...(sent === undefined ? {} : { sent }),
			});
			this.ping();
		};
		socket.onmessage = (event: MessageEvent<string>) => {
			if (this.socket !== socket) return;
			this.ping();
			if (event.data !== PONG) this.hear(JSON.parse(event.data) as FromRoom);
		};
		socket.onclose = (event) => {
			if (this.socket === socket) void this.lost(event.code, opened);
		};
	}

	/** Asks for a sign of life after a while of quiet, and gives the connection up without one. */
	private ping(): void {
		clearTimeout(this.pinging);
		this.pinging = setTimeout(() => {
			this.socket?.send(PING);
			this.pinging = setTimeout(() => {
				const { socket } = this;
				socket?.close();
				// A dead connection may take minutes to say that it closed.
				if (socket !== undefined) void this.lost(1006, true);
			}, PONG_MS);
		}, PING_MS);
	}

	private async lost(code: number, opened: boolean): Promise<void> {
		clearTimeout(this.pinging);
		this.socket = undefined;
		if (this.ended) return;
		if (code === CLOSED.gone) return this.end("gone");
		if (code === CLOSED.full) return this.end("full");
		if (code === CLOSED.refused) this.held = undefined;
		if (!opened && !(await this.options.allowed())) return this.end("no-access");
		if (this.ended || this.socket !== undefined) return;
		const wait = code === CLOSED.access ? 0 : (RETRY_MS[this.failures] ?? RETRY_MS.at(-1));
		this.failures += 1;
		this.places.clear();
		this.others = [];
		this.tellPlaces();
		this.showStatus();
		this.connecting = setTimeout(() => this.connect(), wait);
	}

	private end(why: LiveEnd): void {
		this.close();
		this.options.onEnd(why);
	}

	private say(message: ToRoom): void {
		this.socket?.send(JSON.stringify(message));
	}

	private hear(message: FromRoom): void {
		if (message.type === "welcome") this.welcomed(message);
		else if (message.type === "edit") this.edited(message);
		else if (message.type === "taken") this.taken(message);
		else if (message.type === "people") this.met(message.people);
		else if (message.type === "place") {
			this.places.set(message.id, message.place as JsonValue);
			this.tellPlaces();
		} else if (message.type === "problem") {
			this.problem = message.message;
			this.showStatus();
		} else if (this.held !== undefined) {
			const { version, mark, state } = this.held;
			this.say({ type: "whole", version, mark, state: state as Json, title: this.title });
		}
	}

	/** Shows who else is there: other people, however many pages each has open. */
	private met(people: LivePerson[]): void {
		const me = people.find(({ id }) => id === this.you)?.person;
		const others = new Map<string, LivePerson>();
		for (const one of people) if (one.person !== me) others.set(one.person, one);
		if (this.you === undefined) return;
		this.options.onPeople([...others.values()]);
		const known = new Set(this.others.map(({ id }) => id));
		this.others = people.filter(({ person }) => person !== me);
		for (const id of this.places.keys())
			if (!people.some((one) => one.id === id)) this.places.delete(id);
		this.tellPlaces();
		// Whoever came in heard nothing of this person yet.
		if (this.others.every(({ id }) => known.has(id))) return;
		this.placeDue = true;
		this.placeSoon();
	}

	private tellPlaces(): void {
		const editing = this.others.filter(({ role }) => role === "edit");
		this.options.onPlaces(
			editing.map(({ id, name, colour }) => {
				const place = this.places.get(id) ?? null;
				return { id, name, colour: personColour(colour), place };
			}),
		);
	}

	private placeSoon(): void {
		if (!this.placeDue || this.placing !== undefined) return;
		this.placing = setTimeout(() => {
			this.placing = undefined;
			const open = this.greeted && this.socket?.readyState === WebSocket.OPEN;
			// It is one in the document with the change that waits, and goes out after that.
			if (!this.placeDue || this.waiting !== undefined || this.role !== "edit" || !open) return;
			this.placeDue = false;
			this.say({ type: "place", place: this.place as Json });
		}, PLACE_MS);
	}

	private welcomed(message: Extract<FromRoom, { type: "welcome" }>): void {
		const { version, mark, state, role } = message;
		this.failures = 0;
		this.greeted = true;
		this.problem = null;
		this.role = role;
		this.options.onRole(role);
		this.you = message.you;
		this.met(message.people);
		this.options.onFiles(message.files);
		this.named(message.title);
		// It arrived before the connection was lost, so what others have has it already.
		if (message.took !== undefined && this.sending !== undefined)
			this.taken({ version: message.took, mark: this.sending.mark });
		if (state === undefined && this.held !== undefined) {
			// What was on its way did not arrive: the room is where this page left it.
			this.waiting ??= this.sending;
			this.sending = undefined;
			this.sendSoon();
		} else this.replace({ version, mark, state: (state ?? null) as JsonValue });
		this.showStatus();
	}

	private edited({
		version,
		mark,
		edits,
		title,
		files,
	}: Extract<FromRoom, { type: "edit" }>): void {
		// Before the welcome, which has this change in it, the page may lack others it was made on.
		if (this.held === undefined || !this.greeted) return;
		this.options.onFiles(files);
		this.named(title);
		try {
			const state = withEdits(this.held.state as Json, edits) as JsonValue;
			this.replace({ version, mark, state });
		} catch {
			// The two went apart, so the page asks for the whole.
			this.held = undefined;
			this.say({ type: "hello" });
		}
		this.showStatus();
	}

	/** Goes on from a version with somebody else's changes. */
	private replace(next: Version & { state: JsonValue }): void {
		this.held = next;
		this.theirs = next.version;
		this.waiting = undefined;
		this.sending = undefined;
		this.tellApp(false);
		this.placeSoon();
	}

	private taken({ version, mark }: Version): void {
		if (this.sending === undefined) return;
		this.held = { version, mark, state: this.sending.state };
		this.sending = undefined;
		this.tellApp(true);
		this.showStatus();
		if (this.waiting !== undefined) this.sendSoon();
	}

	private tellApp(own: boolean): void {
		if (this.held === undefined) return;
		const { version, state } = this.held;
		const base = this.base === undefined ? {} : { base: this.base };
		this.base = undefined;
		const viewing = this.role === "view" ? { viewing: true as const } : {};
		this.options.tell({ version, state, own, ...base, ...viewing });
	}

	private named(title: string): void {
		this.title = title;
		this.options.onTitle(title);
	}

	private showStatus(): void {
		const problem = this.failures > 1 ? LOST : this.problem;
		if (problem !== null) this.options.onStatus({ state: "failed", problem });
		else if (this.waiting !== undefined || this.sending !== undefined)
			this.options.onStatus({ state: "saving" });
		else {
			this.options.onStatus({ state: "saved" });
			for (const resolve of this.idle.splice(0)) resolve();
		}
	}

	private sendSoon(): void {
		clearTimeout(this.timer);
		const wait = Math.max(0, this.lastSent + GAP_MS - Date.now());
		this.timer = setTimeout(() => void this.send(), wait);
	}

	/** Sends the latest save, its files first, so that nobody sees a document without them. */
	private async send(): Promise<void> {
		const save = this.waiting;
		if (this.busy || save === undefined || this.sending !== undefined) return;
		this.busy = true;
		const files = await this.options.sendFiles(save.state).catch(() => []);
		this.busy = false;
		this.unsent.push(...files);
		// Meanwhile the app may have saved again, or somebody else changed the document.
		if (this.waiting === save) this.post(save);
		else if (this.waiting !== undefined) this.sendSoon();
	}

	private post(save: Save): void {
		const open = this.greeted && this.socket?.readyState === WebSocket.OPEN;
		if (this.held === undefined || !open) return;
		this.waiting = undefined;
		const before = this.held.state as Json;
		const after = save.state as Json;
		let edits = editsBetween(before, after);
		if (JSON.stringify(withEdits(before, edits)) !== JSON.stringify(after))
			edits = [{ at: [], set: after }];
		if (edits.length === 0 && save.title === this.title && this.unsent.length === 0) {
			this.showStatus();
			this.placeSoon();
			return;
		}
		const mark = crypto.randomUUID();
		this.sending = { ...save, mark };
		this.lastSent = Date.now();
		this.title = save.title;
		const files = this.unsent.splice(0);
		const { version: base } = this.held;
		this.say({ type: "edit", base, mark, edits, title: save.title, files });
		this.placeSoon();
	}

	/** Files put into the document that the room was not told of yet. */
	private readonly unsent: LiveFile[] = [];
}
