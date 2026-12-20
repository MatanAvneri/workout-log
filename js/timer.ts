// The rest timer between sets, its end beep, and keeping the screen on during a session.
// ponytail: runs only while the app is open (the screen is kept on for it); a web app can't ring on a locked phone.

/** A running rest: when it ends (ms), its full length (s), and over once it has ended. */
export type RestTimer = { until: number; total: number; over?: boolean };
export let rest: RestTimer | null = null;
let tick: ReturnType<typeof setInterval> | undefined,
  audio: AudioContext | undefined,
  redraw = (_ended: boolean) => {};

/** What to call as the timer runs: ended is true when it starts or stops showing, false for each quarter-second tick. */
export function onRest(draw: (ended: boolean) => void) {
  redraw = draw;
}

export function startRest(secs: number) {
  if (!secs) return;
  try {
    audio ??= new AudioContext();
    audio.resume();
  } catch {} // created on this tap, so iOS lets the end beep play
  rest = { until: Date.now() + secs * 1000, total: secs };
  clearInterval(tick);
  tick = setInterval(step, 250);
  redraw(true);
}
export function addRest(secs: number) {
  if (!rest || rest.over) return;
  rest.until += secs * 1000;
  rest.total = Math.max(rest.total + secs, 1);
  step();
}
export function stopRest() {
  rest = null;
  clearInterval(tick);
  redraw(true);
}

function step() {
  const current = rest;
  if (!current || current.over) {
    clearInterval(tick);
    return;
  }
  if (current.until > Date.now()) {
    redraw(false);
    return;
  }
  current.over = true;
  beep();
  redraw(true);
  setTimeout(() => {
    if (rest === current) {
      rest = null;
      redraw(true);
    }
  }, 10000); // "Rest over" stays 10 s
}
function beep() {
  navigator.vibrate?.(400); // Android; iPhones don't vibrate from the web
  if (!audio) return;
  const now = audio.currentTime;
  for (const delay of [0, 0.3, 0.6]) {
    const tone = audio.createOscillator(),
      volume = audio.createGain();
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(0.3, now + delay);
    volume.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.2);
    tone.connect(volume).connect(audio.destination);
    tone.start(now + delay);
    tone.stop(now + delay + 0.22);
  }
}

let lock: WakeLockSentinel | "asking" | null = null; // "asking" while the request is out
export function keepAwake(on: boolean) {
  if (on && !lock && !document.hidden && navigator.wakeLock) {
    lock = "asking";
    navigator.wakeLock
      .request("screen")
      .then((sentinel) => {
        lock = sentinel;
        sentinel.addEventListener("release", () => {
          if (lock === sentinel) lock = null;
        });
      }) // the phone drops it when the app is hidden
      .catch(() => (lock = null));
  } else if (!on && lock && lock !== "asking") {
    lock.release().catch(() => {});
    lock = null;
  }
}
