# NiceNote shares: NiceIdeas source API (implementation notes)

**The contract is nicematrix-backend `docs/integration/niceideas-share.md` (v1, 2026-10-23).** This page only
records how NiceIdeas implements its side (§3–§5 of the contract). The former client-token publishing
API for NiceNote (v1.0.62 edition of this page) is retired: NiceNote never calls NiceIdeas directly.

## Endpoints (NiceMatrix backend → NiceIdeas)
Base: `https://niceideas.app/api/internal/v1/nicenote` (staging `https://t.niceideas.app/api/internal/v1/nicenote`).

| Method | Path | Code |
|---|---|---|
| POST | `/posts` | `src/server/nicenote/create-share.ts` |
| PUT | `/posts/{id}/content` | `src/server/nicenote/push-content.ts` |
| PATCH / DELETE / GET | `/posts/{id}` | `src/server/nicenote/manage-share.ts` |
| POST | `/posts/{id}/view-tickets` (contract §11.2, v1.0.104) | `src/server/nicenote/view-ticket.ts` |
| POST | `/web-tickets` (contract §10.2, v1.0.78) | `src/server/nicenote/web-ticket.ts` |

- Signature: `X-NM-*` HMAC (contract §3.1), `src/server/service-auth/` — byte-for-byte the backend's
  `shared/service-auth.js` algorithm; ±300 s; nonces stored once (`service_nonce`, purged daily); signature checked
  before the nonce is stored. Key unset → 503 `endpoint.disabled`.
- Errors: `{ "error": { "code", "status", "details?" } }`. Besides the contract: 400 `request.invalid` /
  `request.invalid_json` / `media.grant_invalid`, 401 `signature.invalid` / `signature.expired` / `nonce.replayed`,
  403 `service.not_allowed`, 404 `post.not_found`, 409 `share.conflict` (share id of another user) /
  `user.deleting` / `post.frozen` / `post.stale_update` / `post.removed` / `post.unpublished`, 413 `request.too_large` (> 8 MB),
  422 `document.invalid` `{ reason: "unstorable_text" }` (content the database still refuses; permanent, never 5xx).
- Characters (v1.0.102, contract §6 passes text as is): every string of a request body has U+0000 and lone surrogates
  (U+D800–U+DFFF without a pair) **replaced by U+FFFD** before anything is stored (`src/server/util/unicode-text.ts`,
  applied in `parseJsonBytes`) — PostgreSQL text / jsonb cannot hold them; lengths and positions stay the same. Other
  control characters are stored as sent, but never output: pages, share cards / meta (`escapeHtml`), summary, title and
  search text drop U+0001–U+0008, U+000B, U+000C, U+000E–U+001F, U+007F (tab, newline, CR kept).
- Account deletion (v1.0.70): during the cooling-off period `POST /posts` answers 409 `user.deleting`; a content
  push is **accepted and kept offline** (status `author_deleting`, goes live when the deletion is cancelled). After
  `deletion_completed` every call for the user answers 409 `user.deleting` (or 404 for its deleted posts).

## Opening a post in the app's light / dark mode (v1.0.74)
When the app opens **its user's own** post, it appends `?theme=dark` or `?theme=light` (the app's current effective mode;
`auto` = follow the system) to the post URL, e.g. `https://niceideas.app/p/<slug>?theme=dark`. NiceIdeas stores the choice in
the same cookie as the page's theme menu (`ni_theme`, 1 year) and 303-redirects to the URL without the parameter, so the
first paint is right and the address bar stays clean; the rest of the site keeps that mode in that browser until the app
sends another value or the visitor picks one in the menu. Works in mainland China too (`/p/` only). Links the user
shares with others must **not** carry the parameter. Other values are dropped without a cookie.

## Embedded post page for "My shares" (v1.0.103)
Plan `docs/plan/2026-12-30-share-embed.md` (Xianglin 2026-12-30). `GET /p/{slug}/embed`: the post and its comments without
header, footer, side columns, cookie banner, share button or the post's "⋯"; content up to 820 px wide, centred.
- `theme=light|dark|auto` (default / unknown: `auto`, follow the system) and `hl=<locale>`: read from the address, no cookie
  written, no redirect. Take `slug` from `share.url`; never hand the embed address to others (it is `noindex`).
- **App WebView**: `/p/{slug}/embed?theme=…&hl=…`. Uses the NiceIdeas session, so all five audiences work after the
  one-time ticket below (`next` = this path). Likes, comments, reposts, bookmarks in place. Never framable.
- **Web iframe**: add `frame=1`. Framable only by `EMBED_PARENT_ORIGIN`; cookies are ignored and the page is read-only: like,
  repost, bookmark, comment and reply open `/auth/sign-in?next=/p/{slug}` in a new tab (mainland China: `/p/{slug}`), other
  links open in a new tab too. Public and link posts show; private → 404, followers / friends → 403 lock page, unless opened with a view ticket (below).
