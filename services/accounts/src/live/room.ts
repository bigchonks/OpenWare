import {
	CLOSED,
	type FromRoom,
	type LiveFile,
	type LivePerson,
	PLACE_LIMIT,
	type ToRoom,
	type Version,
} from "@openware/platform/live-messages";
import { areEdits, editsBetween, type Json, withEdits } from "@openware/platform/state-edits";
import { mergeStates } from "@openware/tool-sdk/merge";
import type { JsonValue } from "@openware/tool-sdk/protocol";

/** How long changes are gathered before the document is saved. */
const SAVE_MS = 3_000;
/** How long a save that failed waits to be tried again. */
const RETRY_MS = 30_000;
/** The same once everybody has left, when nobody has the changes but the room. */
const RETRIES_MS = [2_000, 5_000, 15_000, 30_000];
/** The largest document people can work on together, without its files. */
export const LIVE_LIMIT = 20 * 1024 * 1024;
/** Messages one page can send in ten seconds. */
const BUSY = 200;
const TITLE = 120;
const FILES = 2_000;
/** Changes that a page can ask about. */
const RECENT = 100;

/** One page that is connected. */
export interface Peer extends LivePerson {
	send(message: string): void;
	close(code: number, reason: string): void;
}

export interface Stored {
	state: Json;
	title: string;
	files: LiveFile[];
	/** When it was last saved, by anyone. */
	modifiedAt: number;
}

export type SaveResult =
	| { result: "saved"; modifiedAt: number }
	/** Something else saved it since `modifiedAt`. */
	| { result: "changed" }
	| { result: "gone" }
	/** `later` when the same may work in a while. */
	| { result: "refused"; message: string; later: boolean };

/** The version of the document as it was last saved, which outlives the room. */
export interface Position extends Version {
	modifiedAt: number;
	/** The latest changes, so that a page that lost its connection can ask whether its own is one. */
	recent: Version[];
}

/** Where the document is kept while nobody has it open. */
export interface Keeper {
	load(): Promise<Stored | null>;
	/** `files` are those the document still has, once nobody is in the room. */
	save(document: {
		text: string;
		title: string;
		modifiedAt: number;
		files?: LiveFile[];
	}): Promise<SaveResult>;
	/** The waits between tries of a save that fails once everybody has left. For tests. */
	retries?: number[];
	position(): Promise<Position | undefined>;
	setPosition(position: Position): Promise<void>;
}

interface Document extends Version {
	state: Json;
	title: string;
	files: Map<string, LiveFile>;
	/** The state and the time of the last save. */
	saved: { state: Json; title: string; modifiedAt: number };
	recent: Version[];
	/** Whether nobody changed it since the room opened. */
	untouched: boolean;
}

const newMark = () => crypto.randomUUID().slice(0, 8);

/** Every text in a state, among which are the paths of its files. */
function textsOf(state: Json, found = new Set<string>()): Set<string> {
	if (typeof state === "string") found.add(state);
	else if (typeof state === "object" && state !== null)
		for (const item of Object.values(state)) textsOf(item, found);
	return found;
}

const isVersion = ({ version, mark }: Record<string, unknown>): boolean =>
	Number.isSafeInteger(version) && typeof mark === "string";

const isMark = (mark: unknown): mark is string =>
	typeof mark === "string" && mark !== "" && mark.length <= 64;

const goodTitle = (title: unknown): title is string =>
	typeof title === "string" && title.trim() !== "" && [...title].length <= TITLE;

function isFile(value: unknown): value is LiveFile {
	const { path, hash, size } = (value ?? {}) as Record<string, unknown>;
	return typeof path === "string" && typeof hash === "string" && Number.isSafeInteger(size);
}

/** A message of a page, or undefined when it is none. */
export function readMessage(text: string): ToRoom | undefined {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		return undefined;
	}
	if (typeof value !== "object" || value === null) return undefined;
	const message = value as Record<string, unknown>;
	const { have, files } = message;
	const good = {
		hello: () =>
			(have === undefined || isVersion((have ?? {}) as Record<string, unknown>)) &&
			(message.sent === undefined || isMark(message.sent)),
		edit: () =>
			Number.isSafeInteger(message.base) &&
			isMark(message.mark) &&
			areEdits(message.edits) &&
			goodTitle(message.title) &&
			Array.isArray(files) &&
			files.length <= FILES &&
			files.every(isFile),
		whole: () => isVersion(message) && Object.hasOwn(message, "state") && goodTitle(message.title),
		place: () => Object.hasOwn(message, "place") && text.length <= PLACE_LIMIT + 100,
	}[String(message.type)];
	return good?.() === true ? (value as ToRoom) : undefined;
}

/**
 * The document that several people have open, while they do. It takes one change at a time, each made
 * to the latest version, and passes it on: a page whose change comes too late merges what it missed
 * and sends again. It saves the document to the owner's account as it goes.
 */
