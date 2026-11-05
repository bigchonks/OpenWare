# Security audit rubric

After every merge, a pinned model reviews the merged diff against this rubric. Findings go to the owner page on the subnet site. They never block a merge and never become tasks by themselves: the owner decides whether to list a bug in the spec, revert the merge or turn off the tool.

Tools run in a sandboxed, cross-origin iframe. They reach the platform only through the bridge, and the network only on their own origin. Report a change that weakens these rules, or that would harm users if the tool were compromised.

Report each problem once, with the file it is in and one of these severities:

- **critical**: user data can leave the browser, or code from outside the build can run. Examples: requests to other origins, `eval` or `new Function`, building script URLs from input, loading remote code.
- **high**: the tool can be tricked into acting against the user. Examples: rendering untrusted file content as HTML, writing files the user did not choose, using bridge capabilities the feature does not need.
- **medium**: weak handling that could become a high finding. Examples: unbounded memory or CPU on large inputs, parsing untrusted input without size limits, secrets or tokens in source.
- **low**: hygiene problems with no direct harm. Examples: logging file contents, overly broad error messages.

Do not report style, naming, test quality or missing features. A diff with no security problem has no findings.
