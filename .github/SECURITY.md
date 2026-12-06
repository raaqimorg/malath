# Security Policy

## Reporting a vulnerability

Never open a public issue for a vulnerability. Report it privately: on the repository's **Security** tab, select **Report a vulnerability**, with the details and the steps to reproduce it.

We acknowledge each report, and fix the problem with you before any public disclosure.

## Scope

Malath is a static site: no server, no accounts, no forms, no third-party requests. It keeps your choices in the browser's local storage and caches itself with a service worker. Only the live site and `main` are supported.

In scope:

- Script injection, or any way to make the page load or run content from another origin.
- A way to make the service worker serve a page or file the site did not publish.
- A problem in the build or the GitHub Actions workflows, such as a compromised dependency.
