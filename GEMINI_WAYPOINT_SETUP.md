# Waypoint Gemini AI integration

## What is included

- `/dashboard/assistant`: conversational AI Business Assistant.
- `/dashboard/intelligence`: embedded AI Business Analyst.
- `/api/assistant`: authenticated server-side Gemini endpoint.
- Business context is queried server-side from the signed-in user's active workspace and accessible branches. It includes 30-day and previous-30-day sales/expense metrics, item-level product performance, low-stock records, inventory value at recorded cost, and data-quality limitations.
- No customer contact details or raw transaction records are sent to Gemini.
- Gemini cannot execute business actions or write to the database.

## Environment variables

Add these to `.env.local` and the production deployment environment:

```env
GEMINI_API_KEY=your_private_google_ai_studio_api_key
GEMINI_MODEL=gemini-3.8-flash
```

Never prefix the key with `NEXT_PUBLIC_`, commit it, or expose it in client-side code.

## Run locally

```bash
npm run dev
```

Then open `/dashboard/assistant` or `/dashboard/intelligence` after signing in to an account with `automations.view` or `reports.view` permission (workspace owners are allowed).

## Implementation notes

The endpoint uses Google's Gemini REST `generateContent` API through the server's native `fetch`, so the integration does not require an additional runtime dependency. If `@google/genai` is already installed in your local project, it can remain installed; this implementation does not import it.

The current integration keeps chat history in the browser session only. It does not create a database conversation-history table. AI output is decision support and must not be treated as audited accounting data.
