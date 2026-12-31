import { accepts } from "../accept.ts";
import { isPdf, NOT_A_PDF, toArrayBuffer } from "../binary.ts";
import { createOpenware, type Openware } from "../client.ts";
import { createDispatcher, type Handlers } from "../dispatch.ts";
import { OpenwareError } from "../errors.ts";
import {
	CAPABILITIES,
	type Capability,
	type EventMap,
	PROTOCOL_VERSION,
	SCRATCH_MAX_FILES,
} from "../protocol.ts";
import { themeFor } from "../theme.ts";
import type { Transport } from "../transport.ts";
import type {
	DialogRequest,
	FileOffer,
	JsonValue,
	OpenedFile,
	OtherPerson,
	SaveRequest,
	ScratchEntry,
	SessionChange,
	SessionSave,
	TelemetryEvent,
	Theme,
	ToastRequest,
} from "../types.ts";
import {
	createFakeMicrophone,
	type FakeMicrophone,
	type MicrophoneControls,
} from "./microphone.ts";
import { createServiceHandlers, createServiceState, type ServiceState } from "./services.ts";

export interface FakePlatformOptions extends Partial<ServiceState> {
	toolId?: string;
	/** Granted capabilities. Defaults to every capability. */
	capabilities?: Capability[];
	/** Allowed telemetry event names. Defaults to allowing any name. */
	telemetryEvents?: string[];
	theme?: Theme;
	/** The shell's language. Defaults to English. */
	language?: string;
	scratchQuota?: number;
	/** Answers ui.dialog. Defaults to confirming. */
	answerDialog?: (request: DialogRequest) => boolean;
	/**
	 * The name of the app that takes files the tool sends with files.send, or null when no app
	 * opens them or the person cancels. Defaults to "Other app".
	 */
	sendsTo?: string | null;
	/** The state session.state.load answers: what the session was last saved with. Defaults to null, a new session. */
	sessionState?: JsonValue | null;
	/** Whether there is a microphone and the person lets the tool record from it. Defaults to allowed. */
	microphone?: FakeMicrophone;
}

export interface SavedFile {
	name: string;
	type: string;
	data: ArrayBuffer;
}

/** One files.send call: the files, and the app they went to, or null when they went nowhere. */
export interface SentFiles {
	app: string | null;
	files: SavedFile[];
}

export interface FakePlatform extends ServiceState, MicrophoneControls {
	openware: Openware;
	/** Files returned by the next files.open call. An empty queue means the user cancelled. */
	queueFiles(...files: OpenedFile[]): void;
	/**
	 * Hands the tool a file, as another app or the Files page does: the tool hears files.offered,
	 * and its next files.open call returns the file if `accept` takes it.
	 */
	offerFile(file: OpenedFile): void;
	/**
	 * Hands the tool several files at once. With `multiple`, files.open returns every one its
	 * `accept` takes; without it, the first, and the tool hears of the rest.
	 */
	offerFiles(...files: OpenedFile[]): void;
	/** Sets the app that takes files sent from now on, or null for none. */
	sendTo(app: string | null): void;
	/** Every files.send call so far, in order. */
	sent: SentFiles[];
	/** Every PDF the tool printed so far, in order. */
	printed: SavedFile[];
	setTheme(theme: Theme): void;
	setLanguage(language: string): void;
	saved: SavedFile[];
	toasts: ToastRequest[];
	dialogs: DialogRequest[];
	events: TelemetryEvent[];
	scratch: Map<string, ArrayBuffer>;
	/** What session.state.load answers: the state last saved, or the one the options gave. */
	sessionState: JsonValue | null;
	/**
	 * Another person changes the document: the tool hears session.state.changed with the state that
	 * `change` makes of the present one. From the first call on the tool's saves are answered too.
	 * `base` is what the other person's document was made from, when that is not the present state.
	 */
	othersChange(change: (state: JsonValue | null) => JsonValue, base?: JsonValue): void;
	/** Where the tool last said the person is (session.showPlace), or null. */
	place: JsonValue;
	/** Sets who else is in the document, and where, as session.onPeople tells the tool. */
	showPeople(people: OtherPerson[]): void;
	/** Every session.state.save call so far, in order, each with its state and title. */
	sessionSaves: SessionSave[];
	calls: { method: string; params: unknown }[];
}

/** Builds a file for files.open from text or bytes. */
export function fakeFile(name: string, content: string | Uint8Array, type = ""): OpenedFile {
	const bytes =
		typeof content === "string" ? new TextEncoder().encode(content) : new Uint8Array(content);
	return { name, type, size: bytes.byteLength, lastModified: 0, data: bytes.buffer };
}

