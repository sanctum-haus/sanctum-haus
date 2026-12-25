# sanctum.haus

[![Build](https://github.com/sanctum-haus/sanctum-haus/actions/workflows/build.yml/badge.svg)](https://github.com/sanctum-haus/sanctum-haus/actions/workflows/build.yml)

This is the website at [sanctum.haus](https://sanctum.haus). It tells you what Sanctum is, and why you may want it.

[Sanctum](https://github.com/sanctum-haus) is a private AI council on a Mac that you own. Do you want to install it? Go to [sanctum.run](https://sanctum.run).

## Run the site on your computer

You need Node.js 24 and [pnpm](https://pnpm.io) 10.

```sh
pnpm install
pnpm dev        # http://localhost:4321
pnpm build      # writes the finished site to dist/
pnpm check && pnpm test   # the types and the rules of the game
```

## Where things are

| Path | What it is |
|---|---|
| `src/pages/` | 1 file for each page |
| `src/game/` | The game on the home page. Its own [README](src/game/README.md) says how it is made |
| `src/layouts/`, `src/components/` | The frame, and the parts that pages share |
| `src/styles/` | Colors, fonts, and spacing |
| `functions/`, `db/` | The board of the game: 1 function at Cloudflare, and the form of its database |
| `public/` | Files that the site serves as they are |

The site is made with [Astro](https://astro.build). It has no trackers and no cookies, and it asks no other server for fonts or scripts. Only the game keeps something: your name of the day, your best runs, and your settings stay in your browser. A score goes to the board only when you press the button.

## How a change goes live

1. A pull request checks the types, runs the tests of the game, and builds the whole site.
2. After the merge, GitHub Actions publishes `main` on Cloudflare Pages, together with the function in `functions/`.

`wrangler.toml` names the database of the board. A new database needs its form 1 time, before the first visitor:

```sh
npx wrangler d1 execute sanctum-haus-board --remote --file db/board.sql
```

## Help

- **Something on the site is wrong:** [open an issue](https://github.com/sanctum-haus/sanctum-haus/issues/new/choose).
- **Something is a security problem:** see [SECURITY.md](SECURITY.md).
- **You want to send a change:** see how to [contribute](https://github.com/sanctum-haus/.github/blob/main/CONTRIBUTING.md).

## License

The code has the [Functional Source License](LICENSE) (FSL-1.1-ALv2). You can read, use, and change it. You may not make a competing product with it. Each version becomes Apache 2.0 after 2 years.

The name Sanctum, the logo, the texts, and the pictures are not part of that license. See [NOTICE.md](NOTICE.md).