export class Room {
	private readonly keeper: Keeper;
	private readonly peers = new Map<string, Peer>();
	private readonly sent = new Map<string, { since: number; count: number }>();
	private document: Document | undefined;
	private opening: Promise<Document | null> | undefined;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private saving: Promise<void> = Promise.resolve();
	private problem: string | null = null;
	/** Whether the last save failed and may work later. */
	private failed = false;

	constructor(keeper: Keeper) {
		this.keeper = keeper;
	}

	get size(): number {
		return this.peers.size;
	}

	/** The number of the colour for a person: the one they have, or the first that nobody has. */
	colourFor(person: string): number {
		const taken = new Map([...this.peers.values()].map((peer) => [peer.colour, peer.person]));
		for (const [colour, holder] of taken) if (holder === person) return colour;
		let colour = 0;
		while (taken.has(colour)) colour += 1;
		return colour;
	}

	/** Lets a page in, which then says hello. `known` is one that was in before the room slept. */
	join(peer: Peer, known = false): void {
		this.peers.set(peer.id, peer);
		if (!known) this.tellPeople();
	}

	async leave(id: string): Promise<void> {
		if (!this.peers.delete(id)) return;
		this.sent.delete(id);
		this.tellPeople();
		if (this.peers.size === 0) await this.rest();
	}

	/** Ends every connection but the owner's, so that each page asks again what it may do. */
	accessChanged(owner: string): void {
		for (const peer of this.peers.values())
			if (peer.person !== owner) peer.close(CLOSED.access, "Access changed");
	}

	/** Ends every connection of a document that is deleted. Nothing more is saved. */
	gone(): void {
		clearTimeout(this.timer);
		this.timer = undefined;
		this.document = undefined;
		for (const peer of this.peers.values()) peer.close(CLOSED.gone, "The document was deleted");
	}

	async message(id: string, text: string): Promise<void> {
		const peer = this.peers.get(id);
		if (peer === undefined) return;
		const message = this.tooBusy(id) ? undefined : readMessage(text);
		if (message === undefined) {
			peer.close(CLOSED.refused, "Not understood");
			return;
		}
		const document = await this.open();
		if (document === null) {
			this.gone();
			return;
		}
		if (message.type === "hello") this.hello(peer, document, message);
		else if (peer.role !== "edit") peer.close(CLOSED.refused, "View only");
		else if (message.type === "edit") this.edit(peer, document, message);
		else if (message.type === "place")
			this.tellOthers(peer, { type: "place", id, place: message.place });
		else this.takeWhole(peer, document, message);
	}

	/** Saves what is not saved yet. */
	async settle(): Promise<void> {
		clearTimeout(this.timer);
		this.timer = undefined;
		this.saving = this.saving.then(() => this.save());
		await this.saving;
	}

	private tooBusy(id: string): boolean {
		const now = Date.now();
		const held = this.sent.get(id);
		if (held === undefined || now - held.since > 10_000) {
			this.sent.set(id, { since: now, count: 1 });
			return false;
		}
		held.count += 1;
		return held.count > BUSY;
	}

	private async open(): Promise<Document | null> {
		if (this.document !== undefined) return this.document;
		this.opening ??= this.load().finally(() => {
			this.opening = undefined;
		});
		return this.opening;
	}

	private async load(): Promise<Document | null> {
		// What the last people in the room changed is saved first.
		await this.saving;
		const [stored, at] = await Promise.all([this.keeper.load(), this.keeper.position()]);
		if (stored === null) return null;
		const { state, title, modifiedAt } = stored;
		const same = at !== undefined && at.modifiedAt === modifiedAt;
		const version = same ? at.version : (at?.version ?? 0) + 1;
		const mark = same ? at.mark : newMark();
		const recent = at?.recent ?? [];
		if (!same) await this.keeper.setPosition({ version, mark, modifiedAt, recent });
		this.document = {
			state,
			title,
			version,
			mark,
			files: new Map(stored.files.map((file) => [file.path, file])),
			saved: { state, title, modifiedAt },
			recent,
			untouched: true,
		};
		return this.document;
	}

	private tell(peer: Peer, message: FromRoom): void {
		peer.send(JSON.stringify(message));
	}

	private tellOthers(peer: Peer | undefined, message: FromRoom): void {
		const text = JSON.stringify(message);
		for (const other of this.peers.values()) if (other !== peer) other.send(text);
	}

	private people(): LivePerson[] {
		return [...this.peers.values()].map(({ id, person, name, role, colour }) => ({
			id,
			person,
			name,
			role,
			colour,
		}));
	}

	private tellPeople(): void {
		this.tellOthers(undefined, { type: "people", people: this.people() });
	}

	private welcome(peer: Peer, document: Document, withState = true, took?: number): void {
		const { version, mark, title, files, state } = document;
		this.tell(peer, {
			type: "welcome",
			you: peer.id,
			role: peer.role,
			version,
			mark,
			title,
			files: [...files.values()],
			people: this.people(),
			...(withState ? { state } : {}),
			...(took === undefined ? {} : { took }),
		});
		if (this.problem !== null) this.tell(peer, { type: "problem", message: this.problem });
	}

