import { type Component, For, Show } from "solid-js";
import { releases } from "../../releases.ts";
import { account } from "../../services/account.ts";
import { openSignIn } from "../../services/sign-in.ts";
import { AppCard } from "../app-card.tsx";
import {
	AppsIcon,
	ArrowRightIcon,
	BrowserIcon,
	CodeIcon,
	type IconProps,
	ShieldIcon,
} from "../icons.tsx";
import { Link } from "../link.tsx";
import { DownloadButton, downloadFacts, OPENWARE_PAGE } from "../openware-download.tsx";
import { Orbit, ProductShot } from "./landing-visuals.tsx";

const FEATURED = 6;

const POINTS: { icon: Component<IconProps>; title: string; text: string }[] = [
	{
		icon: CodeIcon,
		title: "Open source",
		text: "Every app is open source, licensed under the AGPL.",
	},
	{
		icon: ShieldIcon,
		title: "Private by default",
		text: "Files are processed on your device. Nothing is uploaded unless you save it to your account.",
	},
	{
		icon: BrowserIcon,
		title: "In a tab or on your desktop",
		text: "Open an app in the browser with nothing to install, or install it and work without a connection.",
	},
];

/** The desktop app's download first, then the catalog; the catalog alone on a release without it. */
function Actions() {
	const openware = () => releases.openwareApp();
	return (
		<div class="landing-actions">
			<Show when={openware()}>
				{(app) => <DownloadButton openware={app()} class="button button--primary button--large" />}
			</Show>
			<Link
				href="/apps"
				class={`button button--large ${openware() === undefined ? "button--primary" : "button--secondary"}`}
			>
				Browse apps
				<ArrowRightIcon />
			</Link>
		</div>
	);
}

function Hero() {
	return (
		<section class="hero" aria-labelledby="landing-heading">
			<div class="container hero__inner">
				<div class="hero__copy">
					<h1 id="landing-heading" class="hero__title">
						Open source apps for everyday work
					</h1>
					<p class="hero__lead">
						Edit audio, PDFs and more in your browser, or install the apps on your desktop. Free to
						use, with no account needed to start.
					</p>
					<Actions />
					<Show when={releases.openwareApp()}>
						{(app) => (
							<p class="hero__note">
								<Show when={downloadFacts(app())}>{(facts) => <>{facts()}. </>}</Show>
								<Link href={OPENWARE_PAGE}>All downloads</Link>
							</p>
						)}
					</Show>
				</div>
				<Orbit tools={releases.tools()} />
			</div>
		</section>
	);
}

function FeaturedApps() {
	const featured = () => releases.tools().slice(0, FEATURED);
	return (
		<section class="landing-section" aria-labelledby="featured-heading">
			<div class="container">
				<div class="landing-section__head">
					<div>
						<h2 id="featured-heading">Apps</h2>
						<p>Professional tools for audio, documents and more. Each one opens in seconds.</p>
					</div>
					<Show when={featured().length > 0}>
						<Link href="/apps" class="arrow-link">
							See all apps
							<ArrowRightIcon />
						</Link>
					</Show>
				</div>
				<Show
					when={featured().length > 0}
					fallback={
						<div class="empty-state">
							<AppsIcon size={32} />
							<p class="empty-state__title">No apps yet</p>
							<p>Apps appear here as soon as they are published. Check back soon.</p>
						</div>
					}
				>
					<ul class="grid app-grid">
						<For each={featured()}>
							{(tool) => (
								<li>
									<AppCard tool={tool} headingLevel={3} />
								</li>
							)}
						</For>
					</ul>
				</Show>
			</div>
		</section>
	);
}

function Workspace() {
	return (
		<section class="landing-section" aria-labelledby="workspace-heading">
			<div class="container">
				<div class="landing-section__head landing-section__head--centred">
					<div>
						<h2 id="workspace-heading">Every app is a session</h2>
						<p>
							Open as many as you need and switch between them in the sidebar. Sign in and your
							sessions are saved to your account, ready on any computer.
						</p>
					</div>
				</div>
				<div class="landing-shot">
					<ProductShot />
				</div>
				<ul class="points">
					<For each={POINTS}>
						{(point) => (
							<li class="point">
								<point.icon size={20} />
								<h3>{point.title}</h3>
								<p>{point.text}</p>
							</li>
						)}
					</For>
				</ul>
			</div>
		</section>
	);
}

function AccountLine() {
	return (
		<Show
			when={account.state().status !== "signed-in"}
			fallback={
				<p class="closing__account">
					<Link href="/files">Go to your files</Link>
				</p>
			}
		>
			<p class="closing__account">
				Want your sessions on every computer?{" "}
				<button type="button" onClick={() => void openSignIn("sign-up")}>
					Create free account
				</button>
			</p>
		</Show>
	);
}

function ClosingCall() {
	return (
		<section class="landing-section closing" aria-labelledby="closing-heading">
			<div class="container closing__inner">
				<h2 id="closing-heading">Start working in seconds</h2>
				<p>Every app works without an account, in the browser or on your desktop.</p>
				<Actions />
				<AccountLine />
			</div>
		</section>
	);
}

/** The landing page at /: the apps circling the Openware mark, the apps, the workspace and a start. */
export function LandingPage() {
	return (
		<div class="landing">
			<Hero />
			<FeaturedApps />
			<Workspace />
			<ClosingCall />
		</div>
	);
}