type ScratchMethods = Extract<keyof Handlers, `storage.scratch.${string}`>;

function scratchHandlers(platform: FakePlatform, quota: number): Pick<Handlers, ScratchMethods> {
	const used = (): number =>
		[...platform.scratch.values()].reduce((sum, data) => sum + data.byteLength, 0);
	return {
		"storage.scratch.read": ({ path }) => platform.scratch.get(path) ?? null,
		"storage.scratch.write": async ({ path, data }) => {
			const bytes = await toArrayBuffer(data);
			const previous = platform.scratch.get(path);
			if (previous === undefined && platform.scratch.size >= SCRATCH_MAX_FILES) {
				throw new OpenwareError(
					"QUOTA_EXCEEDED",
					`Scratch storage holds at most ${SCRATCH_MAX_FILES} files`,
				);
			}
			if (used() - (previous?.byteLength ?? 0) + bytes.byteLength > quota) {
				throw new OpenwareError("QUOTA_EXCEEDED", "Scratch storage quota exceeded");
			}
			platform.scratch.set(path, bytes);
			return null;
		},
		"storage.scratch.delete": ({ path }) => {
			platform.scratch.delete(path);
			return null;
		},
		"storage.scratch.list": (): ScratchEntry[] =>
			[...platform.scratch].map(([path, data]) => ({ path, size: data.byteLength })),
		"storage.scratch.usage": () => ({ used: used(), quota }),
	};
}

/** The files that wait for the tool, and how the tool is told of them. */
interface Offered {
	files: OpenedFile[];
	tell(): void;
	/** The app that takes sent files. */
	sendsTo: string | null;
}

/** The document other people change too, once `othersChange` was called. */
interface Live {
	save(save: SessionSave): void;
	change(change: (state: JsonValue | null) => JsonValue, from?: JsonValue): void;
}

/** Stands in for the shell and everyone else: it takes a save made from the latest change of theirs. */
function createLive(platform: FakePlatform, tell: (change: SessionChange) => void): Live {
	let version = 0;
	let theirs = 0;
	const next = (state: JsonValue, own: boolean, from?: JsonValue) => {
		const before = from ?? (version === 0 ? platform.sessionState : null);
		const base = before === null ? {} : { base: before };
		version += 1;
		platform.sessionState = state;
		tell({ version, state, own, ...base });
	};
	return {
		save({ state, version: from = -1 }) {
			if (version === 0) platform.sessionState = state;
			// Any other is out of date, and the tool saves again with the change in it.
			else if (from >= theirs) next(state, true);
		},
		change(change, from) {
			theirs = version + 1;
			next(change(structuredClone(platform.sessionState)), false, from);
		},
	};
}

function createOffered(sendsTo: string | null, tell: (offer: FileOffer) => void): Offered {
	const offered: Offered = {
		files: [],
		tell() {
			const [first] = offered.files;
			if (first === undefined) return;
			tell({ name: first.name, type: first.type, count: offered.files.length });
		},
		sendsTo,
	};
	return offered;
}

/** Takes the waiting files the call accepts, as the shell does: all with `multiple`, else the first. */
function takeOffered(offered: Offered, accept?: string[], multiple?: boolean): OpenedFile[] {
	const taken = offered.files.filter((file) => accepts(file, accept));
	if (taken.length === 0) {
		offered.files = [];
		return [];
	}
	if (multiple === true) {
		offered.files = [];
		return taken;
	}
	const [first] = taken;
	offered.files = offered.files.filter((file) => file !== first);
	if (offered.files.length > 0) offered.tell();
	return first === undefined ? [] : [first];
}

async function savedFile({ name, data, type }: SaveRequest): Promise<SavedFile> {
	return { name, type: type ?? "application/octet-stream", data: await toArrayBuffer(data) };
}

