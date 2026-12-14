# Connecting the app (Phase 4, NOT done)

Nothing in the app has been changed. This is the list of changes for when you approve this phase.

1. Add `API_BASE_URL` config (Expo `extra` / env) pointing at the admin deployment (`https://<admin>/v1`).
2. Replace the hard-coded `src/data/catalog.ts` with a fetch of `GET /v1/catalog`, cached on device
   (AsyncStorage) and shown instantly on next launch; keep the bundled catalog as an offline fallback.
3. Replace `src/assets/index.ts` image `require()`s with remote `uri` images (`expo-image` with disk cache).
4. Home / Explore / New In / Offers / Women / Men / Kids screens render `GET /v1/pages/:page` sections
   (hero, banner, product rail, category grid, video) instead of hard-coded layouts.
5. Product detail: when a colour is tapped, show `colors[i].images` as the gallery; render the accordions from
   `specifications` (title, body, bullets) instead of the hard-coded `ACCORDIONS`; Fit Intelligence from `fitNote`
   (replace `{size}`); Client Impressions from `reviews`; video player (`expo-video`), sold-out sizes (`soldOut`),
   low-stock badge (`stockLeft`), return window text.
6. Coupons from `GET /v1/coupons`; delivery fees and GST from `GET /v1/settings` (currently 0/199/350 and 12%
   hard-coded in `AppContext.tsx`).
7. Live updates: listen to `GET /v1/live` while the app is open (or poll `/v1/version` every 60s) and refetch
   `/v1/catalog?updated_since=<last>`.
8. Push: register the Expo push token with `POST /v1/push-tokens`; handle notification taps (`target` field).
9. Orders/returns: needs a real checkout + payment gateway first (separate decision).
