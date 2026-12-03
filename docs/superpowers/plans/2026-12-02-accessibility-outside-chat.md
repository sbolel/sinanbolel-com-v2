# Accessibility Outside Chat Implementation Plan

**Goal** Keyboard and screen-reader users can browse the profile, navigate the dashboard, and complete or recover from sign-in and sign-out. The audited surfaces meet WCAG 2.2 AA.

**Stack** React, React Router data routes, MUI, React Hook Form and Yup, Jest and Testing Library.

**Scope** `/`, `/app`, `/auth/login`, `/auth/logout`, `/404`, relevant redirects, and the non-chat loading and route-error states. Defer the chat launcher, chat dialogs, chat feedback, and consent accessibility until #240’s consent design is ready. [Issue #242](https://github.com/sbolel/sinanbolel-com-v2/issues/242), [Issue #240](https://github.com/sbolel/sinanbolel-com-v2/issues/240).

**Approach** Let the router provide page-entry focus and navigation status. Keep the dashboard drawer as permanent navigation, and give each auth route ownership of its pending and error feedback.

## Current behavior

Reviewed `cbc36f4c19ced1b03e3266fc631ad64ebd7a4ade`, which matched GitHub `main`. #170 established descriptive alert dismissal. #171 added keyboard handling for interactive images, the dashboard skip link, drawer focus handling, and accessibility tests. Keep those regression suites, including #225’s dialog provider checks. The old CRUD and upload surfaces were removed in #233. The active routes only open dialogs through the two chat entry points. [Reviewed commit](https://github.com/sbolel/sinanbolel-com-v2/commit/cbc36f4c19ced1b03e3266fc631ad64ebd7a4ade), [PR #170](https://github.com/sbolel/sinanbolel-com-v2/pull/170), [PR #171](https://github.com/sbolel/sinanbolel-com-v2/pull/171), [PR #225](https://github.com/sbolel/sinanbolel-com-v2/pull/225), [PR #233](https://github.com/sbolel/sinanbolel-com-v2/pull/233).

| Surface               | Evidence at the reviewed commit                                                                                                                                                                                                                                                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home                  | `Home.tsx` has an `h1` and four named native links, but no main or navigation landmark. The portrait alt repeats the adjacent name. `_buttons.scss` removes link outlines and `_tooltip.scss` exposes the icon labels on hover.                                                                                                                             |
| Dashboard and drawer  | In `AppLayout.tsx`, keyboard focus reaches the header before the skip link. The drawer exposes two navigation landmarks and the Dashboard link contains a separate tabbable button. The collapsed drawer’s `aria-hidden` close control still receives Tab focus. The open/close handlers move focus using test selectors after a delay.                     |
| Routing               | The real route tree matches `/app` to the protected layout without its pathless Dashboard leaf. The `/auth/*` match leaves the outlet empty for `/auth` and unknown auth subpaths. Route title and focus do not follow client-side navigation.                                                                                                              |
| Sign-in               | The actual route lacks the `AlertMessage` mounted by the component test. `loginUser` returns `undefined` on production failure and `useSignIn` proceeds to navigation. The loading indicator reads a second hook instance. Field descriptions already work, but the inputs omit React Hook Form’s focus refs, so focus stays on submit after invalid input. |
| Sign-out and recovery | `SignOut.tsx` renders an empty fragment during the request and handles fulfillment only. `SimpleLoadingFallback.tsx` shows plain text. `NotFound.tsx` has neither a main landmark nor a recovery link. `ErrorBoundary.tsx` renders an `h2` and schedules logout after five seconds for a 401.                                                               |

The focused baseline passed **54 tests in 19 existing suites**. Seven temporary Jest probes confirmed the route matches, drawer semantics and tab order, missing sign-in pending and error feedback, incorrect navigation on an undefined result, and missing invalid-submit focus. The probes used a clean archive of the reviewed source and the adjacent checkout’s installed packages. The direct React, Router, MUI, and test-runner versions matched the lockfile. Some transitive packages differed because the exact offline install was missing cached archives. The contrast values below are source calculations. Browser and screen-reader acceptance remains to be run.

