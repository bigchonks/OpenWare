# D88: The Example, the PDF toolkit and the browser audio editor are not products

Status: accepted.

## Context

The Example and the PDF toolkit were made to test the platform and the subnet, and the browser audio editor came before the desktop one. Nobody would choose them over what they already use, yet they were listed beside Slides, Press and the desktop audio editor, and the PDF toolkit had the whole emission share.

Many of our own tests need an app that uses every capability, and a small app that a simulated miner can improve in minutes.

## Decision

- **The browser audio editor is deleted**, with its spec, fixtures and tests. The desktop audio editor keeps the tests the two shared.
- **The Example and the PDF toolkit are practice apps of the tests.** They are in `tests/example` and `tests/pdf-toolkit`, and what a product has besides is in `tests/practice`. They are not in `product/`, so no site, miner or release has them.
- **Tests that need them where a product's files are work on a copy** of the repository, made by [`subnet/e2e/practice.py`](../../subnet/e2e/practice.py).
- **Slides and Press have half of the emission each.**

## Consequences

- An app is a product when `product/projects.yaml` lists it, and only then.
- The browser tests run with the test tools (`OPENWARE_TEST_TOOLS=1`), which now include the Example.
- The code of the deleted apps is in the git history.
