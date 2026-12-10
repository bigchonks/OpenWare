import { For, type JSX, Show } from "solid-js";
import type { Command, Submenu } from "../../../model/command.ts";
import { t, translate } from "../../../text.ts";
import { liveEffects, openSettings, panelTrack, runOnPanel } from "../state.ts";

type MenuButton = (name: string, commands: () => (Command | Submenu)[]) => JSX.Element;
const run = (id: string, effect?: number) => runOnPanel(id, { effect }).catch(() => undefined);

/** The side panel on a track's realtime effects: Enable effects, a group per effect, which a drag moves, Add effect and Close. */
export function RealtimePanel(props: { menu: MenuButton }) {
	let dragged = 0;
	return (
		<Show when={panelTrack()}>
			{(track) => (
				<section class="realtime-panel" aria-label={t("Realtime effects")}>
					<h2>{track().name}</h2>
					<button
						type="button"
						aria-pressed={!track().realtimeOff}
						onClick={() => run("realtime.enable-all")}
					>
						{t("Enable effects")}
					</button>
					<For each={track().realtimeEffects}>
						{(effect, index) => (
							<fieldset
								class="realtime-panel__effect"
								draggable="true"
								onDragStart={() => {
									dragged = index();
								}}
								onDragOver={(event) => event.preventDefault()}
								onDrop={() => runOnPanel("realtime.move", { effect: dragged, to: index() })}
							>
								<legend>{translate(effect.name)}</legend>
								<button
									type="button"
									aria-pressed={effect.enabled}
									onClick={() => run("realtime.enabled", index())}
								>
									{t("Enabled")}
								</button>
								<button type="button" onClick={() => openSettings(index())}>
									{t("Settings")}
								</button>
								<button type="button" onClick={() => run("realtime.remove", index())}>
									{t("Remove")}
								</button>
							</fieldset>
						)}
					</For>
					{props.menu("Add effect", liveEffects)}
					<button type="button" onClick={() => run("track.effects")}>
						{t("Close")}
					</button>
				</section>
			)}
		</Show>
	);
}
