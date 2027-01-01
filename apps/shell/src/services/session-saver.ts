import { editsBetween, type Json, withEdits } from "@openware/platform/state-edits";
import type { JsonValue } from "@openware/tool-sdk";
import { ApiError } from "./api.ts";
import { tooLarge } from "./cloud.ts";
import { belongsToDocument, type DeviceFiles, filesOf, type NamedFile } from "./session-files.ts";
import type { SavedSession, SessionFile, WorkSessionsApi } from "./work-sessions.ts";

/** A state shorter than this is sent whole: finding what changed would save nothing. */
const SMALL = 4096;

/** Which files of a document are not in the account, for the person to see. */
export interface FilesState {
	/** The file on its way. */
	sending: string | undefined;
	/** Why there are files only on this device, or undefined when there are none. */
	problem: string | undefined;
}

/** How long a file the account had no room for waits before it is tried again. */
const FULL_MS = 60_000;

const NONE: FilesState = { sending: undefined, problem: undefined };

/** A document of another person's that a session shows or was copied from: its files, to be read. */
export interface Origin {
	files: readonly SessionFile[];
	read(hash: string): Promise<ArrayBuffer>;
}

/** A file of another person's document, or null when it is not what the document says it is. */
async function readFrom(origin: Origin, path: string): Promise<ArrayBuffer | null> {
	const file = origin.files.find((held) => held.path === path);
	if (file === undefined || !belongsToDocument(file)) return null;
	const data = await origin.read(file.hash);
	return (await sha256(data)) === file.hash ? data : null;
}

interface Contents {
	state: JsonValue;
	title: string;
}

