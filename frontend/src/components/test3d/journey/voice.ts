/**
 * The voices of the conversation: Jenny's lines and the user's own reply are spoken aloud with the speech voice built into the browser
 * (Web Speech API). No audio file and no outside service of this application is used. Jenny has one female
 * voice, with an Indian English accent when the device has such a voice. A browser without speech stays silent and the
 * conversation goes on as text.
 */
const FEMALE = /female|zira|samantha|aria|jenny|susan|hazel|heera|karen|moira|tessa|veena|victoria|fiona|serena|sonia|libby|neerja|woman/i;

const MALE = /\bmale|david|mark|george|daniel|ravi|james|guy|ryan|alex|fred|rishi|prabhat|thomas|oliver|arthur|aaron|man\b/i;

const NATURAL = /natural|neural|online|enhanced|premium/i;
// Jenny keeps the one voice she was first given, in every journey of this page.
let jennyVoice: SpeechSynthesisVoice | null = null;

function pickVoice(who: "jenny" | "user"): SpeechSynthesisVoice | null {
  if (who === "jenny" && jennyVoice) return jennyVoice;
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en"));
  if (!voices.length) return null;
  const female = (v: SpeechSynthesisVoice) => FEMALE.test(v.name);
  const male = (v: SpeechSynthesisVoice) => MALE.test(v.name) && !female(v);
  const indian = (v: SpeechSynthesisVoice) => /en[-_]in/i.test(v.lang);
  // Jenny: a female voice, Indian English where the device has one, the more natural one of two alike.
  // The user: a male voice. Never a voice of the other gender when there is a choice.
  const rank = (v: SpeechSynthesisVoice) =>
    who === "jenny"
      ? (female(v) ? 16 : male(v) ? 0 : 6) + (indian(v) ? 8 : /en[-_]gb/i.test(v.lang) ? 1 : 0) + (NATURAL.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0)
      : (male(v) ? 16 : female(v) ? 0 : 6) + (indian(v) ? 4 : /en[-_]gb/i.test(v.lang) ? 1 : 0) + (NATURAL.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0);
  const best = [...voices].sort((a, b) => rank(b) - rank(a))[0];
  if (who === "jenny") jennyVoice = best;
  return best;
}

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

/** Makes the browser load its list of voices early, so the first line is not late. */
export function warmUpVoice() {
  if (canSpeak()) window.speechSynthesis.getVoices();
}

export function stopVoice() {
  if (canSpeak()) window.speechSynthesis.cancel();
}

/** Says a line. The promise ends when the line has been said (or at once when the browser cannot speak). */
export function say(text: string, who: "jenny" | "user" = "jenny"): Promise<void> {
  return new Promise((resolve) => {
    if (!canSpeak()) return resolve();
    try {
      const line = new SpeechSynthesisUtterance(text);
      const voice = pickVoice(who);
      if (voice) line.voice = voice;
      line.lang = voice?.lang ?? "en-IN";
      // A lower pitch for the user's own line, so the two are told apart even on a device with one voice.
      line.rate = who === "jenny" ? 0.98 : 0.95;
      line.pitch = who === "jenny" ? 1.12 : 0.7;
      // A browser that never reports the end must not hold the conversation.
      const limit = setTimeout(resolve, 2500 + text.length * 110);
      const end = () => {
        clearTimeout(limit);
        resolve();
      };
      line.onend = end;
      line.onerror = end;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(line);
    } catch {
      resolve();
    }
  });
}
