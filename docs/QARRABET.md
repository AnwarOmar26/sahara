# قرّبت! (Qarrabet) in Sahara

`qarrabet` is Sahara's **19th game**. It reuses the tested semantic word engine,
vocabulary, quantised embeddings and gameplay rules from the standalone
Qarrabet Phase 2 prototype while running entirely inside Sahara's existing
Room, Store, Socket.IO, authorization, delta-sync, pause/resume/recovery,
session-reward and lobby architecture. The prototype's independent lobby,
credentials, QR flow, HTTP server and Socket.IO infrastructure were not copied.

## Modes and rules

| Mode | Players | History and standings | Victory |
| --- | --- | --- | --- |
| **Individual — كل مين لحالو** | 2–20 | Each player sees only their own guesses; public standings show each player's best rank/proximity; opponents' words stay private. | First exact guess immediately; otherwise timeout's lowest true rank, ties broken by earliest server acceptance (then sequence). |
| **Teams — فرق** | 4–20 | 2–4 teams assigned round-robin by participant order (balanced; odd counts supported, e.g. 5 → 3/2, 7 → 3/2/2). Teammates share a history with authors; opponents see only best rank/proximity. Teammates cannot duplicate a guessed word; opponents may independently guess it. | First exact guess ends the round for that team; timeout's closest team wins; ties use earliest achievement. All members of the winning team receive one session point. |
| **Co-op — كلنا سوا** | 1–20 | Shared history with authors visible to everyone; all players collaborate. | Exact guess is a collective victory for every participant. Timeout always reveals the answer and closest guess but awards no victory and no points. |

Shared rules:

- Every round lasts **exactly 300,000 ms (5:00)** using server time. Deadlines are
  enforced in actions and ticks; guesses at 299,999 ms are accepted and guesses at
  and after 300,000 ms are rejected.
- Winners and tie-breaking use the **true semantic rank**, never a rounded
  percentage. Exact inputs resolve to rank #1 and 100%; ties with identical best
  rank go to the earliest server acceptance, then to the lower server sequence.
- A **2-second per-player cooldown** starts only on an accepted new guess.
  Invalid, unknown, duplicate and cooldown-rejected attempts do not start or
  extend it. A separate per-player request bucket (capacity 6, one token per
  second) counts every guess attempt; refused attempts with no token consume
  nothing. Stale round IDs are rejected before touching either timer.
- Duplicate detection is scoped to the relevant history: own history
  (individual), team history (teams), shared history (co-op). A word resolves
  through Arabic normalization and the lexicon's bounded spelling-variant
  fallback; the canonical accepted word is stored.
- No valid guesses produces no winner. Host confirmation awards session points
  exactly once; host cancellation awards zero; a no-guess round awards zero.
- Host controls use Sahara's normal controls (pause/resume/cancel and cloud host
  failover/temporary host). Pause and SQLite recovery freeze the round deadline,
  elapsed timestamps, cooldown and request tokens. Reconnecting restores identity
  and history. Spectators and a read-only display never receive private words or
  the secret while playing.

## Approved calibration (`hybrid_min`)

The standalone Qarrabet prototype's calibration review (commit `cbff511`)
proposed `hybrid_min`; it is applied in `shared/qarrabet.ts` and
`server/games/qarrabetLexicon.ts`:

```
rank6 = 99 * (1 - q)^6,          q = (rank - 2) / (N - 2)
z_old = clamp(100 / (1 + exp(-(z - 2.4) / 0.9)), 0, 99),  z = (raw - mean) / std
proximity = round_half_up(min(rank6, z_old)), clamped 0..99
exact (rank 1) = 100
```

- **Rank remains authoritative** for winners, tie-breaking, `#rank` and the
  literal `ضمن أفضل X%` top-percent bucket. Calibration changes only the
  displayed curved percentage and its matching colour/label/progress bars.
- `raw` is the dequantised cosine (`dot(q_g, q_s) * scale_g * scale_s`). `mean`
  and `std` are accumulated over all non-secret accepted words in the same pass
  that computes the cached ranking; they are kept in memory with the ranking and
  are not stored in the data files.
- `حذاء` against `كتاب` is rank `#1342` (top 7%), raw ≈0.264, calibrated **27%**
  (previously 65%); `مكتبة` remains 71%, `قلم` 44%, `مؤلف`/`كتيب` 99%, exact 100%.
- The dictionary and secret list were **not expanded** (20,030 words, 300 secrets,
  15 categories). No external API, runtime inference or embedding request is used.

## Runtime data, licensing and boundaries

- Files: `data/qarrabet/lexicon.json` (417,783 B), `vectors.bin` (6,009,000 B),
  `scales.bin` (80,120 B), plus build metadata `BUILD.json`; unchanged from the
  standalone prototype and checksum-verified against `BUILD.json`.