- `sandbox` needs `allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox`.
- The iframe page posts one message to `EMBED_PARENT_ORIGIN` after loading (check `event.origin`):
  `{ source: "niceideas", type: "embed", slug, state }`, `state` = `ok` / `preparing` (reloads itself every 5 s) / `locked` /
  `not_found` / `gone` / `ticket_invalid`. No message within a few seconds = the page did not load.
- Status codes as on the normal page (200 / 403 / 404 / 410). Page background: light `#FFFFFF`, dark `#171A21`.

### View tickets: the author's other posts in the iframe (contract §11, v1.0.104)
- **Issue** `POST /posts/{id}/view-tickets` `{ userId }`: 201 `{ ticket, expiresAt, embedUrl }` (`embedUrl` has `frame=1`). 404
  `post.not_found`, 403 `post.not_author`, 409 `post.unpublished` / `post.removed` / `user.deleting`. 60 s, once, one post; not
  idempotent. Table `view_ticket` (SHA-256 only), purged daily.
- **Open** `POST <embedUrl>&theme=…&hl=…`, form `ticket=…` (≤ 1 KB): always the read-only page, `Cache-Control: no-store`, cookies
  neither read nor written, `Origin` not checked (NiceNote web sends `null`). `preparing` does not reload itself: ask for a new
  ticket after ≥ 5 s.
- **Bad ticket** (expired, used, unknown, another post's): a post open to everyone shows anyway (`ok`); otherwise the ordinary 404 / 403
  page with `state: "ticket_invalid"`, the same for posts that do not exist. NiceNote web: one new ticket, then "open in a new tab".
- **Media** of followers-only / friends-only / private posts on that page: `/p/{slug}/media/{key}?sig=<expiry>.<hash>`, one file, one hour, while the
  post is live. Access logs must drop `sig`.
- Logs (`event: "view_ticket"`): `action: "issue"`; `action: "view"` with `result` `ok` / `expired` / `used` / `unknown` / `other_post`.

## Signing the app's WebView in: one-time tickets (contract §10, v1.0.78)
Plan `docs/plan/2026-10-26-app-sign-in-ticket.md` (Xianglin 2026-10-26 21:47, including mainland China).
- **Issue** `POST /web-tickets` `{ userId, profile }` (signed like every source call): profile prepared exactly as for
  `POST /posts` (created + registered on first contact, then follows NiceMatrix; shared code `source-author.ts`); 201
  `{ ticket, expiresAt, exchangeUrl }`. Ticket: 32 random bytes, base64url (43 characters); only its SHA-256 is stored
  (`web_ticket`, migration 0022); valid 60 s (database clock); not idempotent. Account being deleted or deleted → 409
  `user.deleting` (checked again under the profile lock when the ticket is written).
- **Exchange** `POST /auth/app-ticket` (`exchangeUrl`), form `ticket=…&next=…` (`application/x-www-form-urlencoded`, or no
  `Content-Type` at all; ≤ 4 KB; anything else = no ticket). Always `303` + `Cache-Control: no-store` to `next` (same-site
  path, not `/auth/…`, otherwise `/`; non-ASCII percent-encoded). One transaction: ticket used up atomically (concurrent
  uses: exactly one wins) → account share-locked and active → the browser's live session of the same user is **kept**,
  any other session is **ended** and a new session (`web_session.source = 'app'`) starts; `ni_sso` cleared. Expired /
  used / unknown ticket, inactive account or internal error → the browser's session **ends**, lands signed out.
- **Other sites**: `Sec-Fetch-Site` `cross-site` / `same-site` / unknown value, or an `Origin` other than this site or
  `null` → no exchange, session untouched, plain 303 (login CSRF). The app's own load is expected without `Origin` (or
  `null`) and with `Sec-Fetch-Site: none` (or none).
- **Logs** (`event: "app_ticket"`): `action: "issue"`; `action: "exchange"` with `result` (`ok` / `kept` / `switched` /
  `expired` / `used` / `unknown` / `inactive` / `cross_site` / `error`), `fetchSite`, `origin` (`absent` / `null` / `self`
  / `other`), `contentType` (`form` / `absent` / `other`). Never the ticket, never the user.
- **App sessions**: same table, lifetime and sliding renewal as web sign-in. "Sign out" on a page ends only the
  NiceIdeas session and returns home (no NiceMatrix sign-out: the WebView has no NiceMatrix sign-in), and sets `ni_sso`
  so the home page does not try silent sign-in. Account deletion / ban rules unchanged.
