# Five-minute reviewer walkthrough

Use a local build with inference disabled. The guest path works without a provider. The connected steps require a disposable account, a saved profile and a populated test catalog. Keep links, addresses, tokens and operator consoles off-screen.

1. **Minute 1** — Open / and identify the illustrative example. Choose Try guardrails, adjust an allergen and budget, then reload /preferences. Explain why the sample list differs from an imported menu.
2. **Minute 2** — Sign in at /login. Show how /order redirects to /profile until a profile exists. A valid same-tab draft can prefill first setup. The user must save it explicitly. Ask for an affordable meal in the saved city. Point to the tool activity and explain why restaurant hours affect the results.
3. **Minute 3** — Pick a displayed dish. On a supported browser, opt into dictation, review the editable draft and send it deliberately. Show the typed alternative if microphone access is denied. Try spoken playback of a completed reply. Ask “How much can I still spend?” Compare the response with the cart. Ask whether another portion would fit. Verify that a question leaves quantity unchanged. Show [cart dialogue tests](../tests/integration/cart-dialogue.test.ts) if the current menu is closed.
4. **Minute 4** — Preview the cart. Explain that closing the preview leaves the order unplaced. Show [approval handling](../src/server/agent/ordering.ts) and the [concurrent placement test](../tests/integration/mcp.test.ts). A second approval is needed strictly above ₹2,000. Use test evidence for placement, cancellation and streaming without creating new records.
5. **Minute 5** — Contrast the [SDK transport](../src/server/agent/mcp.ts) with [/mcp](../src/app/mcp/route.ts). Compare the [replay and unseen results](../README.md#evaluation-results) and explain which actions were resolved locally. The rules-only demo cannot measure provider reliability.

For a public checkout without credentials, use npm run verify, npm run test:e2e and npm run test:mcp. The embedded database tests use synthetic fixtures. Never show organizer answers.
