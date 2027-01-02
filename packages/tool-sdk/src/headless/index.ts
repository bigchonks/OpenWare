/**
 * A tool without its interface: its document, its commands and its output, driven from code.
 *
 * The validator checks a submission with code tests that open files in a headless session, run the
 * commands the spec names and check the state and the saved file. Nothing is clicked. The tool's
 * interface shows the session's state and runs every command through it (see trackSession), so what the tests
 * check is what the user gets, and the owner's interface check, which runs only on a round's
 * winner, confirms that each control in the spec runs its command.
 *
 * A browser tool exports `createSession` from `tools/<tool>/src/headless.ts`. That module and
 * everything it imports run in Node, without a DOM. A native tool builds a `headless` binary
 * (`src/bin/headless.rs`) that speaks the line protocol described in NativeRequest.
 */

import type { Openware } from "../client.ts";

export type * from "./audio.ts";
export type * from "./pdf-toolkit.ts";
export type * from "./press.ts";
export type * from "./slides.ts";

/** A file given to a tool or made by it. */
export interface HeadlessFile {
	readonly name: string;
	readonly bytes: Uint8Array;
}

export interface HeadlessSession<State = unknown> {
	/** Opens files as the tool's Open does: what the spec says for opening each kind of file. */
	open(files: readonly HeadlessFile[]): Promise<void>;
	/**
	 * Runs one of the commands the spec lists, with the arguments it describes, and resolves with
	 * the command's result when the spec gives one. Rejects with an Error whose message the
	 * interface would show for a problem, such as a file that cannot be read, and for an unknown
	 * command.
	 */
	run(command: string, args?: Readonly<Record<string, unknown>>): Promise<unknown>;
	/** The tool's state as plain data, in the shape its state type in this module gives. */
	state(): State;
	/** Saves or exports the document as the tool's Save or Export does, with the spec's options. */
	save(options?: Readonly<Record<string, unknown>>): Promise<HeadlessFile>;
	/** The ids of the commands this build implements. */
	commands(): string[];
	/**
	 * The open document in words, for an agent that works in it. Left out, an agent reads the
	 * state, which is many times as long.
	 */
	read?(): DocumentText;
	/** Takes back the problem that the interface shows, as when an agent met it and not the person. */
	dismissProblem?(): void;
}

/** A document in words, its parts named and counted as the commands name and count them. */
export interface DocumentText {
	/** What holds for all of it: its name, its size and what is selected. */
	readonly about: string;
	readonly parts: readonly DocumentPart[];
}

/** A paragraph, a table, a slide or the like. */
export interface DocumentPart {
	/** What commands call it, such as 3 for the third paragraph. */
	readonly name: string;
	readonly text: string;
}

/**
 * The part of the bridge a browser tool's session may use: the state of the Openware session the
 * tool runs in (session.state) and the tool's scratch storage. The interface passes the Openware
 * that connect() gave it, so the session saves and restores its work through the shell. The
 * validation tests pass an in-memory shell that grants what the tool's tool.yaml declares, start
 * it with a saved state and scratch files of their choosing, and read what the session saved.
 */
export type HeadlessPlatform = Pick<Openware, "session" | "scratch">;

/**
 * What `tools/<tool>/src/headless.ts` exports. A session that keeps its work in session.state
 * restores the state the platform's load gives before it resolves; a problem it meets there, such
 * as a file that is missing, is the session's problem, as one of open's is. Without a platform, as
 * the tool's command line for agents runs it, a session starts new and keeps nothing.
 */
export type CreateSession<State = unknown> = (
	platform?: HeadlessPlatform,
) => HeadlessSession<State> | Promise<HeadlessSession<State>>;

/** Where the interface's session and the ids of the commands it ran are kept for the interface check. */
export const SESSION_GLOBAL = "__openwareSession";
export const COMMAND_LOG_GLOBAL = "__openwareCommands";

/**
 * The session the interface uses, with each command it runs recorded on `globalThis` for the
 * owner's interface check; open and save are recorded as the commands `open` and `save`. A
 * browser tool creates its interface's session with this.
 */
export function trackSession<State>(session: HeadlessSession<State>): HeadlessSession<State> {
	const scope = globalThis as Record<string, unknown>;
	const log: string[] = [];
	const tracked: HeadlessSession<State> = {
		open: (files) => {
			log.push("open");
			return session.open(files);
		},
		run: (command, args) => {
			log.push(command);
			return session.run(command, args);
		},
		state: () => session.state(),
		save: (options) => {
			log.push("save");
			return session.save(options);
		},
		commands: () => session.commands(),
		...(session.read && { read: () => session.read?.() as DocumentText }),
		dismissProblem: () => session.dismissProblem?.(),
	};
	scope[SESSION_GLOBAL] = tracked;
	scope[COMMAND_LOG_GLOBAL] = log;
	return tracked;
}

/**
 * One request to a native tool's `headless` binary: one line of JSON on its standard input. It
 * answers each with one line of NativeResponse on its standard output, in order. Files travel as
 * paths, in run's arguments too, where each file the tests pass becomes {"name", "path"}. The
 * binary exits when its input closes.
 *
 * Each session starts the binary with a new, empty home folder: HOME and the XDG_CONFIG_HOME,
 * XDG_DATA_HOME, XDG_STATE_HOME and XDG_CACHE_HOME folders inside it. What a tool keeps there
 * lasts through app.restart and is removed when the session closes. Windows does not take its
 * folders from these variables, so there the binary sees the user's own.
 *
 * A native tool's interface appends the id of each command it runs, one per line, to the file
 * named by the OPENWARE_COMMAND_LOG environment variable when that is set, opens the files named on
 * its command line, and then runs the commands in the OPENWARE_SETUP environment variable (a JSON
 * list of {"command", "args"}) that it implements before it shows its window.
 */
export type NativeRequest =
	| { readonly id: number; readonly op: "open"; readonly files: readonly NativeFile[] }
	| {
			readonly id: number;
			readonly op: "run";
			readonly command: string;
			readonly args: Readonly<Record<string, unknown>>;
	  }
	| { readonly id: number; readonly op: "state" }
	| {
			readonly id: number;
			readonly op: "save";
			readonly path: string;
			readonly options: Readonly<Record<string, unknown>>;
	  }
	| { readonly id: number; readonly op: "commands" };

export interface NativeFile {
	readonly name: string;
	readonly path: string;
}

/** `result` is the command's result, the state, the commands, or for save the saved file's name. */
export type NativeResponse =
	| { readonly id: number; readonly ok: true; readonly result?: unknown }
	| { readonly id: number; readonly ok: false; readonly error: string };
