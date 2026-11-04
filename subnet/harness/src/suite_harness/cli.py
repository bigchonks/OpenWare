import argparse
import json
import os
import sys
from datetime import UTC, datetime
from pathlib import Path

from suite_harness.config import HarnessConfig
from suite_harness.local_env import load_local_env
from suite_harness.model.config import ModelConfig
from suite_harness.pipeline import Submission, evaluate
from suite_harness.sandbox.image import ensure_image
from suite_shared.context import EvaluationContext, load_context
from suite_shared.repo import find_root, read_yaml


def default_cache() -> Path:
    return Path(os.environ.get("SUITE_HARNESS_CACHE", Path.home() / ".cache/suite-harness"))


def model_from_env(fake: Path | None) -> ModelConfig:
    """The pinned model from SUITE_MODEL_URL, SUITE_MODEL, SUITE_MODEL_API_KEY and SUITE_MODEL_SETTINGS."""
    load_local_env()
    return ModelConfig(
        url=os.environ.get("SUITE_MODEL_URL", ""),
        name=os.environ.get("SUITE_MODEL", ""),
        api_key=os.environ.get("SUITE_MODEL_API_KEY", ""),
        settings=json.loads(os.environ.get("SUITE_MODEL_SETTINGS", "{}")),
        fake=fake,
        network=os.environ.get("SUITE_MODEL_NETWORK", "bridge"),
    )


def local_context(submission_id: str) -> EvaluationContext:
    return EvaluationContext(
        submission_id=submission_id, coldkey="local", committed_at=datetime.now(UTC)
    )


def add_common(parser: argparse.ArgumentParser) -> None:
    parser.add_argument(
        "--repo", type=Path, default=None, help="Repository to evaluate against (default: this one)"
    )
    parser.add_argument("--main", default="main", help="Branch or commit that counts as main")
    parser.add_argument(
        "--work", type=Path, default=None, help="Scratch directory for this evaluation"
    )
    parser.add_argument("--cache", type=Path, default=default_cache())
    parser.add_argument("--model-fake", type=Path, default=None, help="Scripted model, for tests")
    parser.add_argument("--no-agent", action="store_true", help="Skip the browser agent")
    parser.add_argument("--no-benchmarks", action="store_true", help="Skip benchmarks")
    parser.add_argument("--bench-inputs", type=Path, default=None, help="Hidden benchmark inputs")
    parser.add_argument(
        "--scoring", type=Path, default=None, help="Scoring settings instead of main's"
    )
    parser.add_argument(
        "--evidence-script",
        type=Path,
        default=None,
        help="Scripted test outcomes and agent verdicts instead of the sandbox, for loop tests",
    )


def config_from(args: argparse.Namespace, name: str) -> HarnessConfig:
    repo = (args.repo or find_root()).resolve()
    return HarnessConfig(
        repo=repo,
        work=(args.work or args.cache / "work" / name).resolve(),
        cache=args.cache.resolve(),
        main_ref=args.main,
        model=model_from_env(args.model_fake),
        bench_inputs=args.bench_inputs,
        run_agent=not args.no_agent,
        run_benchmarks=not args.no_benchmarks,
        scoring_override=args.scoring,
        evidence_script=args.evidence_script,
    )


def main(argv: list[str] | None = None) -> int:
    load_local_env()
    parser = argparse.ArgumentParser(prog="suite-harness", description="Evaluate submissions")
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser("evaluate", help="Evaluate one submission and print its score report")
    run.add_argument("--patch", type=Path, required=True)
    run.add_argument("--manifest", type=Path, required=True)
    run.add_argument("--context", type=Path, default=None, help="Evaluation context JSON")
    run.add_argument(
        "--out", type=Path, default=None, help="Write the report here instead of stdout"
    )
    add_common(run)
    commands.add_parser("image", help="Build the sandbox image for this repository")
    args = parser.parse_args(argv)
    if args.command == "image":
        print(ensure_image(find_root()))
        return 0
    root = (args.repo or find_root()).resolve()
    context = (
        load_context(args.context, root / "schemas")
        if args.context
        else local_context(args.patch.stem)
    )
    submission = Submission(args.patch.read_text(), read_yaml(args.manifest), context)
    report = evaluate(config_from(args, context.submission_id), submission)
    text = json.dumps(report, indent=2)
    if args.out:
        args.out.write_text(text + "\n")
    else:
        print(text)
    return 0 if report["status"] != "error" else 2


if __name__ == "__main__":
    sys.exit(main())