export async function sha256(data: string | ArrayBuffer): Promise<string> {
	const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Whether the account asks for the whole state, because the changes do not fit what it has. */
const wantsWhole = (error: unknown) =>
	error instanceof ApiError && [400, 404, 409].includes(error.status);

function problemText(left: ReadonlyMap<string, { name: string; reason: string }>) {
	const [first] = left.values();
	if (first === undefined) return undefined;
	const what = left.size === 1 ? `${first.name} is` : `${left.size} files are`;
	return `${what} only on this device. ${first.reason}`;
}

/**
 * Saves one session to the account: of its state only what changed since the last save, and each
 * file in it once. The files go on their own, after the state, so a large one holds nothing up.
 */
export class SessionSaver {
	private readonly remote: WorkSessionsApi;
	private readonly device: DeviceFiles;
	private readonly session: { id: string; tool: string };
	private readonly show: (files: FilesState) => void;
	private readonly origin: Origin | undefined;
	/** What opens the session, when it is another person's. */
	private readonly shared: string | undefined;
	/** The state the account has, and its SHA-256. */
	private base: { state: Json; hash: string } | undefined;
	/** The files the account has. */
	private known: SessionFile[] = [];
	private wanted = new Map<string, NamedFile[]>();
	private left = new Map<string, { name: string; reason: string }>();
	/** The files the account had no room for, and when it said so. */
	private full = new Map<string, { at: number; reason: string }>();
	private sending = false;

	constructor(
		service: { remote: WorkSessionsApi; device: DeviceFiles },
		session: { id: string; tool: string },
		show: (files: FilesState) => void,
		from: { origin?: Origin | undefined; shared?: string | undefined } = {},
	) {
		this.remote = service.remote;
		this.device = service.device;
		this.session = session;
		this.show = show;
		this.origin = from.origin;
		this.shared = from.shared;
	}

	/** Goes on from a session as it was opened from the account. */
	async opened(state: JsonValue, files: readonly SessionFile[]): Promise<void> {
		this.known = files.filter(belongsToDocument);
		this.base = { state: state as Json, hash: await sha256(JSON.stringify(state)) };
	}

	/** Goes on from a state that reached the account another way, through the document's live room. */
	async wentOn(state: JsonValue): Promise<void> {
		await this.opened(state, this.known);
	}

	/** Whether this device has files of the state that the account lacks. */
	async lacksFiles(state: JsonValue): Promise<boolean> {
		const files = await filesOf(this.device, this.session.tool, state, this.known);
		return files.some((file) => !this.known.some(({ hash }) => hash === file.hash));
	}

	/**
	 * Saves the state. `leaving` is for a page that closes: the request has to go at once then, so
	 * nothing is read first and the files stay as they are.
	 */
	async save(contents: Contents, leaving = false): Promise<SavedSession> {
		const elsewhere = [...(this.origin?.files ?? []), ...this.known];
		const files = leaving
			? undefined
			: await filesOf(this.device, this.session.tool, contents.state, elsewhere);
		const text = JSON.stringify(contents.state);
		const { missing, ...saved } = await this.send(contents, text, files, leaving);
		this.base = { state: contents.state as Json, hash: await sha256(text) };
		if (files !== undefined) this.want(files, missing);
		return saved;
	}

	private async send(
		{ state, title }: Contents,
		text: string,
		files: SessionFile[] | undefined,
		keepalive: boolean,
	) {
		const { id, tool } = this.session;
		const named = files?.map(({ path, hash, size }) => ({ path, hash, size }));
		const about = { tool, title, ...(named === undefined ? {} : { files: named }) };
		const { base } = this;
		if (base !== undefined && text.length >= SMALL) {
			const edits = editsBetween(base.state, state as Json);
			const small = JSON.stringify(edits).length < text.length / 2;
			if (small && JSON.stringify(withEdits(base.state, edits)) === text) {
				try {
					return await this.remote.change(id, { ...about, base: base.hash, edits }, keepalive);
				} catch (error) {
					if (!wantsWhole(error)) throw error;
				}
			}
		}
		return this.remote.write(id, { ...about, state }, keepalive);
	}

	/** Notes which files the account asked for, and sends them. */
	private want(files: NamedFile[], missing: readonly string[]): void {
		this.wanted = new Map();
		for (const file of files) {
			if (!missing.includes(file.hash)) continue;
			this.wanted.set(file.hash, [...(this.wanted.get(file.hash) ?? []), file]);
		}
		this.known = files.filter((file) => !missing.includes(file.hash));
		this.left = new Map();
		if (this.wanted.size === 0 && !this.sending) this.show(NONE);
		else void this.sendFiles();
	}

	/** The state the account has, as far as this tab knows. */
	saved(): JsonValue | undefined {
		return this.base?.state as JsonValue | undefined;
	}

	/** Notes files that somebody else put into the document. */
	learn(files: readonly SessionFile[]): void {
		const ours = files.filter(belongsToDocument);
		const at = new Map([...this.known, ...ours].map((file) => [file.path, file]));
		this.known = [...at.values()];
	}

	/** The document's files, for a copy of it to be made. */
	asOrigin(): Origin {
		const { known, shared, session, remote } = this;
		return {
			files: [...known],
			read: (hash) =>
				shared === undefined
					? remote.readFile(hash)
					: remote.readSharedFile(hash, session.id, shared),
		};
	}

	/** Sends the state's files that the document lacks, one by one, and answers those that arrived. */
	async sendAll(state: JsonValue): Promise<SessionFile[]> {
		const { tool } = this.session;
		const elsewhere = [...(this.origin?.files ?? []), ...this.known];
		const files = await filesOf(this.device, tool, state, elsewhere);
		const has = ({ path, hash }: SessionFile) =>
			this.known.some((file) => file.path === path && file.hash === hash);
		const sent: SessionFile[] = [];
		this.left = new Map();
		for (const file of files.filter((named) => !has(named))) {
			this.show({ sending: file.name, problem: undefined });
			const reason = await this.sendFile(file.hash, [file]);
			const { path, hash, size } = file;
			if (reason === undefined) sent.push({ path, hash, size });
			else this.left.set(hash, { name: file.name, reason });
		}
		this.learn(sent);
		this.show({ sending: undefined, problem: problemText(this.left) });
		return sent;
	}

	private async sendFiles(): Promise<void> {
		if (this.sending) return;
		this.sending = true;
		for (;;) {
			const [next] = this.wanted;
			if (next === undefined) break;
			const [hash, files] = next;
			const [file] = files as [NamedFile];
			this.show({ sending: file.name, problem: undefined });
			const reason = await this.sendFile(hash, files as [NamedFile]);
			// A newer save may have asked for other files meanwhile, and says so itself.
			if (this.wanted.get(hash) !== files) continue;
			this.wanted.delete(hash);
			if (reason === undefined) this.known.push(...files);
			else this.left.set(hash, { name: file.name, reason });
		}
		this.sending = false;
		this.show({ sending: undefined, problem: problemText(this.left) });
	}

	/** Sends one file. Answers why it could not be saved, or undefined. */
	private async sendFile(hash: string, files: [NamedFile]): Promise<string | undefined> {
		const refused = tooLarge(files[0].size);
		if (refused !== undefined) return refused;
		const full = this.full.get(hash);
		if (full !== undefined && Date.now() - full.at < FULL_MS) return full.reason;
		try {
			const { path } = files[0];
			const here = await this.device.read(this.session.tool, path);
			const data = here ?? (this.origin && (await readFrom(this.origin, path))) ?? null;
			// The app deleted it since: it is no longer part of the work.
			if (data === null) return undefined;
			const paths = files.map((file) => file.path);
			await this.remote.addFile({ id: this.session.id, paths, shared: this.shared }, hash, data);
			return undefined;
		} catch (error) {
			if (!(error instanceof ApiError) || error.code !== "QUOTA_EXCEEDED")
				return "It could not be saved. It is sent again after your next change.";
			const reason = `${error.message}.`;
			this.full.set(hash, { at: Date.now(), reason });
			return reason;
		}
	}

	/**
	 * A file of the session that only the account has. It is kept on this device from then on, unless
	 * it is another person's.
	 */
	async file(path: string): Promise<ArrayBuffer | null> {
		const known = this.known.find((file) => file.path === path);
		if (known === undefined) return this.origin === undefined ? null : readFrom(this.origin, path);
		if (this.shared !== undefined) return readFrom(this.asOrigin(), path);
		const data = await this.remote.readFile(known.hash);
		if ((await sha256(data)) !== known.hash) return null;
		// Without room here it is read from the account again the next time.
		await this.device.write(this.session.tool, path, data).catch(() => {});
		return data;
	}
}
