# Waypoint Gemini fallback setup

This update keeps Gemini as Waypoint's AI provider and adds a bounded fallback.

## Environment variables

Add these to `.env.local` and to the Vercel project environment:

```env
GEMINI_API_KEY=your_rotated_server_api_key
GEMINI_MODEL=gemini-3.8-flash
GEMINI_FALLBACK_MODEL=gemini-3.5-flash-lite
```

Do not use a `NEXT_PUBLIC_` prefix for the API key. The key belongs only on the server.

## Behavior

- Uses `GEMINI_MODEL` as the primary model.
- Retries transient primary failures once with a short backoff.
- Uses `GEMINI_FALLBACK_MODEL` when the primary model returns a retryable service/rate-limit error, times out, or is not found.
- Retries the fallback once for transient failures.
- Each provider attempt has a 12-second timeout. The primary is attempted once; the fallback gets one retry for transient errors, keeping the worst-case wait bounded to roughly 36 seconds.
- Returns the model actually used and a `usedFallback` flag.
- Keeps workspace authentication, permission checks, branch scoping, and server-side business-context retrieval in place.
- Does not send the API key in the URL; it uses the `x-goog-api-key` header.

## After replacing the project

1. Rotate the Gemini key that was exposed in a screenshot.
2. Put the new key in `.env.local` and Vercel environment variables.
3. Restart the local Next.js server after editing `.env.local`.
4. Test `/dashboard/assistant` and `/dashboard/intelligence`.

The fallback model ID is the one that returned a successful API response in the user's direct PowerShell test. Google may change model availability and quotas; check Google AI Studio if either model becomes unavailable.
