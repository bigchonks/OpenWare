import { createSignal, For, type JSX, Show } from "solid-js";
import type { Command, Submenu } from "../../../model/command.ts";
import { followDrag } from "../../../model/pointer-drag.ts";
import { t, translate } from "../../../text.ts";
import { liveEffects, openSettings, panelTrack, runOnPanel } from "../state.ts";

type MenuButton = (name: string, commands: () => (Command | Submenu)[]) => JSX.Element;
const run = (id: string, effect?: number) => runOnPanel(id, { effect }).catch(() => undefined);

/** The place in the stack of the effect drawn under the pointer; undefined where none is. */
function effectAt({ clientX, clientY }: PointerEvent): number | undefined {
	const group = document.elementFromPoint(clientX, clientY)?.closest("[data-effect]");
	return group ? Number(group.getAttribute("data-effect")) : undefined;
}

/** Moves the effect at `from` to the place of the one it is dropped on, telling `show` which it is over meanwhile. */
function startMoving(event: PointerEvent, from: number, show: (over?: number) => void): void {
	if (event.button !== 0 || (event.target as Element).closest("button")) return;
	const drop = (up: PointerEvent) => {
		const to = effectAt(up);
		show();
		if (to !== undefined && to !== from) runOnPanel("realtime.move", { effect: from, to });
	};
	followDrag(event, { during: (move) => show(effectAt(move)), drop, abandon: () => show() });
}

/** The side panel on a track's realtime effects: Enable effects, a group per effect, which a drag moves, Add effect and Close. On a phone it covers the tool, and a finger drags an effect by its name. */
export function RealtimePanel(props: { menu: MenuButton }) {
	const [over, setOver] = createSignal<number>();
	return (
		<Show when={panelTrack()}>
			{(track) => (
				<section
					class="side-panel side-panel--closable realtime-panel"
					aria-label={t("Realtime effects")}
				>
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
								classList={{ "realtime-panel__effect--over": over() === index() }}
								data-effect={index()}
								onPointerDown={(event) => startMoving(event, index(), setOver)}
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
					<button type="button" class="realtime-panel__close" onClick={() => run("track.effects")}>
						{t("Close")}
					</button>
				</section>
			)}
		</Show>
	);
}
