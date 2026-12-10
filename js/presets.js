// Your saved Sounds, kept in localStorage.
const KEY = 'brassDrone.sounds.v2';

export function loadUserSounds() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

export function saveUserSound(name, sound) {
  const all = loadUserSounds();
  all[name] = sound;
  localStorage.setItem(KEY, JSON.stringify(all));
}

export function deleteUserSound(name) {
  const all = loadUserSounds();
  delete all[name];
  localStorage.setItem(KEY, JSON.stringify(all));
}

export function hasUserSoundStore() {
  return localStorage.getItem(KEY) != null;
}
