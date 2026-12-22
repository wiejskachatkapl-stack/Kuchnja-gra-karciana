'use strict';

const $ = id => document.getElementById(id);
const base = 'kuchnja:' + new URL('.', location.href).pathname + ':';
const roomsKey = base + 'rooms-v1';
const nickKey = base + 'nickname';
const sessionKey = base + 'player-session';
const nickInput = $('nick');
const codeInput = $('code');
const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let session = null;
let installPrompt = null;
let installBusy = false;
let isAppleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function feedback(id, message = '', error = false) {
  const box = $(id);
  box.textContent = message;
  box.classList.toggle('error', error);
  box.hidden = !message;
}
function readRooms() {
  const raw = localStorage.getItem(roomsKey);
  const parsed = raw ? JSON.parse(raw) : {};
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Dane pokojów nie są prawidłowe.');
  return parsed;
}
function writeRooms(rooms) {
  localStorage.setItem(roomsKey, JSON.stringify(rooms));
}
function randomString(length) {
  const values = new Uint32Array(length);
  crypto.getRandomValues(values);
  return Array.from(values, v => chars[v % chars.length]).join('');
}
function playerId() {
  let id = sessionStorage.getItem(base + 'player-id');
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : randomString(24);
    sessionStorage.setItem(base + 'player-id', id);
  }
  return id;
}
function persistSession(value) {
  session = value;
  if (value) {
    sessionStorage.setItem(sessionKey, JSON.stringify(value));
    localStorage.setItem(nickKey, value.nick);
  } else {
    sessionStorage.removeItem(sessionKey);
  }
}
function showLobby(message = '', error = false) {
  $('roomScreen').hidden = true;
  $('lobby').hidden = false;
  feedback('loginStatus', message, error);
}
function showRoom(room) {
  if (!session) return;
  $('lobby').hidden = true;
  $('roomScreen').hidden = false;
  $('playerNick').textContent = session.nick;
  $('roomCode').textContent = session.code;
  $('playerCount').textContent = String(room.players.length);
  const list = $('players');
  list.replaceChildren();
  room.players.forEach(p => {
    const row = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = p.nick;
    row.append(name);
    const labels = [];
    if (p.id === room.host) labels.push('Gospodarz');
    if (p.id === session.id) labels.push('Ty');
    if (labels.length) {
      const tag = document.createElement('span');
      tag.className = 'player-tag';
      tag.textContent = labels.join(' · ');
      row.append(tag);
    }
    list.append(row);
  });
}
function refreshRoom() {
  if (!session) return;
  try {
    const room = readRooms()[session.code];
    if (!room || !Array.isArray(room.players) || !room.players.some(p => p.id === session.id)) {
      persistSession(null);
      showLobby('Ten pokój nie jest już dostępny.', true);
      return;
    }
    showRoom(room);
  } catch {
    feedback('roomStatus', 'Nie udało się odczytać pokoju. Sprawdź ustawienia pamięci przeglądarki.', true);
  }
}
function validNick() {
  const nick = nickInput.value.trim();
  if (!nick || nick.length > 24) {
    feedback('loginStatus', 'Wpisz nick gracza (maksymalnie 24 znaki).', true);
    nickInput.focus();
    return null;
  }
  return nick;
}
function storageError() {
  feedback('loginStatus', 'Nie udało się zapisać danych. Sprawdź, czy przeglądarka zezwala na pamięć lokalną.', true);
}
function createRoom() {
  const nick = validNick();
  if (!nick) return;
  try {
    const rooms = readRooms();
    let code;
    do { code = randomString(5); } while (Object.hasOwn(rooms, code));
    const id = playerId();
    const room = {code, host:id, createdAt:Date.now(), players:[{id,nick}]};
    rooms[code] = room;
    writeRooms(rooms);
    persistSession({code,id,nick});
    showRoom(room);
    feedback('roomStatus');
  } catch { storageError(); }
}
function joinRoom() {
  const nick = validNick();
  if (!nick) return;
  const code = codeInput.value.trim().toUpperCase();
  if (!/^[A-Z0-9]{5}$/.test(code)) {
    feedback('loginStatus','Wpisz pięcioznakowy kod pokoju.',true);
    codeInput.focus();
    return;
  }
  try {
    const rooms = readRooms();
    const room = Object.hasOwn(rooms,code) ? rooms[code] : null;
    if (!room || !Array.isArray(room.players)) {
      feedback('loginStatus','Nie znaleziono pokoju w tej przeglądarce. Sprawdź kod.',true);
      codeInput.focus();
      return;
    }
    const id = playerId();
    if (room.players.some(p => p.id !== id && p.nick.toLowerCase() === nick.toLowerCase())) {
      feedback('loginStatus','Ten nick jest już zajęty w tym pokoju.',true);
      nickInput.focus();
      return;
    }
    const old = room.players.find(p => p.id === id);
    if (old) old.nick = nick;
    else room.players.push({id,nick});
    writeRooms(rooms);
    persistSession({code,id,nick});
    showRoom(room);
    feedback('roomStatus');
  } catch { storageError(); }
}
function leaveRoom() {
  if (!session) { showLobby(); return; }
  try {
    const rooms = readRooms();
    const room = rooms[session.code];
    if (room && Array.isArray(room.players)) {
      room.players = room.players.filter(p => p.id !== session.id);
      if (!room.players.length) delete rooms[session.code];
      else if (room.host === session.id) room.host = room.players[0].id;
      writeRooms(rooms);
    }
    persistSession(null);
    showLobby();
    codeInput.value = '';
  } catch {
    feedback('roomStatus','Nie udało się opuścić pokoju. Spróbuj ponownie.',true);
  }
}
$('roomForm').addEventListener('submit', event => { event.preventDefault(); createRoom(); });
$('join').addEventListener('click', joinRoom);
codeInput.addEventListener('input', () => {
  codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0,5);
});
codeInput.addEventListener('keydown', event => {
  if (event.key === 'Enter') { event.preventDefault(); joinRoom(); }
});
$('leave').addEventListener('click',leaveRoom);
$('copyCode').addEventListener('click',async () => {
  if (!session) return;
  try {
    if (!navigator.clipboard) throw new Error();
    await navigator.clipboard.writeText(session.code);
    feedback('roomStatus','Skopiowano kod pokoju.');
  } catch {
    feedback('roomStatus','Kod pokoju: ' + session.code + ' (skopiuj ręcznie).');
  }
});
window.addEventListener('storage', event => {
  if (event.key === roomsKey || event.key === null) refreshRoom();
});
window.addEventListener('pageshow',refreshRoom);
document.addEventListener('visibilitychange',() => {
  if (document.visibilityState === 'visible') refreshRoom();
});
const fullButtons = document.querySelectorAll('.fullscreen');
function updateFullscreen() {
  const available = !!document.documentElement.requestFullscreen && document.fullscreenEnabled !== false;
  fullButtons.forEach(button => {
    button.hidden = !available;
    const label = document.fullscreenElement ? 'Wyłącz pełny ekran' : 'Włącz pełny ekran';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed',String(!!document.fullscreenElement));
  });
}
fullButtons.forEach(button => button.addEventListener('click',async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    feedback(session ? 'roomStatus' : 'loginStatus','Pełny ekran nie jest dostępny na tym urządzeniu.',true);
  }
}));
document.addEventListener('fullscreenchange',updateFullscreen);
updateFullscreen();
function standalone() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}
function showInstall() {
  $('install').hidden = standalone() || (!installPrompt && !isAppleMobile);
}
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  showInstall();
});
window.addEventListener('appinstalled',() => {
  installPrompt = null;
  showInstall();
});
$('install').addEventListener('click',async () => {
  if (installBusy) return;
  if (installPrompt) {
    installBusy = true;
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } catch { feedback('loginStatus','Nie udało się rozpocząć instalacji.',true); }
    finally { installPrompt = null; installBusy = false; showInstall(); }
  } else if (isAppleMobile) {
    feedback('loginStatus','W Safari wybierz Udostępnij, a następnie „Do ekranu początkowego”.');
  }
});
showInstall();
try {
  nickInput.value = localStorage.getItem(nickKey) || '';
  const saved = sessionStorage.getItem(sessionKey);
  if (saved) {
    session = JSON.parse(saved);
    const room = readRooms()[session.code];
    if (room && room.players.some(p => p.id === session.id)) {
      nickInput.value = session.nick;
      showRoom(room);
    } else { persistSession(null); showLobby(); }
  }
} catch {
  session = null;
  showLobby('Pamięć przeglądarki może być niedostępna. Wprowadź swój nick.',true);
}
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(error => console.warn('KuchnJA PWA:',error));
}