## 1. Route content, titles, and focus

**Files** `src/router/router.tsx`, `src/router/constants.ts`, `src/router/RouteAccessibility.tsx` (new), `src/Root.tsx`, `src/layouts/AuthLayout.tsx`, `src/components/SimpleLoadingFallback.tsx`, `src/views/Dashboard/Dashboard.loader.ts`, `src/views/Dashboard/Dashboard.tsx`, `src/views/NotFound/NotFound.tsx`, `src/components/ErrorBoundary.tsx`, and the page headings in `src/views/Home/Home.tsx`, `src/views/SignIn/SignIn.tsx`, and `src/views/SignOut/SignOut.tsx`.

- [ ] Extend `router.test.ts` to assert the Dashboard leaf matches `/app` and the unknown auth subpath reaches the 404 flow. In `Dashboard.loader.test.ts`, assert signed-out requests redirect before fetching user attributes and signed-in requests produce the token and username. Cover an attribute-fetch rejection through the routed error boundary.
- [ ] Make Dashboard an index child. In the protected loader, await the existing `authLoader()` before calling `fetchUserAttributes()`. Return `DashboardLoaderData` with the existing `jwtToken` and a `username` from the existing preferred-username/email fallback. Keep AppLayout reading the parent loader, and have Dashboard read that same data via `useRouteLoaderData(RouteIds.PROTECTED)`. Render the existing welcome as the main `h1` and let attribute-fetch failures reach the route boundary.
- [ ] Change the auth parent from `/auth/*` to `/auth` with an index redirect to `/auth/login`. Send unknown paths, including unknown auth subpaths, to the existing `/404` destination with history replacement. Keep the 401/403 gate on `/app`.
- [ ] Export the route definitions as `appRoutes` for `createMemoryRouter` tests. Use React Router’s route `lazy` for the five route views so `useNavigation()` represents chunk and loader waits in one place. Use `SimpleLoadingFallback` as the initial router fallback, with a main landmark and “Loading page…” exposed as status text. Keep one mounted polite status region in `RouteAccessibility` for subsequent router waits, with the message cleared when idle. Leave focus on the outgoing page during the wait. [WAI status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html).
- [ ] Mount the route accessibility provider in `Root.tsx` and put the route error boundary on a pathless child so the provider survives handled route errors. Export `usePageEntry(title: string): React.RefObject<HTMLHeadingElement | null>` from `RouteAccessibility.tsx`. Attach its ref and `tabIndex={-1}` to each rendered page’s visible `h1`. Set the title to the page name followed by ` | Sinan Bolel`, using just `Sinan Bolel` for home. Focus the resolved heading on real pathname changes, including Back/Forward, and when entering an error view. On a fresh successful load, set the title and leave focus available for normal Tab entry. Search-only, fragment-only, and same-route changes retain focus.
- [ ] Use one main landmark on each route. `AuthLayout.tsx` owns the login and logout landmark, AppLayout owns Dashboard’s, and Home, NotFound, and ErrorBoundary own their own. Add a `Back to home` link to `/` on 404 and general route errors. Focus the error heading with its readable message as the description. Replace the error boundary’s timed 401 redirect with a `Sign in again` link to the existing sign-out route so users can finish hearing the message and then run session cleanup. Keep the automatic sign-in redirect at the protected loader.
- [ ] Add `src/router/RouteAccessibility.test.tsx` using `createMemoryRouter(appRoutes)` and the core `RouterProvider` from `react-router`. Control loader resolution and failures with fixtures. Assert readable startup and pending states, outgoing focus while waiting, destination title and heading focus after commit, Back/Forward, same-path and fragment retention, and 404/error recovery. Extend `Dashboard.test.tsx`, `NotFound.test.tsx`, `ErrorBoundary.test.tsx`, and `SimpleLoadingFallback.test.tsx` with role and name assertions. For the 401 boundary, advance past five seconds and assert the recovery link is still available.

