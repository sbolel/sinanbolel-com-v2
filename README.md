# @sbolel/website

Sinan Bolel's personal website.

## Description

This project is a personal website for Sinan Bolel. The website includes a home page with contact information and a chat feature.

## Requirements

- Node 26.14.0 LTS (see `.nvmrc`)
- Yarn 4.19.0 (vendored in `.yarn/releases`)
- Java 21 for Firestore emulator-backed rules tests

## Technologies Used

- React
- Material-UI
- Firebase (Firestore)
- TypeScript

## Features

- Responsive design
- Real-time chat functionality
- Integration with Firebase for data storage
- Messages stored in a scalable subcollection structure
- Secure Firestore rules ensuring data privacy

## Setup

1. Clone the repository
2. Install dependencies with `yarn install`
3. Set up a Firebase project and add your configuration to the project
4. Deploy the versioned Firestore rules and indexes using the release checklist

This app uses Cloud Firestore rules only. It does not use Firebase Realtime Database rules.

## Chat data contract

Chat uses Firebase anonymous authentication independently of Cognito. New chats
store exactly `userId` (the authenticated owner's UID) and `createdAt` (a server
timestamp). New messages in `chats/{chatId}/messages` store exactly `body`
(nonblank plain text up to 4,096 UTF-8 bytes), `from` (the same UID), and
`createdAt` (a server timestamp). These write checks apply when a document is
created. Existing chats and messages remain readable by their owners under the
same read rules.

The chat dialog restores a returning visitor's browser identity on demand.
New visitors choose **Start chat** before registration. The first confirmed
send creates the session and atomically writes delivery and rate state. See
the [chat cutover and retention guide](docs/chat-cutover-and-retention.md)
for browser requirements, recovery, and the storage contract.

Chat uses the `(default)` Firestore database. Set
`VITE_FIREBASE_FIRESTORE_CHAT='(default)'`; the application also uses `(default)`
when this variable is unset. Keep the application and deployment configuration
aligned with the intended Firebase project and database.

