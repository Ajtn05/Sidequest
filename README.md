# Sidequest

A little love. A lot of side quests.

Sidequest is a private, two-player web app for couples. Send each other quests, plan dates on a shared map, and save the places, photos, and memories you make together.

**[Explore the live site](https://sidequest-kappa-three.vercel.app/)**

[![Sidequest demo showing the shared map and active sample quests](docs/sidequest-demo.png)](https://sidequest-kappa-three.vercel.app/)

## What you can do

- **Send a quest.** Ask your partner to pick up coffee, bring flowers, or plan dinner. Only the recipient can accept and complete it, and completed quests earn love XP for your world.
- **Save places and plan dates.** Pin favorite spots or attach a Google Maps link. Save a date idea now and pick a day later.
- **Keep a memory book.** Log a date from a completed quest or add one directly with notes, a location, and up to six photos.
- **Share your location when you choose.** Each partner controls sharing from World settings. Pausing clears their saved location, and the map hides positions more than five minutes old.

Sidequest uses Next.js and TypeScript for the app, Supabase for accounts, shared data, and private photo storage, and MapLibre GL JS with OpenFreeMap for the map. The live site is hosted on Vercel.

## Run locally

Use Node.js 22 or later.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). With no Supabase environment variables, Sidequest opens in demo mode using fictional players and sample locations in Bonifacio Global City. Choose **Playing as Jess** or **Playing as Alex** to see both sides of a quest. Demo changes are saved in the current browser.

## Set up a shared world

1. Create a [Supabase project](https://supabase.com/dashboard). In a fresh project, run [supabase/schema.sql](supabase/schema.sql) once in the SQL editor, then apply the [migrations](supabase/migrations) in filename order. For an existing database, apply only the migrations it is missing.
2. Copy [`.env.example`](.env.example) to `.env.local`. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` to your project URL and publishable or anon key. Keep service-role credentials out of the client environment.
3. In Supabase **Authentication → URL Configuration**, set the Site URL to your app's origin. Allow the origins you use and their `/reset-password` URLs, including `http://localhost:3000` and `http://localhost:3000/reset-password` for local development. Configure custom SMTP to deliver confirmation and password reset emails.
4. Restart the app and create both accounts. One partner selects **Create our world** and shares the one-time invitation code with the other. Codes expire after 24 hours. You can generate a new code in World settings.

Supabase row-level security limits shared quests, plans, locations, and photos to each pair. Quest status changes are checked in the database. Photos are resized before upload to a private bucket and displayed through expiring signed URLs. Location sharing requires browser permission and HTTPS or localhost.

Place suggestions use Photon with OpenStreetMap data. You can set the server-only `OVERPASS_CH_API_KEY` to use [hosted Photon geocoding](https://overpass.ch/geocoding). The public Photon service is used when the key is missing or the hosted service is unavailable.

## Deploy

Import the repository into [Vercel](https://vercel.com/new) using the Next.js preset. Add the Supabase variables to the production environment for shared accounts and sync, then add the production origin and its `/reset-password` URL to Supabase's allowed redirects. A deployment without Supabase credentials runs in demo mode.

## Checks

```sh
npm run lint
npm run test:unit
npm run build
npm run typecheck
npx playwright install chromium
npm test
```

The unit suite covers place search and runs the Supabase schema and migrations in PGlite to check pairing, permissions, and storage policies. Playwright builds an isolated demo app and exercises the quest, map, and memory flows on desktop and mobile. [The live integration script](scripts/check-live.mjs) uses disposable test accounts and requires `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_ACCESS_TOKEN` in its environment.
