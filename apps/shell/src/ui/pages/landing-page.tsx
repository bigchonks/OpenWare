import { type Component, For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { releases } from "../../releases.ts";
import { account } from "../../services/account.ts";
import { AppCard } from "../app-card.tsx";
import { HeroArt } from "../hero-art.tsx";
import {
	AppsIcon,
	ArrowRightIcon,
	BrowserIcon,
	CloudIcon,
	HandoffIcon,
	type IconProps,
	ShieldIcon,
} from "../icons.tsx";
import { Link } from "../link.tsx";

const FEATURED = 6;

const REASONS: { icon: Component<IconProps>; title: string; text: string }[] = [
	{
		icon: ShieldIcon,
		title: "Private by default",
		text: "Files are processed in your browser. Nothing is uploaded unless you save it to the cloud.",
	},
	{
		icon: BrowserIcon,
		title: "Nothing to install",
		text: "Apps open in a browser tab on any computer, and updates arrive on their own.",
	},
	{
		icon: CloudIcon,
		title: "One account, 1 GB of storage",
		text: "A free account keeps 1 GB of files in the cloud, so you can pick up on another computer.",
	},
	{
		icon: HandoffIcon,
		title: "Apps work together",
		text: "Send a file from one app straight to another, without downloading it first.",
	},
];

const STEPS: { title: string; text: string }[] = [
	{
		title: "Open an app",
		text: "Pick an app from the catalog. It opens in your browser in moments.",
	},
	{
		title: "Add your files",
		text: "Choose files from your device, or from your cloud storage when you are signed in.",
	},
	{
		title: "Save the result",
		text: "Download it, keep it in the cloud, or open it in another app.",
	},
];

function HeroActions() {
	const signedIn = () => account.state().status === "signed-in";
	return (
		<div class="hero__actions">
			<Link href="/apps" class="button button--primary button--large">
				Browse apps
				<ArrowRightIcon />
			</Link>
			<Show
				when={!signedIn()}
				fallback={
					<Link href="/files" class="button button--secondary button--large">
						Go to your files
					</Link>
				}
			>
				<Link href="/account" class="button button--secondary button--large">
					Create free account
				</Link>
			</Show>
		</div>
	);
}

function Hero() {
	const count = () => releases.tools().length;
	return (
		<section class="hero" aria-labelledby="landing-heading">
			<div class="container hero__inner">
				<div class="hero__copy">
					<Show when={count() > 0}>
						<p class="hero__pill">
							<AppsIcon size={14} />
							{count() === 1 ? "1 app" : `${count()} apps`} ready to use
						</p>
					</Show>
					<h1 id="landing-heading" class="hero__title">
						Browser apps for everyday work with files
					</h1>
					<p class="hero__lead">
						Open an app in a tab and get to work. Nothing to install, and your files stay on your
						device unless you choose the cloud.
					</p>
					<HeroActions />
				</div>
				<HeroArt tools={releases.tools()} />
			</div>
		</section>
	);
}

function FeaturedApps() {
	const featured = () => releases.tools().slice(0, FEATURED);
	return (
		<section class="landing-section" aria-labelledby="featured-heading">
			<div class="container">
				<div class="landing-section__header">
					<div>
						<h2 id="featured-heading">Apps</h2>
						<p>Pick an app and start working. Every app runs in your browser.</p>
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
					<ul class="grid landing-apps">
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

function WhySuite() {
	return (
		<section class="landing-section landing-section--band" aria-labelledby="why-heading">
			<div class="container">
				<div class="landing-section__header">
					<div>
						<h2 id="why-heading">Why Suite</h2>
						<p>Made for quick work with files, on any computer.</p>
					</div>
				</div>
				<ul class="reasons">
					<For each={REASONS}>
						{(reason) => (
							<li class="reason">
								<span class="reason__icon">
									<Dynamic component={reason.icon} />
								</span>
								<h3>{reason.title}</h3>
								<p>{reason.text}</p>
							</li>
						)}
					</For>
				</ul>
			</div>
		</section>
	);
}

function HowItWorks() {
	return (
		<section class="landing-section" aria-labelledby="how-heading">
			<div class="container">
				<div class="landing-section__header">
					<div>
						<h2 id="how-heading">How it works</h2>
						<p>Three steps, and no setup.</p>
					</div>
				</div>
				<ol class="steps">
					<For each={STEPS}>
						{(step, index) => (
							<li class="step">
								<span class="step__number" aria-hidden="true">
									{index() + 1}
								</span>
								<h3>{step.title}</h3>
								<p>{step.text}</p>
							</li>
						)}
					</For>
				</ol>
			</div>
		</section>
	);
}

function ClosingCall() {
	return (
		<section class="landing-section landing-section--closing" aria-labelledby="closing-heading">
			<div class="container">
				<div class="closing">
					<h2 id="closing-heading">Start with an app</h2>
					<p>Apps work without an account. Create one when you want your files in the cloud.</p>
					<Link href="/apps" class="button button--primary button--large">
						Browse apps
						<ArrowRightIcon />
					</Link>
				</div>
			</div>
		</section>
	);
}

/** The landing page at /. */
export function LandingPage() {
	return (
		<div class="landing">
			<Hero />
			<FeaturedApps />
			<WhySuite />
			<HowItWorks />
			<ClosingCall />
		</div>
	);
}
