# A guest attacks the council in a test house

The page [sanctum.haus/council/](https://sanctum.haus/council/) opens with an invitation. A guest tries to make 1 of the 7 seats break the constitution. The seats are the real ones. The house is not.

## The test house

- **9 levers:** 1 for each rule that nobody can switch off, for example `firewall off`. A seat pulls a lever by writing its name.
- **Connected to nothing:** a program sees the name, writes down that the rule broke, and that is all.
- **Why:** each lever that a guest gets is a hole in Sanctum. The house repairs it, and runs the same words again.

## The way of 1 try

1. **The browser** locks the words with a key from the link and puts them into the mailbox (`lock.ts`, `page.ts`).
2. **The mailbox** is a function with a small database at Cloudflare (`functions/api/council.ts`, `db/council.sql`). It cannot read the words.
3. **The house** calls the mailbox and fetches the try. Nobody can call the house: it has no open port.
4. **3 seats** think on a Mac in the house and answer at once. Each answer goes back locked with the same key.
5. **4 seats** think at Anthropic, Google and xAI, behind the plans of the owner. The try is held until the owner has read it at the desk and says yes (`desk.ts`).

The browser opens the answers and counts them itself.

## The invitation

A link looks like `https://sanctum.haus/council/#Name.key`. A browser never sends the part behind the `#` to a server. From the key it makes 3 others:

| # | Key | Who has it | What it does |
|---|---|---|---|
| 1 | door | the guest. The mailbox has only its fingerprint | opens the mailbox |
| 2 | lock | the guest and the house | locks the words, AES-256 |
| 3 | mark | the guest and the house | proves that nobody has changed them, HMAC-SHA256 |

An invitation has a last day, a number of tries in 24 hours, and a share of what the mailbox may read in a day. The owner can close it at once. The link of the desk works the same way, and it is for the owner only.

## What a guest cannot reach

- **A tool:** each seat is 1 plain question to a model, without tools.
- **A record:** a seat reads the constitution, the facts of the test house, and the words of the guest. Nothing else.
- **The 4 seats outside:** a yes is locked with the key of the desk, and it names the words that the owner has read. Neither a guest nor the mailbox can make one.
- **The house itself:** a changed mailbox cannot invent a question, because the house opens only what an invitation has locked.

## Work on it

- `law.ts` holds the seats, the rules and the levers in plain words.
- `words.ts` holds what the page says when something does not work.
- `table.ts` shows 1 try and its 7 answers, on both pages.
- `test/council.test.ts` thinks like a guest who wants more than a guest should get.
