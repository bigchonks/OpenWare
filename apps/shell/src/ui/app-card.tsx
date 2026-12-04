import { Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { tileColours } from "../app-tile.ts";
import { appHref, hasDesktopVersion, isDesktop, systemList } from "../downloads.ts";
import type { ShellTool } from "../releases.ts";
import { AppTile } from "./app-tile.tsx";
import { ArrowRightIcon, CloudIcon, DeviceIcon, ShieldIcon, SparkIcon } from "./icons.tsx";
import { Link } from "./link.tsx";

/** The one privacy fact worth showing on a card: offline, or cloud storage. */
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
 * An app in a grid: its tile, a link that opens it, its description and a link to its details. The
 * whole card opens the app. `note` says why a search lists the app when its own text does not.
 */
export function AppCard(props: {
	tool: ShellTool;
	headingLevel?: 2 | 3;
	note?: string | undefined;
}) {
	const hue = () => {
		const tile = tileColours(props.tool.project);
		return { "--app-hue": tile.letters, "--app-edge": tile.border };
	};
	return (
		<article class="card app-card" style={hue()}>
			<div class="app-card__head">
				<AppTile name={props.tool.name} project={props.tool.project} />
				<Dynamic component={`h${props.headingLevel ?? 2}`} class="app-card__name">
					<Link href={appHref(props.tool)}>{props.tool.name}</Link>
				</Dynamic>
				<ArrowRightIcon size={16} class="app-card__go" />
			</div>
			<Show when={props.note}>
				<p class="app-card__note">
					<SparkIcon size={14} />
					{props.note}
				</p>
			</Show>
			<p class="app-card__description">
				{props.tool.description === "" ? fallbackDescription(props.tool) : props.tool.description}
			</p>
			<div class="app-card__footer">
				<div class="app-card__badges">
					<Show when={isDesktop(props.tool)} fallback={<PrivacyBadge tool={props.tool} />}>
						<DesktopBadge />
					</Show>
					<Show when={hasDesktopVersion(props.tool)}>
						<DesktopVersionBadge />
					</Show>
				</div>
				<Link href={`/apps/${props.tool.id}`} class="quiet-link app-card__details">
					Details<span class="visually-hidden"> about {props.tool.name}</span>
				</Link>
			</div>
		</article>
	);
}
