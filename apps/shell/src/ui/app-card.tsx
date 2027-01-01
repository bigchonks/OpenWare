import { Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { tileColours } from "../app-tile.ts";
import { appHref, isDesktop, systemList } from "../downloads.ts";
import type { ShellTool } from "../releases.ts";
import { AppTile, StageNote } from "./app-tile.tsx";
import { CloudIcon, DeviceIcon, InfoIcon, ShieldIcon } from "./icons.tsx";
import { Link } from "./link.tsx";

/** The one privacy fact worth showing beside an app's name: offline, or cloud storage. */
export function PrivacyBadge(props: { tool: ShellTool }) {
	const usesCloud = () => props.tool.capabilities.some((name) => name.startsWith("cloud."));
	const sendsJobs = () => props.tool.capabilities.includes("render.submit");
	return (
		<Show
			when={usesCloud()}
			fallback={
				<Show when={!sendsJobs()}>
					<span class="badge badge--success">
						<ShieldIcon />
						Works offline
					</span>
				</Show>
			}
		>
			<span class="badge badge--info">
				<CloudIcon />
				Uses cloud storage
			</span>
		</Show>
	);
}

/** Marks an app that is downloaded and run on the computer. */
export function DesktopBadge() {
	return (
		<span class="badge badge--info">
			<DeviceIcon />
			Desktop app
		</span>
	);
}

/** Marks a browser app that can also be installed, for use without a connection. */
export function DesktopVersionBadge() {
	return (
		<span class="badge badge--info">
			<DeviceIcon />
			Desktop version
		</span>
	);
}

/** What an app without a description is, in a few words. */
export function fallbackDescription(tool: ShellTool): string {
	return isDesktop(tool) ? `Desktop app for ${systemList(tool)}.` : "Opens in a browser tab.";
}

/**
 * An app in a grid: its tile, a link that opens it, a button to its details and its description.
 * The whole card opens the app.
 */
export function AppCard(props: { tool: ShellTool; headingLevel?: 2 | 3 }) {
	const hue = () => ({ "--app-hue": tileColours(props.tool.project).letters });
	const details = () => `Details about ${props.tool.name}`;
	return (
		<article class="card app-card" style={hue()}>
			<div class="app-card__head">
				<AppTile name={props.tool.name} project={props.tool.project} />
				<div class="app-card__text">
					<Dynamic component={`h${props.headingLevel ?? 2}`} class="app-card__name">
						<Link href={appHref(props.tool)}>{props.tool.name}</Link>
					</Dynamic>
					<StageNote project={props.tool.project} />
				</div>
				<Link
					href={`/apps/${props.tool.id}`}
					class="button button--quiet button--icon button--small app-card__details"
					aria-label={details()}
					title="Details"
				>
					<InfoIcon size={18} />
				</Link>
			</div>
			<p class="app-card__description">
				{props.tool.description || fallbackDescription(props.tool)}
			</p>
		</article>
	);
}
