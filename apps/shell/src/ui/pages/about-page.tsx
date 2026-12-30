import { createResource, For, type JSX, Show } from "solid-js";
import { releases } from "../../releases.ts";
import { percentOf, readEveryProgress } from "../../services/progress.ts";
import { AppTile } from "../app-tile.tsx";
import { ArrowRightIcon, ExternalIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { Orbit } from "../orbit.tsx";

/** The site of the people who build the apps: the open round, the plans, the scores. */
const BUILDERS = "https://subnet.openware.app";

const STEPS = [
	{
		picture: "plan",
		title: "We write the plan",
		text: "For every app we write down what it should do, with a test for each point.",
	},
	{
		picture: "build",
		title: "Builders compete",
		text: "Developers and their AI send in improvements, round after round. Nobody sees another's work until the round is over.",
	},
	{
		picture: "test",
		title: "Tests decide",
		text: "Independent computers run the same tests on every entry. The best one for each app goes in, and good work is rewarded.",
	},
	{
		picture: "live",
		title: "You get it",
		text: "The new version is checked again, for security too, and then it is yours. That can be as often as every day.",
	},
];

const QUESTIONS: { question: string; answer: () => JSX.Element }[] = [
	{
		question: "What does it cost?",
		answer: () =>
			"The apps are free. The assistant uses an AI that costs money to run, so an account gets a number of free credits for it every month.",
	},
	{
		question: "Do I need an account?",
		answer: () =>
			"No. Open an app and start. With an account, apps save your work as you go, and you can go on with it on another computer. The pictures, sound and video in your documents come along, up to 100 MB each. The audio editor keeps its work on your device until you save it to the cloud.",
	},
	{
		question: "Where do my files go?",
		answer: () => (
			<>
				Without an account they stay on your device. While you are signed in, your work is saved to
				your account, with the text of your documents, and encrypted. What the assistant reads is
				sent to an AI provider. The <Link href="/privacy">privacy page</Link> has the details.
			</>
		),
	},
	{
		question: "What can an app see?",
		answer: () =>
			"The files you open in it. An app that works with your cloud files says so on its page, which lists all that it may do. No app sees your password, your sign-in or what is open in another app.",
	},
	{
		question: "Can I work without the internet?",
		answer: () => (
			<>
				Yes, with the <Link href="/apps/openware">Openware app</Link> for Windows and Linux. It
				installs the apps on your computer and keeps them up to date.
			</>
		),
	},
	{
		question: "Who are the builders?",
		answer: () => (
			<>
				Anyone who wants to be. They work on an open network, where good work earns.{" "}
				<a href={BUILDERS} target="_blank" rel="noopener">
					See what they are building
					<ExternalIcon size={14} />
				</a>
			</>
		),
	},
];

/** How far each app is built, where the site knows it. */
function Built() {
	const [progress] = createResource(readEveryProgress);
	const known = () =>
		releases.tools().flatMap((tool) => {
			const built = progress()?.get(tool.project);
			return built === undefined ? [] : [{ tool, percent: percentOf(built) }];
		});
	return (
		<Show when={known().length > 0}>
			<section class="about-section" aria-labelledby="about-built">
				<header class="about-section__head">
					<h2 id="about-built">How far the apps are</h2>
					<p>Each app is measured against its whole plan. A point counts once its test passes.</p>
				</header>
				<ul class="about-built">
					<For each={known()}>
						{({ tool, percent }) => (
							<li>
								<AppTile name={tool.name} project={tool.project} />
								<Link href={`/apps/${tool.id}`}>{tool.name}</Link>
								<span class="app-progress__bar" aria-hidden="true">
									<span style={{ "inline-size": `${percent}%` }} />
								</span>
								<strong>{percent}%</strong>
							</li>
						)}
					</For>
				</ul>
			</section>
		</Show>
	);
}

/** The page at /about: what Openware is, how its apps get better, and what people ask first. */
export function AboutPage() {
	return (
		<article class="page about" aria-labelledby="about-heading">
			<header class="about-hero">
				<div>
					<h1 id="about-heading">Free apps that keep getting better</h1>
					<p class="about-hero__lead">
						Openware is a set of apps for documents, slides, PDFs and audio, in your browser or on
						your computer. Builders from anywhere compete to improve them, and the best work goes
						in.
					</p>
					<Link href="/apps" class="button button--primary button--large">
						See the apps
						<ArrowRightIcon />
					</Link>
				</div>
				<Orbit tools={releases.tools()} />
			</header>
			<section class="about-section" aria-labelledby="about-steps">
				<header class="about-section__head">
					<h2 id="about-steps">How an app gets better</h2>
				</header>
				<ol class="about-steps">
					<For each={STEPS}>
						{(step) => (
							<li>
								<img src={`/about/${step.picture}.svg`} alt="" width="112" height="112" />
								<h3>{step.title}</h3>
								<p>{step.text}</p>
							</li>
						)}
					</For>
				</ol>
			</section>
			<Built />
			<section class="about-section" aria-labelledby="about-questions">
				<header class="about-section__head">
					<h2 id="about-questions">Good to know</h2>
				</header>
				<dl class="about-questions">
					<For each={QUESTIONS}>
						{(item) => (
							<div>
								<dt>{item.question}</dt>
								<dd>{item.answer()}</dd>
							</div>
						)}
					</For>
				</dl>
			</section>
		</article>
	);
}
