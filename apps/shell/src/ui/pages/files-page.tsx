import { type Component, For, type JSX, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { router } from "../../router.ts";
import { CloudPanel } from "../files/cloud-files.tsx";
import { DeviceFiles } from "../files/device-files.tsx";
import { CloudIcon, DeviceIcon, type IconProps } from "../icons.tsx";

type Place = "device" | "cloud";

const PLACES: { id: Place; label: string; icon: Component<IconProps> }[] = [
	{ id: "device", label: "On this device", icon: DeviceIcon },
	{ id: "cloud", label: "Cloud", icon: CloudIcon },
];

const STEPS: Record<string, (index: number) => number> = {
	ArrowRight: (index) => index + 1,
	ArrowLeft: (index) => index - 1,
	Home: () => 0,
	End: () => PLACES.length - 1,
};

/** Tabs with automatic activation: arrow keys, Home and End move between them. */
function PlaceTabs(props: { selected: Place; onSelect: (place: Place) => void }) {
	const tabs: HTMLButtonElement[] = [];
	function onKeyDown(event: KeyboardEvent): void {
		const step = STEPS[event.key];
		if (step === undefined) return;
		event.preventDefault();
		const current = PLACES.findIndex((place) => place.id === props.selected);
		const next = (step(current) + PLACES.length) % PLACES.length;
		const place = PLACES[next];
		if (place === undefined) return;
		props.onSelect(place.id);
		tabs[next]?.focus();
	}
	return (
		<div role="tablist" aria-label="File locations" class="tabs files-tabs" onKeyDown={onKeyDown}>
			<For each={PLACES}>
				{(place, index) => (
					<button
						ref={(element) => {
							tabs[index()] = element;
						}}
						type="button"
						role="tab"
						class="tab"
						id={`files-tab-${place.id}`}
						aria-selected={props.selected === place.id}
						aria-controls={`files-panel-${place.id}`}
						tabindex={props.selected === place.id ? 0 : -1}
						onClick={() => props.onSelect(place.id)}
					>
						<Dynamic component={place.icon} size={16} />
						{place.label}
					</button>
				)}
			</For>
		</div>
	);
}

/** A tab panel. Its content is created only while its tab is selected. */
function PlacePanel(props: { place: Place; selected: Place; children: JSX.Element }) {
	const shown = () => props.selected === props.place;
	return (
		<div
			role="tabpanel"
			id={`files-panel-${props.place}`}
			class="files-panel"
			aria-labelledby={`files-tab-${props.place}`}
			tabindex="-1"
			hidden={!shown()}
		>
			<Show when={shown()}>{props.children}</Show>
		</div>
	);
}

/** The Files page at /files. The open tab lives in the address as ?tab=cloud. */
export function FilesPage() {
	const selected = (): Place => (router.param("tab") === "cloud" ? "cloud" : "device");
	const select = (place: Place) => router.setParam("tab", place === "cloud" ? place : null);
	return (
		<section class="page files-page" aria-labelledby="files-heading">
			<header class="page-header">
				<h1 id="files-heading">Files</h1>
				<p class="lead">
					Files your apps keep in this browser and in your cloud storage. Open any of them in
					another app.
				</p>
			</header>
			<PlaceTabs selected={selected()} onSelect={select} />
			<PlacePanel place="device" selected={selected()}>
				<DeviceFiles />
			</PlacePanel>
			<PlacePanel place="cloud" selected={selected()}>
				<CloudPanel />
			</PlacePanel>
		</section>
	);
}
