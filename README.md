# Kid Code

Children type a game idea, watch the code appear, and play it.

## Run it

```bash
npm install
cp .env.example .env.local
npm run dev
```

Then open http://localhost:3000.

- The six starter games work with no key.
- Online rooms work on your computer with no setup (kept in memory).
- `FAKE_AI=1` in `.env.local` tries the whole AI flow with canned answers.
- For the real AI, a grown-up (18+) creates a free key at https://console.groq.com/keys and puts it in `.env.local` as `GROQ_API_KEY`.

## Check it

```bash
npm test
npm run lint
npm run build
```

## Put it on Vercel

1. Import the project in Vercel (the free Hobby plan is for non-commercial use only).
2. Add the `GROQ_API_KEY` environment variable. Do not set `FAKE_AI`.
3. In the project's Firewall settings, add a rate-limit rule for the path `/api/build`, for example 10 requests per minute per IP. The daily limit in the browser is easy to get around, so this rule is what protects your quota. If your plan allows another rule, limit `/api/rooms` paths ending in `/join` too.
4. For online rooms, add Upstash Redis from the Vercel Marketplace (Storage tab). It sets `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or the `UPSTASH_REDIS_REST_*` names) for you. Without it, the Online button says it is not set up.

Each online player asks for news about once a second, which counts against the Upstash free allowance. Check it in the Upstash console.

## Before children use it

- The free Groq limits are small and shared by every visitor. Check yours in the Groq console.
- Each new game is tested before the child gets it: a second AI request, so it takes longer and uses more of the limit. When the AI is busy, the game is handed over unchecked and the app says so. No test catches every bug.
- Follow the child privacy laws where you launch (COPPA in the US) and keep the "For grown-ups" page accurate.
- No filter is perfect. Try it yourself first and keep an adult nearby.

## Where things are

| Path | What it does |
|---|---|
| `lib/ai.ts` | Provider and models |
| `lib/prompts.ts` | Instructions for the AI |
| `lib/playtest.ts` | Plays each new game unseen, then has the AI review and repair it |
| `lib/explain.ts` | Adds comments to any line the AI left unexplained |
| `lib/safety.ts` | Word and personal-detail filter |
| `lib/sandbox.ts` | Locks down the game frame and stops endless loops |
| `public/starters/` | The ready-made games |
| `lib/rooms.ts` | Online rooms |
| `app/api/` | Server endpoints: `build` (AI) and `rooms` (online) |
