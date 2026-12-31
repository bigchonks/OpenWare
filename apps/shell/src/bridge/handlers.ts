import { type HeardSound, OpenwareError } from "@openware/tool-sdk";
import type { EventMap, EventName, Handlers } from "@openware/tool-sdk/protocol";
import type { ShellTool } from "../releases.ts";
import { account } from "../services/account.ts";
import { listCloudFiles, openCloudFile, saveCloudFile } from "../services/cloud.ts";
import { openFilesFor, saveFileFor, sendFilesFor } from "../services/files.ts";
import { listMicrophones, startRecording, stopRecording } from "../services/microphone.ts";
import { type ModalOwner, modalState } from "../services/modal.ts";
import { printFor } from "../services/print.ts";
import { createScratch } from "../services/scratch.ts";
import { openSignIn } from "../services/sign-in.ts";
import { appSource } from "../services/source.ts";
import { record, send } from "../services/telemetry.ts";
import { toastState } from "../services/toasts.ts";
import { NO_SESSION, type SessionLink } from "./session-link.ts";

// Until Phase 8 no plan includes a feature, and render jobs get an id but are neither kept nor run.
let renderJobs = 0;

/**
 * Offers sign-in to a signed-out person before an app saves to the cloud or opens the cloud's
 * files, so an app needs no sign-in control of its own and a page without Openware's header
 * still leads to the account. An account that gave no answer is asked for once more first.
 * Whatever the person does, the call that follows says how it went.
 */
async function offerSignIn(): Promise<void> {
	await account.currentUser();
	if (account.state().status === "unavailable") await account.refresh();
	if (account.state().status === "signed-out") await openSignIn();
}

/** Sends an app an event. */
export type Tell = <Name extends EventName>(name: Name, data: EventMap[Name]) => void;

type RecordingMethods = Extract<keyof Handlers, `audio.record.${string}`>;

function recordingHandlers(
	tool: ShellTool,
	session: ModalOwner,
	link: SessionLink,
	tell: Tell,
): Pick<Handlers, RecordingMethods> {
	return {
		"audio.record.microphones": listMicrophones,
		"audio.record.start": async ({ microphone }) => {
			if (!link.shown()) throw new OpenwareError("UNAVAILABLE", "The app is not on screen");
			const hears = {
				heard: (sound: HeardSound) => tell("audio.heard", sound),
				ended: () => tell("audio.record.ended", null),
			};
			await startRecording(tool, session, hears, microphone);
			return null;
		},
		"audio.record.stop": () => {
			stopRecording(session);
			return null;
		},
	};
}

/**
 * Answers one app's bridge calls. `session` marks the dialogs the app asks for, so the host can
 * cancel them when the app's frame goes; `link` keeps the state of the session the app runs in.
 */
export function createHandlers(
	tool: ShellTool,
	session: ModalOwner = {},
	link: SessionLink = NO_SESSION,
	tell: Tell = () => {},
): Handlers {
	const scratch = createScratch(tool.id);
	const source = appSource(tool);
	return {
		"files.open": (options) => openFilesFor(tool, options, session),
		"files.save": async (request) => ({ saved: await saveFileFor(tool, request, session) }),
		"files.send": ({ files }) => sendFilesFor(tool, files, session),
		...recordingHandlers(tool, session, link, tell),
		"files.print": async (request) => {
			await printFor(request, session);
			return null;
		},
		"storage.scratch.read": async ({ path }) => (await scratch.read(path)) ?? link.file(path),
		"storage.scratch.write": async ({ path, data }) => {
			await scratch.write(path, data);
			return null;
		},
		"storage.scratch.delete": async ({ path }) => {
			await scratch.delete(path);
			return null;
		},
		"storage.scratch.list": () => scratch.list(),
		"storage.scratch.usage": () => scratch.usage(),
		"ui.toast": ({ message, kind }) => {
			toastState.show(source, message, kind);
			return null;
		},
		"ui.dialog": async (request) => ({
			confirmed: await modalState.open({ kind: "confirm", source, request }, session),
		}),
		"telemetry.event": ({ name, props }) => {
			record(tool.id, name, props);
			send(tool.id, name, props);
			return null;
		},
		"entitlements.check": () => ({ allowed: false }),
		"render.submit": () => {
			renderJobs += 1;
			return { jobId: `render-${renderJobs}` };
		},
		"user.current": () => account.currentUser(),
		"cloud.list": async ({ accept }) =>
			(await listCloudFiles(accept)).map(({ folder: _, ...file }) => file),
		"cloud.save": async (request) => {
			await offerSignIn();
			return saveCloudFile(request);
		},
		"session.state.load": () => link.load(),
		"session.state.save": ({ state, title, version }) => {
			link.save(state, title, version);
			return null;
		},
		"session.place.show": ({ place }) => {
			link.showPlace?.(place);
			return null;
		},
		"cloud.open": async ({ id }) => {
			if (id !== undefined) return openCloudFile(id);
			await offerSignIn();
			// Asked first, so an app whose person did not sign in hears so instead of seeing no files.
			await listCloudFiles();
			const request = { kind: "open-files" as const, source, accept: [], multiple: false };
			const chosen = await modalState.open(request, session);
			const file = chosen?.from === "cloud" ? chosen.files[0] : undefined;
			return file === undefined ? null : openCloudFile(file.id);
		},
	};
}
