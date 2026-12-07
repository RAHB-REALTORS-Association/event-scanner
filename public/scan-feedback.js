const cues = {
  accepted: { notes: [880], vibration: 65 },
  duplicate: { notes: [660, 660], vibration: [45, 55, 45] },
  error: { notes: [440, 294], vibration: 180 },
  queued: { notes: [520], vibration: 30 },
};
const NOTE_LENGTH = 0.09;
const NOTE_GAP = 0.045;
const QUEUED_DELAY = 500;
const LATE_RESULT_WINDOW = 3500;
const SOUND_KEY = 'scan-sound';

export function setupScanFeedback(button) {
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  const pending = new Map();
  const state = button.querySelector('span');
  let context;
  let output;
  let audioEnd = 0;
  let soundOn = true;

  try {
    soundOn = localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    // The sound preference still works for this page.
  }

  function updateButton() {
    button.setAttribute('aria-pressed', String(soundOn));
    state.textContent = soundOn ? 'on' : 'off';
  }

  function unlockAudio() {
    if (!soundOn) return;
    try {
      context ??= new AudioContext();
      if (!output) {
        output = context.createGain();
        output.connect(context.destination);
      }
      if (context.state !== 'running') void context.resume().catch(() => {});
    } catch {
      // Keep visual feedback and vibration available if audio cannot start.
    }
  }

  if (AudioContext) {
    button.hidden = false;
    updateButton();
    button.addEventListener('click', () => {
      soundOn = !soundOn;
      updateButton();
      if (soundOn) unlockAudio();
      else {
        output?.disconnect();
        output = undefined;
        audioEnd = 0;
      }
      try {
        localStorage.setItem(SOUND_KEY, soundOn ? 'on' : 'off');
      } catch {
        // The sound preference still works for this page.
      }
    });
    // Unlock during a gesture, before the camera or scan request completes.
    for (const event of ['keydown', 'pointerup', 'click']) window.addEventListener(event, unlockAudio, true);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && context) unlockAudio();
    });
  }

  function play(outcome) {
    if (document.hidden) return;
    const { notes, vibration } = cues[outcome];
    try {
      navigator.vibrate?.(vibration);
    } catch {
      // Some devices block vibration.
    }
    if (!output || context.state !== 'running') return;
    try {
      playNotes(notes);
    } catch {
      // An interrupted audio device must not interrupt scan processing.
    }
  }

  function playNotes(notes) {
    const now = context.currentTime;
    let start = Math.max(now, audioEnd);
    // Keep a burst of scan results from building up a delayed stream of tones.
    if (start - now > QUEUED_DELAY / 1000) return;
    for (const frequency of notes) {
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.frequency.value = frequency;
      tone.connect(gain).connect(output);
      const end = start + NOTE_LENGTH;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.008);
      gain.gain.linearRampToValueAtTime(0, end);
      tone.start(start);
      tone.stop(end);
      start = end + NOTE_GAP;
    }
    audioEnd = start;
  }

  return {
    play,
    queue(id) {
      pending.set(id, setTimeout(() => {
        play('queued');
        // A slow reply can still signal its result while the scan is recent.
        pending.set(id, setTimeout(() => pending.delete(id), LATE_RESULT_WINDOW));
      }, QUEUED_DELAY));
    },
    settle(id, outcome) {
      if (!pending.has(id)) return;
      clearTimeout(pending.get(id));
      pending.delete(id);
      play(outcome);
    },
    clear() {
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
    },
  };
}