## 2. Dashboard navigation and skip link

**Files** `src/layouts/AppLayout/AppLayout.tsx`, `src/layouts/AppLayout/AppDrawerButtonList.tsx`, `src/components/AppBar.tsx`, `src/components/AppDrawer.tsx`, `src/components/AppDrawerButton.tsx`, and `src/components/HeaderAuthButton.tsx`.

- [ ] Extend `AppLayout.test.tsx` with `userEvent.tab()`. Assert the first Tab lands on `Skip to main content`, Enter focuses the main landmark, and the subsequent tab sequence starts after the bypassed controls. Verify the controlled ID, expanded state and focus across a close, reopen and Escape sequence, exercising Enter and Space on the toggle. Use a focusable fixture inside main for the post-skip assertion.
- [ ] Put the skip link before the banner and nav in DOM order, with a visible focused style above the header. Target `main#main-content` directly with `tabIndex={-1}`. Focus and bring that target into view on activation, allowing for the header and dashboard scroll container. [WAI bypass blocks](https://www.w3.org/WAI/WCAG22/Understanding/bypass-blocks.html).
- [ ] Keep the permanent drawer and compact icon rail. Use one native `Toggle dashboard navigation` button in the app bar with `aria-expanded` and `aria-controls="dashboard-navigation"`. Delete the secondary toggle and the delayed focus handoff. Opening or collapsing keeps focus on the same button. Escape from expanded navigation collapses it and returns focus to the toggle. Tab moves through the app bar, navigation and main in DOM order.
- [ ] Render one `nav#dashboard-navigation` named `Dashboard navigation` with a nested list. Use a single `ListItemButton component={NavLink}` for each destination, with visual current-page styling and `aria-current="page"` from the router. Preserve the `Dashboard` name in the compact rail and give its icon and focus indicator room at narrow widths. Render Login/Logout as named links to the existing routes.
- [ ] Update `AppDrawer.test.tsx`, `AppDrawerButton.test.tsx`, `AppDrawerButtonList.test.tsx`, and `HeaderAuthButton.test.tsx` to assert one landmark, one focusable link per row, current-route semantics, and the correct auth links in resolved and unresolved auth states.

## 3. Home profile and external links

**Files** `src/views/Home/Home.tsx`, `src/views/Home/Home.module.scss`, and `src/views/Home/Home.test.tsx`.

- [ ] Assert one main landmark, the `Sinan Bolel` heading, an empty-alt noninteractive portrait, and a `Profile links` navigation with Resume, LinkedIn, GitHub, and Stack Overflow in visual order. Use role/name and href assertions for the links and exercise native keyboard activation without opening an external destination in Jest.
- [ ] Wrap the profile content in `main` and the links in a named `nav`. Keep the job title as descriptive text styled like the current subtitle. Use `alt=""` for the portrait because the adjacent name supplies its identity. Mark decorative glyphs hidden from assistive technology, retain the native link destinations and new-tab behavior, and associate a short “Opens in a new tab” description.
- [ ] Give the four links a route-scoped keyboard focus ring and show their labels on focus as well as hover. Reuse MUI Tooltip with the same names, Escape dismissal, and the native anchors. Check wrapping, focus visibility and spacing at narrow widths. Preserve the existing interactive `Image` regression from #171. [WAI image alt decision tree](https://www.w3.org/WAI/tutorials/images/decision-tree/).

## 4. Sign-in form and feedback

**Files** `src/views/SignIn/SignIn.tsx`, `src/views/SignIn/SignIn.components.tsx`, `src/views/SignIn/SignIn.interfaces.ts`, `src/views/SignIn/useSignIn.ts`, `src/components/forms/InputFormControl.tsx`, and `src/components/PasswordVisibilityToggle.tsx`.

- [ ] Extend `SignIn.test.tsx` and the routed test to run without the test-injected `AlertMessage`. Assert a named sign-in form, Email and Password labels, validation descriptions, and focus on the first invalid input after submit. Check keyboard order and password toggle activation with both Enter and Space. Verify that the toggle retains focus, preserves the value, and never submits the form.
- [ ] Use a visible `Sign in` heading and associate the form with it and its existing instructions. Hide the decorative brand SVG and any retained emoji from assistive technology. Connect `Controller.field.ref` via `OutlinedInput.inputRef` and forward its `name`. Preserve native label and helper associations, `username` and `current-password` autocomplete, and password paste. Remove the form-wide autocomplete override. Give the password toggle an explicit `type="button"` and keep its dynamic accessible name. Keep validation on blur and submit, with `aria-invalid` and the matching error description on the input. Announce newly shown blur errors politely and use focus on the first invalid field as the submit feedback.
- [ ] Keep one `useSignIn()` instance. Expose a form-local `errorMessage: string | null` from that hook, clear it when a new attempt starts, and render it visibly in a stable `role="alert"` region near the form. Treat both a rejected credential request and an `undefined` result as failure, using the existing “There was an error logging in. Please try again.” copy. Keep the identity-provider failure message distinct. Require a successful result before navigating to `/app`.
- [ ] Drive a visible “Signing in…” status from the same pending state for both credential and identity-provider attempts. Put the persistent polite status outside any `aria-busy` form subtree and mark any accompanying spinner decorative. Keep the initiating control focusable with `aria-disabled="true"` while pending, and guard both handlers against repeat submission. Retain credentials and current focus through a service failure. Let the destination heading receive focus on success.
- [ ] In `SignIn.test.tsx`, `useSignIn.test.tsx`, and `PasswordVisibilityToggle.test.tsx`, use a pending promise to assert the status appears and clears, repeated Enter or provider activation issues one request, failed attempts can retry, and the form represents both the enabled and disabled identity-provider configurations (`VITE_IDP_ENABLED=true` or `false`). Retain button and Enter submission coverage.

## 5. Sign-out feedback and recovery

**Files** `src/views/SignOut/SignOut.tsx` and `src/views/SignOut/SignOut.test.tsx`.

- [ ] Exercise a delayed success and a failure followed by retry. Assert visible and polite “Signing out…” status while pending, one call per attempt in Strict Mode, a visible alert and keyboard-reachable `Try again` on rejection, and navigation to sign-in on success. In the routed test, verify the sign-in heading receives focus after redirect.
- [ ] Keep the existing `logoutUser` action. Render the `Sign out` heading and status in AuthLayout’s main. Handle rejection with “Could not sign out. Please try again.” and the retry control. Keep the retry control in place while its request is pending. Reuse the pending request across effect replay and ignore its result after leaving the route.

## 6. Contrast and focus visibility

Use WCAG 2.2 AA as the target. Require at least **4.5:1** for normal text and **3:1** for large text, meaningful icons and control boundaries, and visual states that identify focus. Check visible and unobscured focus independently. Composite alpha colors over their actual backgrounds and compare the unrounded ratios. [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [Text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [Non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html), [Focus not obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html).

| Source-derived pair to measure in the browser                | Calculated ratio | Implementation target                                                                                                                               |
| ------------------------------------------------------------ | ---------------: | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home white text on `#131313`                                 |          18.58:1 | Preserve the heading colors. Check the four glyphs, their tooltips, and the focused ring against both the tile and the surrounding dark surface.    |
| Sign-in muted text, `rgba(76, 78, 100, .68)` over white      |           3.57:1 | Use the existing grey 700 for instructions, labels and any retained placeholder on the white auth surface.                                          |
| Sign-in helper error, `#FF4D49` on white                     |           3.28:1 | Use a scoped dark red such as `#B42318` for error copy and associated error states. That pair calculates to 6.57:1.                                 |
| Sign-in resting outline, `rgba(76, 78, 100, .12)` over white |           1.20:1 | Use grey 600 or darker for the boundary, and check hover, focus, and invalid outlines. Check the password glyph at rest and on focus.               |
| White on dashboard secondary `#6D788D`                       |          4.448:1 | Use existing secondary dark `#606A7C` where normal white text needs it. The replacement pair calculates to 5.45:1.                                  |
| Default dark text, `#000` on the root `#131313`              |           1.13:1 | Give standalone loading, 404, and error content an explicit light paper surface and dark text. Measure body copy, links and their focus indicators. |

- [ ] Read the rendered foreground and background for default, hover, focus, selected/current, invalid and pending states. Include the skip link, drawer toggle and link, app bar/auth link, form labels/helpers, field boundaries, password icon, credential and provider buttons, status/error copy, and 404/error recovery links.
- [ ] Apply the fixes in `Home.module.scss`, `AppBar.tsx`, `AppDrawer.tsx`, and the non-chat controls in `AppLayout.tsx`. Scope form and auth-feedback colors to `AuthLayout.tsx` and `SignIn.components.tsx`. Set the standalone surface colors in `SimpleLoadingFallback.tsx`, `NotFound.tsx`, and `ErrorBoundary.tsx`. Use distinct rings on dark and light surfaces and check forced colors. Use the palette in `theme.ts` as the source for existing shades.
- [ ] Recheck desktop, a 320 CSS-pixel viewport, and 200% browser zoom. Record the element, state, computed foreground and background, ratio, and focus visibility. If a header, rail or overflow boundary clips focus, fix the relevant route layout and repeat the check.

## Automated regression checks

Run the named Jest suites before and after each task. Use the repo’s Testing Library setup, with real route objects for integration cases and controlled Cognito responses. Keep `AccessibilityTest.test.tsx`, `AlertMessage.test.tsx`, and `useDialog.test.tsx` in the regression set. Run the focused route regression after the new suite is in place.

```sh
rtk proxy env NODE_ENV=test yarn exec jest --runInBand --runTestsByPath \
  src/router/router.test.ts src/router/RouteAccessibility.test.tsx \
  src/layouts/AppLayout/AppLayout.test.tsx src/views/SignIn/SignIn.test.tsx
```

Finish with `rtk yarn lint`, `rtk yarn exec eslint` on the changed TypeScript files, `rtk yarn build`, and `rtk yarn ci`. The configured lint scripts run Prettier, the build checks TypeScript, and CI also exercises the Firebase emulators.

## Manual keyboard acceptance

Use a browser fixture or a test environment with controlled Cognito responses and Firebase requests confined to a local fixture or emulator. Enable full keyboard navigation when using Safari.

| Flow                 | Steps and expected result                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home profile         | Traverse the four links in both directions. Each focused link has a readable label and visible ring. Enter activates the intended link. Escape dismisses a visible tooltip. Returning from its new tab leaves focus on the originating link. Start the scoped traversal at the first profile link. The existing chat effect can take focus on each Home mount, so settled entry focus on cold load and on return to Home is deferred with the launcher. |
| Dashboard and drawer | With drawer expanded and compact, first Tab highlights the skip link. Enter focuses main and bypasses header and navigation. Tab and Shift+Tab visit each visible control once. Enter and Space toggle the rail with focus on the toggle. Escape from inside the expanded drawer collapses it and restores toggle focus. Verify the same checks at narrow widths and zoom.                                                                              |
| Sign-in              | Tab through Email, Password, Show/Hide password, Sign In, and the optional provider button. Toggle with Enter and Space, submit invalid data and observe focus on the first invalid field, then retry with valid credentials. Check that the pending state preserves focus, a provider failure allows retry, and success lands on the Dashboard heading.                                                                                                |
| Sign-out and routing | Follow Logout from Dashboard. Exercise slow fulfillment and rejection with keyboard retry, and verify focus at the sign-in destination. From a signed-out `/app`, verify the sign-in redirect. Visit a missing route and recover using Back to home. Check Back/Forward, same-page Dashboard activation, and a delayed or failed route with the expected focus targets.                                                                                 |

## Manual screen-reader acceptance

Run Safari with VoiceOver and Firefox with NVDA when available. Record the browser and screen-reader versions and the words each reads for the tested states.

| Flow                                | Expected result                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Home and dashboard landmarks        | The rotor or landmarks list exposes one main per route and the named profile or dashboard navigation. Headings give the current page’s purpose. The portrait and decorative glyphs add no duplicate speech. The four home links have distinct names and a new-tab description. The Dashboard link is announced once as the current page.                                                                                                                     |
| Drawer                              | The toggle announces its expanded or collapsed state. Dashboard remains the named navigation item and the only tab stop inside the compact drawer. The skip link lands on main, and Escape returns to a named toggle.                                                                                                                                                                                                                                        |
| Sign-in feedback                    | The form has a name and instructions. Email and Password are distinguishable, the toggle says Show or Hide password, and invalid field descriptions are heard. A slow sign-in announces progress and a failed credential or provider attempt announces its own error once while focus stays usable. Check the provider option both present and absent.                                                                                                       |
| Route, error, and sign-out feedback | On a slow cold load, the fallback status is discoverable in reading order. A slow in-app transition announces loading while focus remains on the outgoing page, then announces the resolved destination heading. Verify the 404 recovery, session error with user-controlled recovery, failed logout and retry, and the sign-in redirect after logout. Compare observed speech with the intended statuses and correct overlapping or repeated announcements. |

For #242’s acceptance record, capture the build SHA, route and state, viewport/zoom, browser/AT versions, keyboard and speech observations, computed contrast pairs, and the result of each check. The home mount-time focus jump, chat dialog focus and restoration, and chat-specific feedback and consent belong to the #240-dependent follow-up.

## Implementation verification

The implementation and browser checks ran from the worktree based on `cbc36f4`. The route focus provider sits above the existing route error boundary so it survives handled navigation errors and the auth and chat providers keep their existing lifetime. The sign-in fields expose their required state and password instructions before submission. Long dashboard usernames wrap within the main landmark.

### Automated checks

Formatting and the production build passed. Direct ESLint reported zero errors and the existing Fast Refresh warnings in `SignIn.components.tsx`. Full CI passed in an isolated copy with **255 Jest tests passed and 3 skipped** and **22 Firebase emulator tests passed**. The default run encountered an occupied Auth emulator port. The isolated copy used alternate loopback ports and adjusted the client emulator test’s port constants there.

### Browser keyboard checks

Chrome 158.0.8127.108 passed the four keyboard scenarios using local auth fixtures. The checks covered profile links in both directions, tooltip dismissal, focus return from a new tab, the dashboard skip link, drawer toggle and Escape restoration, invalid-field focus, the password toggle, sign-in and provider failures, logout retry, and the 404 recovery link. The drawer and its focused controls fit expanded and compact at 1280, 640, and 320 CSS pixels. The 640 CSS-pixel test exercised reflow at half the desktop viewport. A browser zoom control and a second browser remain to be checked.

### Rendered contrast samples

| Surface and state                                                       | Foreground | Background |   Ratio |
| ----------------------------------------------------------------------- | ---------- | ---------- | ------: |
| Home heading and focused profile link outline                           | `#FFFFFF`  | `#131313`  | 18.58:1 |
| Dashboard banner                                                        | `#FFFFFF`  | `#606A7C`  |  5.45:1 |
| Focused skip link text                                                  | `#FFFFFF`  | `#051094`  | 13.92:1 |
| Sign-in directions, password visibility icon, and hovered field outline | `#616161`  | `#FFFFFF`  |  6.19:1 |
| Sign-in error text and invalid field outline                            | `#B42318`  | `#FFFFFF`  |  6.57:1 |
| Sign-in resting field outline                                           | `#757575`  | `#FFFFFF`  |  4.61:1 |
| 404 heading                                                             | `#000000`  | `#FFFFFF`  |    21:1 |

### Screen-reader acceptance

Chrome accessibility-tree checks confirmed named landmarks and links, a named sign-in form, and status and error roles. Spoken VoiceOver and NVDA acceptance remains pending. Settled focus when Home mounts and the other chat accessibility checks remain deferred under #240.