- **Mainland China**: the exchange is open there (access class `app_sign_in`, excluded from the 451 proxy). Post pages
  (`/p/…`) know the signed-in viewer there too, so authors see their own private posts; the restricted chrome still shows
  no account menu, notifications or navigation, and the author's "⋯" menu has no Edit (the edit page is 451 there);
  Make private / public and Delete work. Every other page stays 451.
- Likes and comments on the web are not tied to the signed-in user yet (likes per browser, comments anonymous) — the
  same for app sessions.

## Configuration (`/etc/niceideas/env.<env>`)
| Variable | Meaning |
|---|---|
| `NICEMATRIX_SHARE_KEY` | HMAC key shared with the backend (both directions), ≥ 32 chars |
| `NICEMATRIX_SHARE_KEY_NEXT` | Second accepted key during a rotation (optional) |
| `NICEMATRIX_SHARE_SERVICES` | Accepted `X-NM-Service` ids, comma-separated (production `nicematrix-intl`, staging `nicematrix-staging`) |
| `EMBED_PARENT_ORIGIN` | NiceNote web of this environment, the only site that may frame `/p/{slug}/embed?frame=1` (production `https://nicenoteapp.com`, staging `https://staging.nicenoteapp.com`). Unset = nobody |
| `NICEMATRIX_API_URL` | Backend origin: grant URLs must be `<origin>/v1/internal/niceideas/media/…`; notifications go there |

## Behaviour
- **Create**: database only (no outside calls); idempotent by `shareId`; post `preparing` (page "Getting this post
  ready", noindex, refreshes every 5 s, not in feeds / search); profile created on first contact and following the sent
  NiceMatrix data; first contact also queues the user registration (contract §4.1). A share still `preparing` 30 days
  after creation (no push ever came) is deleted by the daily maintenance like an author's deletion (page 410, purged
  after 30 more days) and the backend gets `unpublished` (v1.0.98, Xianglin 2026-11-23).
- **Push**: `sourceRevision` lower than stored → 409 `post.stale_update` `{ current }`; same revision with other content
  is accepted; same content → `changed: false` (media progress and new grant URLs still apply). Frozen posts take no
  push once they have content. The first push makes the post `active`. Page cache keys include the post's version, so
  the next request shows the change.
- **Document**: stored as received plus `origin: "nicenote"`; rendered structurally (`src/server/render/source-html.ts`),
  never as markdown; no count / length limits; links only http(s) / mailto.
- **Media**: an owner's `ref` maps to a stored media through `media_job.media_id` (one stored file can serve several
  refs; files already uploaded on the web are reused by sha256). Refs not stored are queued in `media_job` with their
  grant (only grants under `NICEMATRIX_API_URL` are accepted). Blocks without stored media show a placeholder
  ("Processing…" / "Media unavailable"). `mediaState`: complete / processing / partial.
- **Worker** (`dist/worker.mjs`, systemd `niceideas[-staging]-worker`; plan `docs/plan/2026-10-24-s2-worker.md`): fetches
  grants (signed GET, ≤ 2 GiB, `MEDIA_SHARE_MAX_BYTES`), stores web versions, updates every share using the ref (links,
  publishes, cover, `mediaState`; the page shows it on the next request).
  - Images: JPEG / PNG / WebP / GIF / AVIF / TIFF with sharp; HEIC / HEIF / BMP decoded by ImageMagick (`MAGICK_PATH`)
    first; ≤ 100 MP (`too_large`); animated GIF / WebP stay animated; renditions taller than 16383 px are JPEG / PNG and
    at most 65500 px high (narrowed, no slicing).
  - Audio (`FFMPEG_PATH`, `FFPROBE_PATH`): MP3 re-wrapped as MP3 and AAC into a fast-start M4A (no re-encoding);
    everything else encoded to 128 kbps AAC / M4A. **Tags (v1.0.71, Xianglin 2026-10-26): only title, artist, album,
    album artist, track, disc, date, genre, composer and comment are kept** (an app name belongs in `comment`); cover
    art, chapters, location, device, encoder and every other tag are dropped. No duration limit; video or no audio →
    `unsupported_format`. Audio `markers` are accepted but not shown on the page.
  - Failures: temporary ones (`fetch_failed` after 3 tries, `fetch_expired`, `temporarily_unavailable`) leave the job
    `failed` (a new grant queues it again); permanent ones (`too_large`, `unsupported_format`, `decode_failed`,
    `transcode_failed`) leave it `rejected` and that owner's ref is never fetched again.
