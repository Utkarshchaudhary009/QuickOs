# QuickOS

QuickOS turns a hosted Linux runtime into a ready-to-use dev machine.

## Requirements

- Bun 1.5.0
- Node.js 24
- Supabase CLI with Docker for local database work

## Setup

Install dependencies:

```sh
bun install
```

Copy `.env.example` to `.env.local` and fill in the Clerk and Supabase values:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk publishable key for the browser |
| `CLERK_SECRET_KEY` | Clerk secret key for the server |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | Sign-in route, for example `/sign-in` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Sign-up route, for example `/sign-up` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | Post-sign-in route, for example `/app` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | Post-sign-up route, for example `/app` |
| `NEXT_PUBLIC_SUPABASE_URL` | Local or hosted Supabase API URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Reserved for browser-side Supabase access; not used by the server profile path yet |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase service role key |

Never commit `.env.local` or Clerk keys. `.env.example` lists names only.

Start the local database:

```sh
bunx supabase start
bunx supabase db reset
```

Read the local Supabase URL, anon key, and service role key from:

```sh
bunx supabase status -o env --override-name api.url=NEXT_PUBLIC_SUPABASE_URL --override-name auth.anon_key=NEXT_PUBLIC_SUPABASE_ANON_KEY --override-name auth.service_role_key=SUPABASE_SERVICE_ROLE_KEY
```

Start the app:

```sh
bun run dev
```

Open `http://localhost:3000`. Signed-out visitors to `/app` are redirected to `/sign-in`. Signed-in visitors to `/app` see their Clerk user id, and the first protected request creates their profile row.

## Scripts

- `bun run dev` starts the development server.
- `bun run build` builds the production bundle.
- `bun run start` serves the production build.
- `bun run lint` checks formatting and lint rules with Biome.
- `bun run typecheck` runs TypeScript.
- `bun test` runs unit tests.

## Database tests

With the local database running:

```sh
bunx supabase test db
```
