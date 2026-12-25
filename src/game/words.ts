// The words of the tools, of the mug and of the sounds. All the others are in raid/words.ts, and main.ts makes 1 table of
// both. So a second language is 1 more table. Rules: true sentences only, no company names.

export const EN: Record<string, string> = {
  // The tools at the top.
  "tool.facts": "Facts",
  "tool.sound_on": "Turn the sound on",
  "tool.sound_off": "Turn the sound off",
  "tool.pause": "Pause",
  "tool.go_on": "Go on",

  // On the mug.
  "sign.mug": "WORLD’S\nOKAYEST\nBACKUP",

  // The sounds as words.
  "snd.clack": "CLACK",
  "snd.pfft": "PFFFT",
  "snd.thud": "THUD",
};

type Values = Record<string, string | number>;
export function speaker(table: Record<string, string>) {
  return {
    w(key: string, values?: Values): string {
      const text = table[key];
      // A missing word must be seen in a test, not hidden.
      if (text === undefined) return `[${key}]`;
      return values ? text.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? "")) : text;
    },
  };
}