- **Delete** by the backend: `unpublished`, page 410, media withdrawn, purged after 30 days; no event back.
- **Visibility** (v1.0.75, Xianglin 2026-10-26): `PATCH /posts/{id}` accepts `visibility: "public" | "private"` (with or
  without the other settings); every `post` object carries `visibility`. Private = the author only: page, share card, likes,
  comments and reports answer 404 to everyone else (the author may still like and comment, v1.0.88) (as if the post did not exist; a deleted private post stays 404),
  it leaves timelines, Discover, search and other people's view of the profile, and its media leave the public store and
  the CDN edge. The author, signed in on the web, still sees it ("only you" note, media through
  `/p/{slug}/media/{key}`, author-only, byte ranges). Public again: media move back before the change commits, the post
  returns to its old place (published_at unchanged), nobody is notified. Allowed for `preparing`, `active` and
  `author_deleting` posts; `removed` → 409 `post.removed`, `unpublished` → 409 `post.unpublished`; same value → no-op.
  Pushes, moderation (remove / restore) and account deletion never change it. A change made by the backend sends no
  event back; a change the author makes on the web sends `visibility_changed` with `details.visibility`.
  - **Followers only / friends only** (v1.0.93, web only; plan `docs/plan/2026-11-10-audience-visibility.md`): the author
    may also limit a post to their followers or to mutual follows. No contract change: `visibility` stays
    `"public" | "private"` and reports these posts as `private` ("not public"); the new field `audience`
    (`"public" | "followers" | "friends" | "private"`) carries the exact value, in every `post` object and in
    `visibility_changed` (`details.visibility` + `details.audience`). `PATCH` still accepts `public | private`:
    `private` on a followers-only / friends-only post keeps it as it is (the app already sees it as private), `public`
    makes it public. Their media stay out of the public store, like private posts.
  - **Anyone with the link + exact `audience` in requests** (v1.0.94; plan `docs/plan/2026-11-23-link-visibility.md`):
    a fifth value `link`: the page, media and share card open for anyone with the link, signed in or not (chat
    previews show the card; never indexed), but the post is listed nowhere except on its author's own profile
    (not on timelines, Discover, search or other people's view of the profile); no reposts or quotes. Reported as
    `visibility: "private"` ("not public") with `audience: "link"`. Its media stay out of the public store and the
    CDN (served through `/p/{slug}/media/{key}` to everyone, `Cache-Control: private`).
    - `PATCH /posts/{id}` also accepts `audience: "public" | "link" | "followers" | "friends" | "private"`, which sets
      the exact value and wins over `visibility` when both are sent (for the user in NiceNote, or an operator on the
      backend's admin console). Old clients keep sending `visibility` only: `private` on any post that is not public
      keeps it as it is. Unknown values → 400 `request.invalid`. No event goes back.
    - `narrowOnly: true` (send it for operators on the backend's admin console; Xianglin 2026-11-23: admins may
      only narrow): the new value must be strictly narrower, else 409 `post.visibility_not_narrower` and nothing in
      the request is applied. Narrower: public → link / followers / friends / private; link → private;
      followers → friends / private; friends → private (link → followers / friends is not narrower: those show in
      timelines). Same value → no-op.
    - `POST /posts` (create) also accepts `audience` (missing → `public`), so a share can start limited; a repeated
      request for the same share id never changes it.
    - A change made on NiceIdeas — by the author on the web, or by a NiceIdeas admin (`/admin/posts`, narrower only, audited) —
      sends `visibility_changed` with `details.visibility` + `details.audience`.
- **Events to the backend** (`outbox`, delivered by the worker, signed, `X-NM-Service: niceideas`; retried after 1 min,
  5 min, 30 min, then hourly for 24 h; 400 / 404 / 409 / 410 / 413 / 422 are not retried): `user_registered` on first
  profile (existing users were queued by migration 0014); post events `unpublished` (author deleted on the web, or a share that never got content expired after 30 days),
  `visibility_changed` (author made the post private / public on the web, `details.visibility`, v1.0.75),
  `removed` / `restored` (moderation), `media_failed` (`details.refs` + `reason`, per reason; split into several events
  so each stays ≤ 7000 bytes, v1.0.71) and `media_ready` (the post's media became complete — by the worker or by a push).
- **Media in the public store** (v1.0.71): media are public exactly while the current revision of an active post of an
  active author uses them. Publishing moves them before the commit (under a 2-minute lease); taking a post offline
  marks them in the same transaction and moves them right after; anything left (failure, crash) is finished by the
  worker (`media.visibility_due_at`).
- **Profiles**: one rule set for web sign-in, the create request and `profile_updated` (`src/server/profiles/profile-follow.ts`):
  handle follows the NiceMatrix username (none → user id; unusable / taken → kept); display name follows unless changed on
  NiceIdeas (`profile.name_locked`; clearing it follows again); avatar always follows: `profile.avatar_source` is the
  NiceMatrix URL, the worker downloads it (public https only, ≤ 10 MB) into the public bucket as a 256 px WebP
  (`a/<uuid>.webp`) and points `avatar_url` there; a failed download keeps the current avatar.
- No per-user media quota (removed for every source, 2026-10-23); single files ≤ 2 GiB for shares.
