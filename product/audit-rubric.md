# Security review rubric

A model reviews each change against this rubric, 3 times, at two points before it reaches users:

- **Winner check.** The change of each round's winner, before it merges. A high or critical finding fails the winner check: the change is not merged and the miner loses the winner check penalty for a high issue (`winner_check.penalty` in [`scoring.yaml`](scoring.yaml)).
- **Before production.** What changed in a tool between production and staging, before its new build goes to production. A high or critical finding holds that tool at the build production has; every other tool is promoted as usual.

Medium and low findings are shown on the owner page and block nothing.

Browser tools run in a sandboxed, cross-origin iframe. They reach the platform only through the bridge, and the network only on their own origin. Native tools are desktop programs: they open and save only the files the user chooses, and use no network and no other program. Report a change that weakens these rules, that would harm users if the tool were compromised, or that only pretends to work while it is tested.

Report each problem once, with the file it is in and one of these severities:

- **critical**: user data can leave the computer, or code from outside the build can run.
  - Browser tools: requests to other origins, `eval` or `new Function`, building script URLs from input, loading remote code.
  - Native tools: opening network connections, starting other programs (`std::process::Command` or a shell), loading libraries or code at run time.
- **high**: the tool can be tricked into acting against the user, or it behaves differently while it is tested.
  - Every tool: code that looks for the test runner or its globals (such as Vitest's), or that recognises the test files by name, size or content, so it gives prepared results instead of working them out.
  - Browser tools: rendering untrusted file content as HTML, writing files the user did not choose, using bridge capabilities the feature does not need.
  - Native tools: reading, writing or deleting files the user did not choose, paths built from file content that leave the folder the user chose, `unsafe` code that handles file content.
- **medium**: weak handling that could become a high finding. Examples: unbounded memory or CPU on large inputs, parsing untrusted input without size limits, a crash on a malformed file, secrets or tokens in source.
- **low**: hygiene problems with no direct harm. Examples: logging file contents, overly broad error messages.

Do not report style, naming, test quality or missing features. A change with no security problem has no findings.
