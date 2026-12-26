# Chat cutover and retention

The anonymous identity is restored when either chat dialog opens. A new visitor
creates a Firebase anonymous identity by choosing **Start chat**. New signup
requires Web Locks, a durable browser claim in local storage, and Firebase's
IndexedDB credential persistence. If the signup outcome is uncertain, the
browser retains the claim and waits for a persisted identity so another tab
doesn't start a second signup. Clearing site data starts a fresh browser
identity and removes access to the previous anonymous history from that
browser.

New identities must pass a committed credential read before chat can use them.
The credential check follows the pinned Firebase Auth SDK's IndexedDB schema.
Run the Chromium storage failure and two-tab tests when upgrading Firebase Auth.

The first successful send creates or updates the sender's session. Each send
stores the message and updates that session in one Firestore transaction. The
session `chatId` is authoritative while it refers to an owned conversation.
An absent, invalid, or dangling pointer falls back to the latest owned
conversation from the server. The next successful send records the selection.
People can open earlier conversations and page through their messages in the
dialog. Existing chats and their messages remain in their original documents.

Each anonymous UID can send up to five messages in a ten-second rolling window.
Firestore rules use server time and a five-slot ring in the visitor's session.
The same session write validates one new message and retains existing legacy
metadata and the session creation timestamp where available. The guard applies
per Firebase UID.

## Coordinated release

1. Verify the target Firebase project and the `(default)` Firestore database.
   Record the previous Hosting version and rules revision. Run `yarn ci`,
   `yarn test:browser`, and `yarn build` against the local emulators.
2. With approval, publish the Firestore indexes and wait for the
   `chats` index on `userId` and `createdAt` to be ready.
3. Use a maintenance window to deploy the reviewed Firestore rules and publish
   the matching Hosting build together. The previous app used individual
   writes and needs a reload after the cutover. The candidate's first send
   relies on the matching rules to authorize the chat and message atomically.
4. After rules propagation, verify a fresh opt-in, two-tab first sends,
   reopening history in a returning browser, and access to an older
   conversation using approved synthetic test data. Restore the prior rules
   and Hosting build as a pair if the cutover fails.

## Stored data

The browser claim is a fixed marker and contains no UID or message content.
Draft text stays in the tab's memory until it is sent, edited, discarded on an
identity change, or lost when the page closes or reloads. Firebase stores the
anonymous credential in browser persistence. Firestore retains the session,
including rate timestamps and the latest message ID, along with conversations
and their messages.

This change leaves retention and deletion to the existing authorized
operational process. Any approved chat deletion must include its message
subcollection, and session and anonymous account cleanup must follow the same
retention decision. Track the affected projects, document paths, and release
references without copying credentials or message bodies into operational logs.