The chat list filters `chats` by `userId` and sorts by descending `createdAt`.
`firestore.indexes.json` declares the collection-scoped composite index for this
query. The local Firestore emulator can check the query and rules, but index
readiness must be verified against the intended cloud database.
[Firestore index management](https://firebase.google.com/docs/firestore/query-data/indexing)

## GitHub release

After approval, run the **CI/CD** workflow on `main` with **Publish a GitHub
release from main** selected. The workflow verifies the requested revision
and attaches `site-dist.tar.gz` to the release. The archive extracts to the
root of the built site with its asset paths intact. The local release archive
test in `yarn ci` requires the `tar` command.

## Manual chat release

Deploy Firestore rules, indexes, and Hosting explicitly after the release
checks. Complete this checklist when changing the chat contract, queries, or
rules.

1. Review the changes and run `yarn ci`, `yarn test:browser`, and
   `yarn build`. Confirm the build
   configuration uses the intended Firebase project and `(default)` database.
2. Obtain maintainer approval for production deployments and synthetic test
   messages.
3. In the Firebase Console, verify the signed-in account, project ID,
   `(default)` database, current published rules, composite indexes, and current
   Hosting version.
   Save credential-free rollback references for the previous rules and Hosting
   release.
4. Compare the cloud index inventory with `firestore.indexes.json`. Preserve any
   unrelated indexes if the CLI prompts to delete them. Deploy the intended
   index with
   `yarn exec firebase deploy --config firebase.json --project YOUR_FIREBASE_PROJECT_ID --only firestore:indexes`.
   Wait until the `chats` index is enabled in the Console before publishing a
   frontend that requires it.
5. For the transactional chat cutover, publish the matching Hosting build
   and Firestore rules together in an approved maintenance window. Follow the
   [coordinated release steps](docs/chat-cutover-and-retention.md#coordinated-release).
   Deploy Hosting with
   `yarn exec firebase deploy --config firebase.json --project YOUR_FIREBASE_PROJECT_ID --only hosting`.
   Use the same verified project for Hosting and Firestore and confirm the
   published bundle selects that project and `(default)`.
6. Inspect the project ID in the `deploy:firestore-rules` script in `package.json`
   before running `yarn deploy:firestore-rules`. The script targets this
   repository's deployment project; update it before deploying a fork. It uses
   `firebase.json` to deploy rules to `(default)`, without deploying Hosting or
   indexes.
7. Open the Firebase Console's Firestore **Rules** tab with `(default)` selected.
   Read back the published source and compare it with the reviewed
   `firestore.rules`; verify the publication time. Allow rules propagation before
   testing new connections.
8. After authorization for the smoke test, use a fresh visitor session and send
   two labelled synthetic messages: `Chat smoke test 1 <timestamp>` and
   `Chat smoke test 2 <timestamp>`. Verify the first creates a conversation, the
   second reuses it, both appear after successful writes, and refreshing restores
   both without permission errors. Record only release references, rule hashes,
   timestamps, and test outcomes; do not record tokens or message contents.

If transactional chat verification fails, restore the previous compatible
Hosting and rules pair. Keep other databases, indexes, and historical messages
outside the release scope unless the change explicitly requires them.

## Content Security Policy rollout

Vite emits an enforcing CSP meta tag in the application HTML and uses the same
policy for the development server's response header. For federated sign-in, set
`VITE_IDP_ENABLED=true` and set `VITE_COGNITO_DOMAIN` to the registered
managed-login hostname, such as `login.example.com`. The policy adds its exact
HTTPS origin so the callback can post to `/oauth2/token`. When federation is
disabled or the hostname is missing or malformed, the policy omits that origin.

Firebase Hosting serves `Content-Security-Policy: frame-ancestors 'none'` and
`X-Frame-Options: DENY` as response headers. The report-only header covers fixed
directives. Connection restrictions are enforced by the build-specific policy.
`yarn preview` serves the CSP and framing headers for inspecting the built app.
`yarn build` also tests the actual Hosting emulator responses, including
`/app`, `/auth`, `/auth/login`, `/auth/logout`, redirects, public assets, and
custom HTTP 404 responses.

Use the browser console or `securitypolicyviolation` events during the rehearsal.
Verify password sign-in, federated return, session refresh, logout, and chat
send, subscription, and reload in Chromium and Safari. Use an isolated Firebase
project and a Cognito app client with a verified managed-login domain and
registered HTTPS return URLs. Confirm the deployed HTML includes the configured
origin and that the callback's token exchange reaches that origin without a CSP
violation. A Hosting preview channel uses the backends selected by the build.

Before moving the application policy from meta to a response header, rehearse
the complete header with the environment-specific origins on an isolated target.
Deploy it with the matching application build and verify the public responses
and approved smoke flows. Record the prior Hosting version for rollback.

## Public link redirects

The homepage uses direct résumé, GitHub, LinkedIn, and Stack Overflow links.
Hosting redirects the known short aliases for these destinations, Calendly,
and Twitter directly, including the corresponding
`/url/{cv,github,linkedin,stackoverflow,cal,twitter}` paths. Each alias accepts
an optional trailing slash. Résumé aliases point to the canonical PDF on
`sinanbolel.com`, including when requested from another Hosting hostname.

The repository targets Hosting site `sinanbolel` in Firebase project
`project-8970125030784982605`. Before approving a release, verify in Firebase
Hosting that the site serves both `sinanbolel.com` and `link.sinanbolel.com`.
For a redirect-only release, verify the current live release, keep its
deployed files and unrelated configuration, and record the previous release
for rollback. After an approved deployment, check the direct alias redirects
on both domains.
[Firebase Hosting custom domain inventory](https://firebase.google.com/docs/reference/hosting/rest/v1beta1/projects.sites.customDomains/list)

The existing Calendly destination returned HTTP 404 when checked. Replace it
with the owner's verified booking URL to restore working calendar links.

The `/url/**` Dynamic Links fallback preserves any other historical links.
Before the January 11, 2027 shutdown, the project owner should review the
remaining inventory for the affected domains. Use the owner-scoped metadata
export when needed, and share only the public aliases and destinations
approved for migration. Replace the fallback after those redirects have
been verified on the applicable Hosting configuration.
[Firebase Dynamic Links shutdown and migration](https://firebase.google.com/support/dynamic-links-faq)

## Running the Project

1. Start the development server with `yarn start`
2. Build for production with `yarn build`, which checks the SEO artifacts and serves them through the local Firebase Hosting emulator
3. Run unit, lint, dependency, and Firestore rules checks with `yarn ci`.
4. Run Chromium browser regressions with `yarn test:browser`. The suite uses
   installed Google Chrome, demo Firebase emulators, and synthetic Cognito
   responses. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` when Chrome is installed at
   a nonstandard path.

## Contributing

Please read [CONTRIBUTING.md](CONTRIBUTING.md) for details on our code of conduct, and the process for submitting pull requests.

## License

This project is licensed under the MIT License - see the [LICENSE.md](LICENSE.md) file for details.
