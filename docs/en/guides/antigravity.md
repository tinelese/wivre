[Wivre guide](../index.md) · [Detailed references](../advanced.md) · [简体中文](../../zh/guides/antigravity.md)

# Gemini OAuth and Antigravity

Under **Providers**, choose Gemini and **Gemini OAuth** for the account-based channel. Wivre currently uses the Antigravity channel implementation for this option. Availability depends on the account and service. An ordinary Gemini API key belongs in the API key option.

1. Review the authorization destination and account before continuing. Use the provider’s authorization flow for an eligible account.
2. Fetch available models, keep only the required ones and save. Confirm the first request uses the intended channel.
3. Check [Provider quotas](../quota.md) for readings the provider exposes. If authorization expires, use the channel sign-in control again. Do not put account tokens in project key fields.

For direct Gemini client requests use the [REST example](../clients.md) and [Gemini reference](../api-reference/gemini-api.md). The client-facing API format is independent of the upstream sign-in method.
