# Security policy

## Report a vulnerability privately

Please do not open a public issue for a security problem. Use GitHub's private reporting instead: open the **Security** tab of this repository, choose **Report a vulnerability**, and describe what you found. [How private reporting works](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability).

Include:

- the page or file affected;
- the steps to reproduce it, and what you expected to happen instead;
- the browser and version, if it depends on one.

We will reply privately and can credit you in the fix if you ask.

## What is in scope

- The website at <https://beaconyard.rmgn.net> and the code in `site/`.
- The build and deploy files: `.github/`, `vercel.json` and the scripts in `site/scripts/`.
- Lesson code that teaches something unsafe as if it were safe, for example a remote handler that trusts the client. That is a content bug with security impact, so please report it the same way.

## What is out of scope

- Roblox itself, Roblox Studio and the Roblox Creator Hub. Report those to Roblox.
- Third-party services we link to or embed, such as YouTube.
- Findings that need a modified browser, a malicious extension or physical access to a learner's computer.
- Missing headers or settings that you cannot show leading to a real attack.

## What the site does and does not hold

The site is static files. It has no accounts, no server-side code and no database. Learner progress lives in the browser's local storage and is never sent anywhere. The security headers it ships with are in `vercel.json`.

## Supported versions

Only the current `main` branch and the live site are supported.
