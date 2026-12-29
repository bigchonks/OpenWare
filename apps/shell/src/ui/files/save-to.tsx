import { createMemo, createSignal, type JSX, Show } from "solid-js";
import { formatBytes } from "../../format.ts";
import { account } from "../../services/account.ts";
import { tooLarge } from "../../services/cloud.ts";
import { inside, named } from "../../services/drive.ts";
import { modalState } from "../../services/modal.ts";
import { CloudIcon, DeviceIcon } from "../icons.tsx";
import { CancelButton, Frame, type Of } from "../modal-parts.tsx";
import { createDrive, FolderChoice, Problem, WindowAccount, WithDrive } from "./folders.tsx";

type Place = "cloud" | "device";

const PLACE_KEY = "openware.save-to";

function lastPlace(): Place {
	try {
		return localStorage.getItem(PLACE_KEY) === "device" ? "device" : "cloud";
	} catch {
		return "cloud";
	}
}

function rememberPlace(place: Place): void {
	try {
		localStorage.setItem(PLACE_KEY, place);
	} catch {
		// Without storage the question starts on the cloud each time.
	}
}

/** The typed name with the file's own extension, which says what the file is. */
function fullName(typed: string, original: string): string {
	const dot = original.lastIndexOf(".");
	const extension = dot > 0 ? original.slice(dot) : "";
	const name = typed.trim();
	return name.toLowerCase().endsWith(extension.toLowerCase()) ? name : `${name}${extension}`;
}

/** What the person has chosen so far for a file an app saves. */
function createChoice(request: Of<"save-to">) {
	const { name: original, size } = request;
	const storage = account.state().storage;
	const refused = tooLarge(size, storage === null ? undefined : storage.limit - storage.used);
	const drive = createDrive();
	const [place, setPlace] = createSignal<Place>(refused === undefined ? lastPlace() : "device");
	const [typed, setTyped] = createSignal(original);
	const [at, setAt] = createSignal<string | null>(null);
	const name = () => fullName(typed(), original);
	const existing = createMemo(() =>
		place() === "cloud"
			? named(inside(drive.drive() ?? { files: [], folders: [] }, at()).files, name())
			: undefined,
	);
	const ready = () =>
		typed().trim() !== "" && (place() === "device" || drive.drive() !== undefined);
	function save(): void {
		if (!ready()) return;
		if (refused === undefined) rememberPlace(place());
		const replaces = existing()?.id;
		const target =
			place() === "device"
				? { to: "device" as const, name: name() }
				: {
						to: "cloud" as const,
						name: name(),
						folder: at(),
						...(replaces === undefined ? {} : { replaces }),
					};
		modalState.close(target, request);
	}
	return { refused, drive, place, setPlace, typed, setTyped, at, setAt, existing, ready, save };
}

type Choice = ReturnType<typeof createChoice>;

function PlaceOption(props: { choice: Choice; place: Place; icon: JSX.Element; label: string }) {
	return (
		<label class="place">
			<input
				type="radio"
				name="save-to"
				checked={props.choice.place() === props.place}
				disabled={props.place === "cloud" && props.choice.refused !== undefined}
				onChange={() => props.choice.setPlace(props.place)}
			/>
			{props.icon}
			{props.label}
		</label>
	);
}

/** The folder of the cloud the file goes to, and the file it would replace there. */
function CloudPlace(props: { request: Of<"save-to">; choice: Choice }) {
	const { drive, at, setAt, existing } = props.choice;
	const [problem, setProblem] = createSignal<string>();
	return (
		<>
			<WindowAccount request={props.request} />
			<WithDrive from={drive} loading="Loading your folders...">
				{(loaded) => (
					<FolderChoice
						folders={loaded().folders}
						at={at()}
						go={setAt}
						made={(folder) => void drive.load().then(() => setAt(folder.id))}
						failed={setProblem}
					/>
				)}
			</WithDrive>
			<Problem text={problem()} />
			<Show when={existing()}>
				{(file) => (
					<p class="hint" role="status">
						{file().name} is already here. Saving replaces it.
					</p>
				)}
			</Show>
		</>
	);
}

/** Where a file an app saves goes: a folder of the cloud, or this device. */
export function SaveToBody(props: { request: Of<"save-to"> }) {
	const choice = createChoice(props.request);
	return (
		<Frame
			request={props.request}
			title="Save file"
			description={`Choose a name and a place for this file of ${formatBytes(props.request.size)}.`}
			actions={
				<>
					<CancelButton request={props.request} />
					<button
						type="submit"
						form="save-to"
						class="button button--primary modal__confirm"
						data-autofocus=""
						disabled={!choice.ready()}
					>
						{choice.existing() === undefined ? "Save" : "Replace"}
					</button>
				</>
			}
		>
			<form
				id="save-to"
				class="stack"
				onSubmit={(event) => {
					event.preventDefault();
					choice.save();
				}}
			>
				<label for="save-name">Name</label>
				<input
					id="save-name"
					type="text"
					autocomplete="off"
					spellcheck={false}
					maxLength={255}
					value={choice.typed()}
					onInput={(event) => choice.setTyped(event.currentTarget.value)}
				/>
				<fieldset class="places">
					<legend class="visually-hidden">Where to save it</legend>
					<PlaceOption
						choice={choice}
						place="cloud"
						icon={<CloudIcon size={18} />}
						label="Openware cloud"
					/>
					<PlaceOption
						choice={choice}
						place="device"
						icon={<DeviceIcon size={18} />}
						label="This device"
					/>
				</fieldset>
				<Show when={choice.refused}>
					<p class="hint">{choice.refused}</p>
				</Show>
			</form>
			<Show when={choice.place() === "cloud"}>
				<CloudPlace request={props.request} choice={choice} />
			</Show>
		</Frame>
	);
}
