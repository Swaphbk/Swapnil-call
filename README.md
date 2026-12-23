# Swapnil Call v0.2 — free relay setup candidate

Prepared 23 December 2026 for Dr Swapnil Pawar. This is source code, not an APK or a live calling URL. No account has been created and no Saudi-to-India call has been tested.

## New in v0.2

- Server-side Xirsys integration using short-lived TURN credentials.
- Participant authentication and an issuance limit on the relay-configuration endpoint.
- Fresh host credentials when the guest joins, avoiding credentials becoming stale while waiting for the invitation to be opened.
- Private test code for creating rooms. Guests use their one-use invitation and need no test code.
- A Render configuration that explicitly selects `plan: free`.
- Mocked-provider tests for successful issuance, provider failure, response validation, participant isolation and issuance limits.

## First step on your phone

Open https://global.xirsys.net/ using the Sign Up Free link from https://xirsys.com/pricing. Create the Free Developer account using your own email. Do not add a card, deposit, paid plan, auto-recharge or overage authorization. Stop if payment is required. Confirm the actual free allowance in the account before proceeding. Keep passwords, verification codes, API identifiers and secrets out of chat screenshots.

After signup, open Connect, create a channel named `SwapnilCall` and inspect its Dynamic configuration. Do not post the secret in chat. It will be entered directly into the hosting service's protected environment-variable settings during setup.

## Hosting setup still required

The project must be uploaded to a Git source repository accessible to Render. No such repository has been created. Put this folder's contents at the repository root, then configure one Node web service on Render's Free plan, with the supplied `render.yaml` or the following manual settings:

- Runtime: Node 22 or newer.
- Build: `node --test test.mjs relay.test.mjs`.
- Start: `node server.mjs`.
- Health check: `/health`.
- `NODE_ENV=production`, `HOST=0.0.0.0`; use the platform's `PORT`.
- Set `TEST_ACCESS_CODE` to a private random code of at least 16 characters. It is required for creating calls, not answering invitations. Enter it only into the app and the hosting settings.
- Set `XIRSYS_IDENT`, `XIRSYS_SECRET`, and `XIRSYS_CHANNEL=SwapnilCall` in protected server environment settings. Do not commit secrets to the repository.

Only Free services are authorized. Avoid other resources, databases, subscriptions and payment details. If no-payment signup cannot proceed, stop and report the blocker. Render can sleep after 15 idle minutes; wait for the app to finish waking before creating a call. Memory-only rooms are lost on server restart.

Xirsys advertises an ongoing Free Developer allowance of 500 MB TURN per month, hard-capped; after its initial feature trial the free account has one testing region. This is a limited prototype allowance, not unlimited calling. Confirm the actual account terms; the app itself does not measure provider billing or enforce the provider's monthly quota. No automatic upgrade or payment code is present in the app. Source: https://xirsys.com/pricing and https://xirsys.com/faq.

## Local development

Requires Node.js 22+. No runtime dependency installation is needed.

```
npm test
npm start
```

Open http://localhost:8080. With no provider configured, local development uses empty ICE configuration, which does not establish international calling suitability. Hosted production mode refuses startup without provider settings and a private test code.

`browser-check.mjs` is an optional Playwright check requiring a functioning browser installation. It has not run successfully in this workspace. No actual audio/video pass is claimed.

## Two-phone acceptance test

1. Open the hosted HTTPS URL in Chrome on the caller's phone. Enter the private test code and select voice calling.
2. Allow microphone access, share the one-use invitation through WhatsApp, and keep the page open.
3. Recipient in India opens the link in Chrome, taps Answer invitation, and allows microphone access.
4. With VPN off on both devices, confirm two-way sound, mute and end-call behavior. Repeat across the actual Wi-Fi/mobile networks used by the family.
5. Check provider usage after a brief call before testing longer calls or video.

Both people must keep this page open. No background ringing, lock-screen guarantee, permanent contacts, group calls, account verification, reconnection after a closed page, recording or telephone-number dialing is implemented. App-to-app calls use internet data. Some networks may still not connect. No restriction circumvention is implemented.

## Security and operational scope

The long-term provider secret stays server-side. Authorized participants receive temporary relay credentials. No body, authorization-header, SDP or credential logging is added. A private shared test code, per-room issuance cap, global room cap and basic socket-address rate limit provide limited protection for controlled testing; this is not a production account system or a security-reviewed service. A reverse proxy may make multiple callers share the basic rate limit. Rotate the test code if it is shared beyond the testers. Call transport configuration prefers direct connections, then relay as needed.

Provider requests use the fixed official HTTPS endpoint, an eight-second timeout and rejected redirects. Failure returns a generic message without upstream details. Credentials last 120 seconds for establishing new relay allocations; they do not set a two-minute call limit. Calls remain subject to the one-hour room lifetime. Fresh credentials are requested after media permission and again for the host when the guest arrives.

References: https://docs.xirsys.com/api/turn, https://docs.xirsys.com/, https://render.com/docs/free, https://render.com/docs/blueprint-spec.