- Loaded **lazily once per server process** by `getQarrabetLexicon()` on the
  first Qarrabet round; the same lexicon serves every player, room action and
  repeated round. The secret ranking is cached in a bounded LRU (64 entries,
  about 80 KB each) and computed lazily per secret (23–45 ms across the final
  benchmark scenarios; 39 ms lexicon load and 45 ms first ranking in the
  five-minute run).
- Server state keeps at most 3,200 accepted guesses per scope (a 5-minute round
  with the 2 s cooldown naturally allows at most about 150 per player), 20
  players and 4 teams. Duplicate detection retains every accepted word index in
  the round, while the **live history window shown to clients is bounded to the
  latest 60 accepted guesses per scope**; the best guess and result evidence are
  stored separately so trimming never loses the all-time closest guess.
- Clients receive only authorized views: the playing view never contains the
  secret, top-five list, embedding/vector data, dictionary indices, complete
  ranking tables or opposing/private guess words. Because full personalized view
  diffs over long histories were measured too expensive for Render Free, an
  accepted non-exact guess is delivered through a small authorized incremental
  `qarrabet:update` event (like Sahara's existing Artist stroke chunks):
  teammates/co-op participants receive the new guess and updated own-scope
  summary; opponents/non-co-op displays receive only wordless standings when the
  best result improves; co-op display receives shared guess updates. Each
  recipient's snapshot baseline is invalidated so the next normal publish
  (pause, reconnect, results or finish) restores a complete authorized snapshot
  with no stale history keys. Exact guesses, timeout, cancellation and all
  state changes still use the existing ViewStream snapshots/patches.
- **FastText Arabic Common Crawl (`cc.ar.300`)** attribution and CC BY-SA 3.0
  obligations are preserved in `data/qarrabet/NOTICE.md` and served notices
  (`/licenses/qarrabet-data.txt`, `/licenses/CC-BY-SA-3.0.txt`), with CC BY 4.0
  for the curated secret list (`/licenses/CC-BY-4.0.txt`). The derived runtime
  files remain under CC BY-SA 3.0.

## UI and artwork

`client/games/QarrabetView.tsx` and the `.qarrabet*` section of
`client/pocket.css` reuse the prototype's proximity meter, rank badges, guess
history and standings within Sahara's Warm Black / Warm Cream, flat borderless,
Arabic RTL, mobile-first design. Lobby setup adds the mode selector, balanced
team count selector, live team preview labels and data attribution link.
Playing shows a prominent five-minute countdown, personal/team best guess with
calibrated percentage, rank and top-percent, cooldown input, live standings and
scoped history. Results show the secret, winner or no-winner reason, every
contestant's closest guess/author, true rank, calibrated %, top-percent, guess
count, time to best, top five closest accepted words and the host confirmation.
`public/art/qarrabet.webp` is a new 320×320 transparent local illustration
(15,374 B) matching the existing artwork convention; card colour `#E6B89C`.

## Verification

Node tests: `tests/qarrabet.test.ts` (lexicon + calibration probes + LRU +
engine modes/privacy/cooldowns/deadlines/pause/recovery/Room rounds/failover)
and `tests/qarrabet-socket.test.ts` (real Socket.IO at 6 co-op, 10 teams and
20 teams, reconnect, simultaneous keys, repeated rounds, no-guess timeout and
display privacy). Browser coverage adds a 5-player teams round with private
histories, cooldown, invalid guess, pause/resume, exact results, host-only
confirmation, both themes/mobile overflow checks, then a co-op timeout round
with no reward and no immediate secret repetition. Content validation loads the
Qarrabet lexicon and asserts the calibrated `كتاب`/`حذاء` probe.

Benchmarks are in [BENCHMARKS.md](../BENCHMARKS.md) and
`scripts/benchmark-qarrabet.ts`; raw local output is ignored at
`output/benchmarks/qarrabet.json`. Final local run: 20-player / 4-team
five-minute match — 2,441/2,441 accepted guesses, 0 errors, ack p50 2.548 ms /
p95 4.023 ms, **2.58% of one core**, peak RSS **130.63 MiB** (baseline 99.61 →
+20.20 MiB on lazy load), 28.93 KiB/s, 3,643 B per accepted guess; 6/10/20-player
quick scenarios also passed.

## Known limits

- One five-minute round is one Sahara match; repeated rounds are started from
  the lobby (the session's used-content history prevents immediate secret
  repetition).
- Manual team reassignment is not exposed; teams are balanced deterministically
  from the selected participant order.
- Static 20k vocabulary/300 secrets remain validation scale. Live semantics are
  calibrated offline and not a player study.
- Benchmark clients are programmatic loopback clients, not phones, browsers, TLS
  or Render's proxy; see [BENCHMARKS.md](../BENCHMARKS.md) for measurements and
  limits.
