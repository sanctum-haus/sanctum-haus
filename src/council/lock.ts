// The lock between a guest and the house. The key of an invitation stands behind the # of its link, and a browser never
// sends that part to a server. From it the browser makes 3 keys: 1 opens the mailbox, 1 locks the words, 1 marks them, so
// that nobody can change a letter or put an answer under another question. The house has the last 2. The mailbox has none:
// it knows a fingerprint of the first.
//
// AES-256-CBC, and then HMAC-SHA256 over the label, the start value and the locked words. Python on a Mac can do exactly
// this without any package, and guest-council.py does. The test holds 1 text that Python has locked.

type Bytes = Uint8Array<ArrayBuffer>;
const bytes = (s: string): Bytes => new TextEncoder().encode(s);
const hex = (b: ArrayBuffer): string => Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, "0")).join("");

const BLOCK = 16;
const MARK = 32;

function join(...list: Bytes[]): Bytes {
  const all = new Uint8Array(list.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of list) {
    all.set(b, at);
    at += b.length;
  }
  return all;
}
function toText(b: Bytes): string {
  let s = "";
  for (const n of b) s += String.fromCharCode(n);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const fromText = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** SHA-256. The yes of the owner carries this print of the words that stood on the desk. */
export const print = async (text: string): Promise<string> => hex(await crypto.subtle.digest("SHA-256", bytes(text)));

export interface Keys {
  /** Opens the mailbox. */
  door: string;
  lock: CryptoKey;
  mark: CryptoKey;
}
/** 43 letters and digits, 1 of 2^256. No sign that a chat could cut off the end of a link. */
export const isKey = (s: string): boolean => /^[A-Za-z0-9]{43}$/.test(s);

const hmac = (key: Bytes): Promise<CryptoKey> => crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

export async function keysOf(invitation: string): Promise<Keys> {
  const root = await hmac(bytes(invitation));
  const make = async (what: string): Promise<Bytes> => new Uint8Array(await crypto.subtle.sign("HMAC", root, bytes(`sanctum council: ${what}`)));
  const [door, lock, mark] = await Promise.all([make("door"), make("lock"), make("mark")]);
  return { door: hex(door.buffer), lock: await crypto.subtle.importKey("raw", lock, "AES-CBC", false, ["encrypt", "decrypt"]), mark: await hmac(mark) };
}

const marked = (label: string, locked: Bytes): Bytes => join(bytes(`${label}\0`), locked);

/** label = what it is and where it belongs: "ask <id>", "say <id> <seat>", "end <id>", and for the owner "desk <id>" and "word <id>". */
export async function lock(keys: Keys, label: string, words: string, iv: Bytes = crypto.getRandomValues(new Uint8Array(BLOCK))): Promise<string> {
  const locked = join(iv, new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv }, keys.lock, bytes(words))));
  return toText(join(locked, new Uint8Array(await crypto.subtle.sign("HMAC", keys.mark, marked(label, locked)))));
}
/** It throws when the words come from somebody else, or belong somewhere else. */
export async function unlock(keys: Keys, label: string, text: string): Promise<string> {
  const all = fromText(text);
  if (all.length < BLOCK * 2 + MARK) throw new Error("too short");
  const locked = all.slice(0, -MARK);
  if (!(await crypto.subtle.verify("HMAC", keys.mark, all.slice(-MARK), marked(label, locked)))) throw new Error("not from the house");
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-CBC", iv: locked.slice(0, BLOCK) }, keys.lock, locked.slice(BLOCK)));
}
