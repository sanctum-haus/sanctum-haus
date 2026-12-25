# Build your base

The game of the home page. The Cloud wants your stuff. You hold your haus till sunrise, together with a council of 7. Each day has 1 raid, the same one for everybody, and a board.

A raid takes about 5 minutes. Who comes for the first time sees a short story before it.

## The way through it

| # | Part | File | What happens |
|---|---|---|---|
| 1 | First page | `../components/Game.astro`, `main.ts` | Behind the words a bot plays the raid of tonight. The camera stands low at the fence, and it sways. |
| 2 | The story, 40 seconds, 1 time | `raid/trial.ts` | You rent a base, and it gets robbed. Then a Mac of your own arrives. |
| 3 | The raid | `raid/index.ts` | 10 waves till sunrise. Then you go home, or you stay for 1 more night. After 3 nights, or when they have everything, it is over. |
| 4 | The end card | `raid/end.ts` | Score, rank, the board, a link that dares a friend, and the real Sanctum. |

## How it plays

1. **You build.** The council has 7 seats and the garden has 9 places. Each seat has 1 golden place, where it is strongest. In each raid 1 seat costs half, and 1 comes only in wave 5.
2. **You say NO.** Tap a visitor, or press Space. What you catch with your own hand counts 2 times, and a chain without a break multiplies the points. In wave 2 a thief comes out of the snow with your thing in his arms, and the council leaves him to you.
3. **You ask for more.** From wave 3 on, BRING MORE calls 2 times as many. The pig eats a copy of all points of that wave. BRING IT opens the pig, 1 more BRING MORE makes it fatter. 1 lost thing, and the pig is gone.
4. **You go home, or you stay.** After a sunrise each thing that is still at home makes your score bigger, and the raid is over. Or you hold 1 more night for a bigger bonus, and you can lose the bonus.
5. **You unplug The Cloud.** It hangs on 3 cables. The council can make it tired, but only you can pull a cable.

## The files of the raid

- **`raid/sim.ts` holds all rules.** 20 steps per second, 1 own source of chance, no picture. The same seed and the same presses give the same score on each machine.
- **`raid/data.ts` holds all numbers.** Who changes one of them also raises `RULES`: old runs would get another score.
- **`raid/replay.ts` makes a short text of a run.** The server (`/functions/api/board.ts`) plays it again before a score stands on the board.
- **`raid/bots.ts` plays.** `test/raid.test.ts` uses these bots: a night may not get too easy or too hard.
- **`raid/view.ts`, `raid/units.ts`, `raid/hud.ts` and `raid/sound.ts`** show what the rules say. They never change a rule. `raid/parts.ts` is the contract between them.

## The board

The player sees `raid/board.ts` in the browser. It talks to `/functions/api/board.ts`, a small function at Cloudflare with 1 database. The form of the database is `/db/board.sql`.

- **Nobody can send a number.** The server plays the presses again and counts by itself. A run of 5 minutes goes there in about 13 small pieces.
- **1 browser, 1 row.** A name comes from a list, so nobody can write a bad word. It belongs to 1 browser per day, and only the best run stays.
- **1 network, 40 new names a day.** So 1 program cannot fill the board. A busy day allows a few more.
- **Everybody can leave.** A button on the end card takes all rows of this browser off the board.
- **The operator can take out a cheat.** The 3 lines for that stand at the top of `/db/board.sql`. A test runs exactly these lines.

No answer from the server is no problem. Then 12 bots race against the player, and each one says that it is a bot.

## The engine

These files know no waves and no scores. `make.ts` puts them together.

| # | Files | What they do |
|---|---|---|
| 1 | `stage.ts`, `loop.ts`, `clock.ts` | The camera, the quality of the picture and the time. |
| 2 | `world.ts`, `lawn.ts`, `models/`, `numbers.ts`, `kit.ts` | The haus, the street, the sky and the things. `numbers.ts` is the map. `kit.ts` holds the simple shapes that everything is made of. |
| 3 | `actors.ts`, `shout.ts`, `fx.ts` | Who walks and speaks, words that fly, snow and sparks. |
| 4 | `audio.ts` | The 3 songs, the sounds of the story, and the player for the sounds of the raid. |
| 5 | `hud.ts`, `input.ts` | The tools, the words and the keys of the first page and of the story. |

## Rules for each change

- **True words only.** Every sentence about Sanctum is in a table of words. The tests stop company names, dashes, emojis and promises that are not true.
- **No frozen picture.** The first page prepares every material before it shows the haus. A new material needs a sample in `kinds.ts` or in `samples()` of `raid/units.ts`. Without it a phone freezes when the thing appears for the first time.
- **No other server.** Pictures and sounds are made by code. The headers in `public/_headers` allow only this site. The game asks only `/api/board`, and it goes on without an answer.
- **Everybody can play.** 1 thumb or the keyboard is enough. The sound is off until you turn it on. "Reduce motion" gives a calm version. Without 3D or JavaScript the facts stay.
- **No flicker.** Look at a window of 341 x 256 pixels while the page is 1024 x 768. A quarter of it may not change its light more than 6 times in 1 second (WCAG 2.3.1). A crowd of words is enough for that. So `raid/view-words.ts` limits how big they are, and how many hang in the air.

## Try it

```sh
pnpm install
pnpm check   # the types
pnpm test    # the rules, the words, the board
pnpm dev     # http://localhost:4321
```

`pnpm dev` has no board: you race against the bots. This is the way to a board of your own, on your computer only:

```sh
pnpm build
npx wrangler d1 execute sanctum-haus-board --local --file db/board.sql
npx wrangler pages dev   # http://localhost:8788
```

In the browser console, `__SANCTUM_GAME__.go("trial")` jumps to a part: `title`, `trial`, `raid` or `end`.
