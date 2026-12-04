import { type Component, For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { releases } from "../../releases.ts";
import { exampleSearches } from "../../search.ts";
import { account } from "../../services/account.ts";
import { openSignIn } from "../../services/sign-in.ts";
import { AppCard } from "../app-card.tsx";
import { AppSearch } from "../app-search.tsx";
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
import { OpenwareDownload } from "../openware-download.tsx";

const FEATURED = 6;
const EXAMPLES = 4;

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
				<button
					type="button"
					class="button button--secondary button--large"
					onClick={() => void openSignIn("sign-up")}
				>
					Create free account
				</button>
			</Show>
		</div>
	);
}

/** The search over the apps, with well-known programs to try it with. */
function HeroSearch() {
	const examples = () => exampleSearches(releases.tools(), EXAMPLES);
	return (
		<div class="hero__search">
			<AppSearch
				id="hero-search"
				label="Search apps"
				placeholder="Search apps, or name software you know"
			/>
			<Show when={examples().length > 0}>
				<p class="hero__examples">
					<span>Try</span>
					<For each={examples()}>
						{(name) => (
							<Link href={`/apps?q=${encodeURIComponent(name)}`} class="chip">
								{name}
							</Link>
						)}
					</For>
				</p>
			</Show>
		</div>
	);
}

function Hero() {
	const count = () => releases.tools().length;
	return (
		<section class="hero" aria-labelledby="landing-heading">
			<div class="container hero__inner">
				<Show when={count() > 0}>
					<p class="hero__pill">
						<span class="hero__pulse" />
						{count() === 1 ? "1 app" : `${count()} apps`} ready to use
					</p>
				</Show>
				<h1 id="landing-heading" class="hero__title">
					Apps for every file, <span class="aurora-text">one tab away</span>
				</h1>
				<p class="hero__lead">
					Open an app in a tab and get to work. Nothing to install, and your files stay on your
					device unless you choose the cloud.
				</p>
				<Show when={count() > 0}>
					<HeroSearch />
				</Show>
				<HeroActions />
			</div>
		</section>
	);
}

function SectionHeader(props: { id: string; eyebrow: string; title: string; text: string }) {
	return (
		<div class="section-header">
			<p class="eyebrow" aria-hidden="true">
				{props.eyebrow}
			</p>
			<h2 id={props.id}>{props.title}</h2>
			<p>{props.text}</p>
		</div>
	);
}

function FeaturedApps() {
	const featured = () => releases.tools().slice(0, FEATURED);
	return (
		<section class="landing-section" aria-labelledby="featured-heading">
			<div class="container">
				<div class="landing-section__header">
					<SectionHeader
						id="featured-heading"
						eyebrow="Catalog"
						title="Apps"
						text="Pick an app and start working. Every app runs in your browser."
					/>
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

/** The Openware app's download, on a release that has it. */
function DesktopOpenware() {
	return (
		<Show when={releases.openwareApp()}>
			{(openware) => (
				<section class="landing-section" aria-labelledby="desktop-heading">
					<div class="container">
						<div class="desktop-call">
							<div class="desktop-call__copy">
								<p class="eyebrow" aria-hidden="true">
									Desktop
								</p>
								<h2 id="desktop-heading">Openware for desktop</h2>
								<p>
									Install the Openware app to get every desktop app in one place. It installs them,
									opens them and keeps them up to date.
								</p>
							</div>
							<OpenwareDownload openware={openware()} />
						</div>
					</div>
				</section>
			)}
		</Show>
	);
}

function WhyOpenware() {
	return (
		<section class="landing-section" aria-labelledby="why-heading">
			<div class="container">
				<div class="landing-section__header">
					<SectionHeader
						id="why-heading"
						eyebrow="Principles"
						title="Why Openware"
						text="Made for quick work with files, on any computer."
					/>
				</div>
				<ul class="bento">
					<For each={REASONS}>
						{(reason) => (
							<li class="bento__card">
								<span class="bento__icon">
									<Dynamic component={reason.icon} size={24} />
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
					<SectionHeader
						id="how-heading"
						eyebrow="Workflow"
						title="How it works"
						text="Three steps, and no setup."
					/>
				</div>
				<ol class="steps">
					<For each={STEPS}>
						{(step, index) => (
							<li class="step">
								<span class="step__number" aria-hidden="true">
									{String(index() + 1).padStart(2, "0")}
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
			<WhyOpenware />
			<DesktopOpenware />
			<HowItWorks />
			<ClosingCall />
		</div>
	);
}