	private hello(
		peer: Peer,
		document: Document,
		{ have, sent }: Extract<ToRoom, { type: "hello" }>,
	): void {
		const newer = have !== undefined && have.version > document.version;
		// The room was ended before it saved, and this page has what it lost.
		if (newer && document.untouched && peer.role === "edit") this.tell(peer, { type: "send" });
		else
			this.welcome(
				peer,
				document,
				have?.version !== document.version || have.mark !== document.mark,
				document.recent.find(({ mark }) => mark === sent)?.version,
			);
	}

	private edit(peer: Peer, document: Document, message: Extract<ToRoom, { type: "edit" }>): void {
		// The page is about to hear of the changes it missed, and sends again.
		if (message.base < document.version) return;
		try {
			if (message.base > document.version) throw new Error("There is no such version");
			document.state = withEdits(document.state, message.edits);
		} catch {
			this.welcome(peer, document);
			return;
		}
		const { edits, title } = message;
		for (const file of message.files) document.files.set(file.path, file);
		this.changed(document, title, message.mark);
		const { version, mark } = document;
		this.tell(peer, { type: "taken", version, mark });
		this.tellOthers(peer, { type: "edit", version, mark, edits, title, files: message.files });
	}

	private takeWhole(
		peer: Peer,
		document: Document,
		{ state, title, version, mark }: Extract<ToRoom, { type: "whole" }>,
	): void {
		if (document.untouched && version > document.version) {
			this.changed(document, title, mark);
			Object.assign(document, { state, version });
			for (const other of this.peers.values()) if (other !== peer) this.welcome(other, document);
		}
		this.welcome(peer, document, document.mark !== mark);
	}

	private changed(document: Document, title: string, mark = newMark()): void {
		document.title = title;
		document.version += 1;
		document.mark = mark;
		document.recent = [...document.recent, { version: document.version, mark }].slice(-RECENT);
		document.untouched = false;
		this.saveIn(SAVE_MS);
	}

	private saveIn(ms: number): void {
		this.timer ??= setTimeout(() => void this.settle(), ms);
	}

	private setProblem(message: string | null): void {
		if (this.problem === message) return;
		this.problem = message;
		this.tellOthers(undefined, { type: "problem", message });
	}

	private async save(): Promise<void> {
		const document = this.document;
		if (document === undefined) return;
		const { state, title, version, mark, recent, saved } = document;
		const alone = this.peers.size === 0;
		if (state === saved.state && title === saved.title && !(alone && !document.untouched)) return;
		const text = JSON.stringify(state);
		if (text.length > LIVE_LIMIT) {
			this.setProblem("The document is too large to work on together");
			return;
		}
		const texts = alone ? textsOf(state) : undefined;
		const files = texts && [...document.files.values()].filter(({ path }) => texts.has(path));
		const answer = await this.keeper
			.save({ text, title, modifiedAt: saved.modifiedAt, ...(files ? { files } : {}) })
			.catch((error: unknown): SaveResult => {
				console.error("The shared document was not saved:", error);
				return {
					result: "refused",
					message: "The document could not be saved just now",
					later: true,
				};
			});
		this.failed = answer.result === "refused" && answer.later;
		if (answer.result === "saved") {
			document.saved = { state, title, modifiedAt: answer.modifiedAt };
			await this.keeper.setPosition({ version, mark, recent, modifiedAt: answer.modifiedAt });
			this.setProblem(null);
		} else if (answer.result === "gone") this.gone();
		else if (answer.result === "changed") await this.takeStored(document);
		else {
			this.setProblem(answer.message);
			if (this.peers.size > 0) this.saveIn(RETRY_MS);
		}
	}

	/** Merges in what a page outside the room saved. */
	private async takeStored(document: Document): Promise<void> {
		const stored = await this.keeper.load();
		if (stored === null) {
			this.gone();
			return;
		}
		const before = document.state;
		const merged = mergeStates(
			document.saved.state as JsonValue,
			before as JsonValue,
			stored.state as JsonValue,
		) as Json;
		document.saved = { state: stored.state, title: stored.title, modifiedAt: stored.modifiedAt };
		document.state = merged;
		for (const file of stored.files) document.files.set(file.path, file);
		this.changed(document, document.title);
		const { version, mark, title } = document;
		const edits = editsBetween(before, merged);
		this.tellOthers(undefined, { type: "edit", version, mark, edits, title, files: stored.files });
		if (this.peers.size === 0) await this.save();
	}

	/** Saves once nobody is left, and forgets the document. */
	private async rest(): Promise<void> {
		await this.settle();
		for (const wait of this.keeper.retries ?? RETRIES_MS) {
			if (!this.failed || this.peers.size > 0) break;
			await new Promise((resolve) => setTimeout(resolve, wait));
			await this.settle();
		}
		if (this.peers.size > 0) return;
		clearTimeout(this.timer);
		this.timer = undefined;
		this.document = undefined;
		this.problem = null;
	}
}
