// The rest timer between sets, its end beep, and keeping the screen on during a session.
// ponytail: runs only while the app is open (the screen is kept on for it); a web app can't ring on a locked phone.

export let rest: { until: number; total: number; over?: boolean } | null = null;
let tick: ReturnType<typeof setInterval> | undefined, audio: AudioContext | undefined, redraw = (_ended: boolean) => {};

/** What to call as the timer runs: ended is true when it starts or stops showing, false for each quarter-second tick. */
export function onRest(draw: (ended: boolean) => void) { redraw = draw; }

export function startRest(secs: number) {
  if (!secs) return;
  try { audio ??= new AudioContext(); audio.resume(); } catch {} // created on this tap, so iOS lets the end beep play
  rest = { until: Date.now() + secs * 1000, total: secs };
  clearInterval(tick);
  tick = setInterval(step, 250);
}
export function addRest(secs: number) {
  if (!rest || rest.over) return;
  rest.until += secs * 1000;
  rest.total = Math.max(rest.total + secs, 1);
  step();
}
export function stopRest() { rest = null; clearInterval(tick); }

function step() {
  const r = rest;
  if (!r || r.over) { clearInterval(tick); return; }
  if (r.until > Date.now()) { redraw(false); return; }
  r.over = true;
  beep();
  redraw(true);
  setTimeout(() => { if (rest === r) { rest = null; redraw(true); } }, 10000); // "Rest over" stays 10 s
}
function beep() {
  navigator.vibrate?.(400); // Android; iPhones don't vibrate from the web
  if (!audio) return;
  const t = audio.currentTime;
  for (const k of [0, 0.3, 0.6]) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.3, t + k);
    g.gain.exponentialRampToValueAtTime(0.001, t + k + 0.2);
    o.connect(g).connect(audio.destination);
    o.start(t + k);
    o.stop(t + k + 0.22);
  }
}

let lock: WakeLockSentinel | "asking" | null = null; // "asking" while the request is out
export function keepAwake(on: boolean) {
  if (on && !lock && !document.hidden && navigator.wakeLock) {
    lock = "asking";
    navigator.wakeLock.request("screen")
      .then((l) => { lock = l; l.addEventListener("release", () => { if (lock === l) lock = null; }); }) // the phone drops it when the app is hidden
      .catch(() => (lock = null));
  } else if (!on && lock && lock !== "asking") { lock.release().catch(() => {}); lock = null; }
}
