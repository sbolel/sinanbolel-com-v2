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
4. Deploy Firestore security rules from `firestore.rules`
5. Create necessary indexes in Firestore for querying messages

This app uses Cloud Firestore rules only. It does not use Firebase Realtime Database rules.

## Chat data contract

Chat uses Firebase anonymous authentication independently of Cognito. New chats
store exactly `userId` (the authenticated owner's UID) and `createdAt` (a server
timestamp). New messages in `chats/{chatId}/messages` store exactly `body`
(nonblank plain text up to 4,096 UTF-8 bytes), `from` (the same UID), and
`createdAt` (a server timestamp). These write checks apply when a document is
created. Existing chats and messages remain readable by their owners under the
same read rules.

Chat uses the `(default)` Firestore database. Set
`VITE_FIREBASE_FIRESTORE_CHAT='(default)'`; the application also uses `(default)`
when this variable is unset. Keep the application and deployment configuration
aligned with the intended Firebase project and database.

## Manual chat release

Rules are not deployed by CI or semantic release. A frontend release does not
update the production rules. Complete this checklist for every change to the
message contract or its rules:

1. Review the changes and run `yarn ci` and `yarn build`. Confirm the build
   configuration uses the intended Firebase project and `(default)` database.
2. Obtain maintainer approval for production deployments and synthetic test
   messages.
3. In the Firebase Console, verify the signed-in account, project ID,
   `(default)` database, current published rules, and current Hosting version.
   Save credential-free rollback references for the previous rules and Hosting
   release.
4. For a tighter message size limit, publish the tested frontend validation
   before applying the stricter rules. Deploy Hosting with
   `yarn exec firebase deploy --config firebase.json --project YOUR_FIREBASE_PROJECT_ID --only hosting`.
   Use the same verified project for Hosting and Firestore and confirm the
   published bundle selects that project and `(default)`.
5. Inspect the project ID in the `deploy:firestore-rules` script in `package.json`
   before running `yarn deploy:firestore-rules`. The script targets this
   repository's deployment project; update it before deploying a fork. It uses
   `firebase.json` to deploy rules to `(default)`, without deploying Hosting or
   indexes.
6. Open the Firebase Console's Firestore **Rules** tab with `(default)` selected.
   Read back the published source and compare it with the reviewed
   `firestore.rules`; verify the publication time. Allow rules propagation before
   testing new connections.
7. After authorization for the smoke test, use a fresh visitor session and send
   two labelled synthetic messages: `Chat smoke test 1 <timestamp>` and
   `Chat smoke test 2 <timestamp>`. Verify the first creates a conversation, the
   second reuses it, both appear after successful writes, and refreshing restores
   both without permission errors. Record only release references, rule hashes,
   timestamps, and test outcomes; do not record tokens or message contents.

If frontend verification fails, restore the previous Hosting version while
retaining rules compatible with the message schema. Restore earlier rules only
if authorization checks regress, and verify that their message schema remains
compatible with the frontend. Keep other databases, indexes, and historical
messages outside the release scope unless the change explicitly requires them.

## Content Security Policy rollout

Firebase Hosting serves the candidate `Content-Security-Policy-Report-Only`
header from `firebase.json` alongside the enforcing meta policy in `index.html`.
`yarn preview` reads the same candidate. Use the Hosting emulator or an isolated
Hosting preview to verify the header on `/`, `/index.html`, `/app`, `/auth/login`,
`/auth/logout`, `/404`, and a nested SPA fallback. Check the existing redirects,
cache headers, résumé PDF, and crawler files in the same run.

Use the browser console or `securitypolicyviolation` events during the rehearsal.
Verify password sign-in, federated return, session refresh, logout, and chat
send, subscription, and reload in Chromium and Safari. Use an isolated Firebase
project and a Cognito app client with a verified managed-login domain and
registered HTTPS return URLs. Add the exact managed-login origin to
`connect-src` before testing the federated code exchange. A Hosting preview
channel uses the backend selected by the build.

Before promoting the policy, repeat the browser checks with the candidate as
the sole enforcing policy on the isolated target. Ship the enforcing header and
meta removal together after the checks pass, then verify the public responses
and approved smoke flows. Record the prior Hosting version for rollback.

## Running the Project

1. Start the development server with `yarn start`
2. Build for production with `yarn build`, which checks the SEO artifacts and serves them through the local Firebase Hosting emulator
3. Run all checks with `yarn ci`, including Firestore rules validation through the local Firestore emulator

## Contributing

Please read [CONTRIBUTING.md](CONTRIBUTING.md) for details on our code of conduct, and the process for submitting pull requests.

## License

This project is licensed under the MIT License - see the [LICENSE.md](LICENSE.md) file for details.
