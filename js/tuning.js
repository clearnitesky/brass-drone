// Pitch, intervals and transposition helpers.

export const NOTE_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

// Intervals above (or below) the tonic. `semis` is the equal-tempered size,
// `ratio` the just-intonation frequency ratio.
export const INTERVALS = [
  { id: 'oct-down', name: 'Octave below', semis: -12, ratio: 1 / 2 },
  { id: 'unison', name: 'Tonic', semis: 0, ratio: 1 },
  { id: 'm3', name: 'Minor 3rd', semis: 3, ratio: 6 / 5 },
  { id: 'M3', name: 'Major 3rd', semis: 4, ratio: 5 / 4 },
  { id: 'P4', name: 'Perfect 4th', semis: 5, ratio: 4 / 3 },
  { id: 'P5', name: 'Perfect 5th', semis: 7, ratio: 3 / 2 },
  { id: 'M6', name: 'Major 6th', semis: 9, ratio: 5 / 3 },
  { id: 'oct', name: 'Octave', semis: 12, ratio: 2 },
  { id: 'oct-P5', name: 'Octave + 5th', semis: 19, ratio: 3 },
  { id: '2oct', name: 'Two octaves', semis: 24, ratio: 4 },
];

// Written pitch = concert pitch + offset (semitones).
export const TRANSPOSITIONS = [
  { id: 'C', name: 'Concert pitch', offset: 0 },
  { id: 'Bb', name: 'B♭ instrument (trumpet, clarinet)', offset: 2 },
  { id: 'F', name: 'F instrument (horn)', offset: 7 },
  { id: 'Eb', name: 'E♭ instrument (alto sax)', offset: 9 },
];

export function transposition(id) {
  return TRANSPOSITIONS.find((t) => t.id === id) ?? TRANSPOSITIONS[0];
}

export function midiToFreq(midi, a4 = 440) {
  return a4 * Math.pow(2, (midi - 69) / 12);
}

export function noteLabel(midi) {
  const pc = ((midi % 12) + 12) % 12;
  return `${NOTE_NAMES[pc]}${Math.floor(midi / 12) - 1}`;
}

export function interval(id) {
  return INTERVALS.find((i) => i.id === id) ?? INTERVALS[1];
}

export function intervalRatio(id, temperament) {
  const iv = interval(id);
  return temperament === 'just' ? iv.ratio : Math.pow(2, iv.semis / 12);
}

export function voiceFrequency(tonicMidi, a4, intervalId, temperament, cents = 0) {
  return midiToFreq(tonicMidi, a4) * intervalRatio(intervalId, temperament) * Math.pow(2, cents / 1200);
}
