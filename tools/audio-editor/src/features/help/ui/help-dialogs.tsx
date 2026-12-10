import type { AudioAbout, AudioShortcutRow } from "@openware/tool-sdk/headless";
import {
	createResource,
	createSignal,
	createUniqueId,
	For,
	type JSX,
	Match,
	Switch,
} from "solid-js";
import { interfaceSession } from "../../../model/command.ts";
import { t, translate } from "../../../text.ts";
import { helpOpen, setHelpOpen } from "../state.ts";
import "./help-dialogs.css";

function HelpWindow(props: { title: string; children: JSX.Element }) {
	const heading = createUniqueId();
	return (
		<dialog
			ref={(dialog) => queueMicrotask(() => dialog.showModal())}
			aria-labelledby={heading}
			onClose={() => setHelpOpen(undefined)}
		>
			<div class="help-dialog">
				<h2 id={heading}>{props.title}</h2>
				{props.children}
				<div class="help-dialog__actions">
					<button type="button" class="primary" onClick={() => setHelpOpen(undefined)}>
						{t("OK")}
					</button>
				</div>
			</div>
		</dialog>
	);
}

function ShortcutList() {
	const [search, setSearch] = createSignal("");
	const [rows] = createResource(search, (text) =>
		interfaceSession().run("help.keyboard-shortcuts", { search: text }),
	);
	const menus = () => [...new Set(((rows() ?? []) as AudioShortcutRow[]).map((row) => row.menu))];
	return (
		<>
			<label class="field">
				{t("Search")}
				<input value={search()} onInput={(event) => setSearch(event.currentTarget.value)} />
			</label>
			<div class="help-dialog__shortcuts">
				<For each={menus()}>
					{(menu) => (
						<section aria-label={translate(menu)}>
							<h3>{translate(menu)}</h3>
							<ul>
								<For
									each={((rows() ?? []) as AudioShortcutRow[]).filter((row) => row.menu === menu)}
								>
									{(row) => (
										<li>
											{translate(row.name)} <kbd>{row.shortcuts.join(", ")}</kbd>
										</li>
									)}
								</For>
							</ul>
						</section>
					)}
				</For>
			</div>
		</>
	);
}

function AboutText() {
	const [about] = createResource(() => interfaceSession().run("help.about"));
	return (
		<p>
			{(about() as AudioAbout | undefined)?.name} {(about() as AudioAbout | undefined)?.version}
		</p>
	);
}

/** Quick Help, Keyboard Shortcuts and About, whichever the Help menu opened. */
export function HelpDialogs() {
	return (
		<Switch>
			<Match when={helpOpen() === "Quick Help"}>
				<HelpWindow title={t("Quick Help")}>
					<ol>
						<li>{t("Import audio with File > Import > Audio; each file becomes a track.")}</li>
						<li>
							{t("Drag across a track to select time, or press Ctrl+A to select everything.")}
						</li>
						<li>{t("Press Space to play the selection, and Space again to stop.")}</li>
						<li>{t("Cut, copy, paste and delete with Ctrl+X, Ctrl+C, Ctrl+V and Delete.")}</li>
						<li>{t("Export the mix with File > Export Audio.")}</li>
					</ol>
				</HelpWindow>
			</Match>
			<Match when={helpOpen() === "Keyboard Shortcuts"}>
				<HelpWindow title={t("Keyboard Shortcuts")}>
					<ShortcutList />
				</HelpWindow>
			</Match>
			<Match when={helpOpen() === "About"}>
				<HelpWindow title={t("About")}>
					<AboutText />
				</HelpWindow>
			</Match>
		</Switch>
	);
}