function platformHandlers(
	platform: FakePlatform,
	options: FakePlatformOptions,
	queue: OpenedFile[][],
	{ offered, live, microphone }: { offered: Offered; live: Live; microphone: Partial<Handlers> },
): Handlers {
	return {
		"files.open": ({ multiple, accept }) => {
			const handed = takeOffered(offered, accept, multiple);
			if (handed.length > 0) return handed;
			const files = queue.shift() ?? [];
			return multiple === true ? files : files.slice(0, 1);
		},
		"files.save": async (request) => {
			platform.saved.push(await savedFile(request));
			return { saved: true };
		},
		"files.send": async ({ files }) => {
			const app = offered.sendsTo;
			platform.sent.push({ app, files: await Promise.all(files.map(savedFile)) });
			return { sent: app !== null, app };
		},
		"files.print": async ({ name, data }) => {
			const file = await savedFile({ name, data, type: "application/pdf" });
			if (!isPdf(file.data)) throw new OpenwareError("INVALID_REQUEST", NOT_A_PDF);
			platform.printed.push(file);
			return null;
		},
		...scratchHandlers(platform, options.scratchQuota ?? 1024 * 1024 * 1024),
		"ui.toast": (request) => {
			platform.toasts.push(request);
			return null;
		},
		"ui.dialog": (request) => {
			platform.dialogs.push(request);
			return { confirmed: (options.answerDialog ?? (() => true))(request) };
		},
		"telemetry.event": (event) => {
			platform.events.push(event);
			return null;
		},
		"session.state.load": () => platform.sessionState,
		"session.state.save": (save) => {
			platform.sessionSaves.push(save);
			live.save(save);
			return null;
		},
		"session.place.show": ({ place }) => {
			platform.place = place;
			return null;
		},
		...microphone,
		...createServiceHandlers(platform),
	} as Handlers;
}

function pickServiceState(options: FakePlatformOptions): Partial<ServiceState> {
	const keys = ["user", "entitlements", "cloud", "renderJobs", "pickCloudFile"] as const;
	return Object.fromEntries(
		keys.filter((key) => options[key] !== undefined).map((key) => [key, options[key]]),
	);
}

type Listeners = Map<string, Set<(data: never) => void>>;

function createTransport(
	platform: FakePlatform,
	listeners: Listeners,
	dispatch: ReturnType<typeof createDispatcher>,
): Transport {
	return {
		async request(method, params) {
			const copy = structuredClone(params);
			platform.calls.push({ method, params: copy });
			const outcome = await dispatch(method, copy);
			if (!outcome.ok) throw OpenwareError.fromWire(outcome.error);
			return structuredClone(outcome.result) as never;
		},
		on(name, listener) {
			const typed = listener as (data: never) => void;
			const named = listeners.get(name) ?? new Set();
			listeners.set(name, named.add(typed));
			return () => named.delete(typed);
		},
	};
}

/** An in-memory shell for unit tests. Applies the same capability and parameter checks as the shell. */
export function createFakePlatform(options: FakePlatformOptions = {}): FakePlatform {
	const capabilities = options.capabilities ?? [...CAPABILITIES];
	const listeners: Listeners = new Map();
	const tell = (name: keyof EventMap, data: unknown) => {
		for (const listener of listeners.get(name) ?? []) listener(structuredClone(data) as never);
	};
	const queue: OpenedFile[][] = [];
	const offered = createOffered(
		options.sendsTo === undefined ? "Other app" : options.sendsTo,
		(offer) => capabilities.includes("files.open") && tell("files.offered", offer),
	);
	const offerFiles = (...files: OpenedFile[]) => {
		offered.files = files;
		offered.tell();
	};
	const microphone = createFakeMicrophone(options.microphone ?? "allowed", tell);
	const platform = Object.assign(microphone.controls, {
		...createServiceState(pickServiceState(options)),
		queueFiles: (...files: OpenedFile[]) => queue.push(files),
		offerFile: (file: OpenedFile) => offerFiles(file),
		offerFiles,
		sendTo: (app: string | null) => {
			offered.sendsTo = app;
		},
		sent: [],
		printed: [],
		setTheme: (theme: Theme) => tell("ui.theme.changed", theme),
		setLanguage: (language: string) => tell("ui.language.changed", language),
		saved: [],
		toasts: [],
		dialogs: [],
		events: [],
		scratch: new Map(),
		sessionState: options.sessionState ?? null,
		sessionSaves: [],
		othersChange: (...given: Parameters<Live["change"]>) => live.change(...given),
		place: null,
		showPeople: (people: OtherPerson[]) => tell("session.people.changed", people),
		calls: [],
	}) as unknown as FakePlatform;
	const live = createLive(platform, (change) => tell("session.state.changed", change));

	const dispatch = createDispatcher({
		capabilities,
		telemetryEvents: options.telemetryEvents ?? "any",
		handlers: platformHandlers(platform, options, queue, {
			offered,
			live,
			microphone: microphone.handlers,
		}),
	});
	const transport = createTransport(platform, listeners, dispatch);

	const theme = capabilities.includes("ui.theme") ? (options.theme ?? themeFor("light")) : null;
	platform.openware = createOpenware(transport, {
		type: "ready",
		version: PROTOCOL_VERSION,
		toolId: options.toolId ?? "test-tool",
		capabilities,
		theme,
		language: options.language ?? "en",
	});
	return platform;
}
