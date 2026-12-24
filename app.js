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
  KuchnJAGameUI.stop();
  $('roomScreen').hidden = true;
  $('lobby').hidden = false;
  feedback('loginStatus', message, error);
}
const MIN_PLAYERS = 3;
const MAX_PLAYERS = 6;

function normalizeRoom(room) {
  if (!room || !Array.isArray(room.players)) return null;
  if (!room.players.some(p => p.id === room.host)) room.host = room.players[0]?.id || null;
  const oldSeats = Array.isArray(room.seats) ? room.seats : [];
  const used = new Set();
  room.seats = Array.from({length:MAX_PLAYERS}, (_, i) => {
    const seat = oldSeats[i];
    if (!seat || !seat.id || used.has(seat.id)) return null;
    if (seat.bot === true) {
      used.add(seat.id);
      return {id:seat.id,nick:String(seat.nick || 'Komputer'),bot:true};
    }
    const p = room.players.find(player => player.id === seat.id);
    if (!p) return null;
    used.add(p.id);
    return {id:p.id,nick:p.nick,bot:false};
  });
  const count = room.seats.filter(Boolean).length;
  room.mode = room.mode==='master'?'master':'classic';
  room.started = !!room.started && count >= MIN_PLAYERS && room.seats.some(seat => seat && !seat.bot) && (room.game?.version===4 || (room.game?.version===5&&room.game.mode==='master'));
  if (room.started) {
    const ids = new Set(room.seats.filter(Boolean).map(seat=>seat.id));
    if (!Array.isArray(room.game.players) || room.game.players.length !== count || !room.game.players.every(p=>ids.has(p.id))) room.started=false;
  }
  if (room.started)room.mode=room.game.mode==='master'?'master':'classic';
  if (!room.started) { delete room.game; delete room.startedAt; }
  return room;
}
function playerSeat(room) {
  return room.seats.findIndex(seat => seat?.id === session?.id && !seat.bot);
}
function showRoom(rawRoom) {
  if (!session) return;
  const room = normalizeRoom(rawRoom);
  if (!room) return;
  if (room.started && room.game) {
    $('lobby').hidden=true; $('roomScreen').hidden=true;
    KuchnJAGameUI.render(room,session);return;
  }
  KuchnJAGameUI.stop();
  const count = room.seats.filter(Boolean).length;
  const mine = playerSeat(room);
  const isHost = session.id === room.host;
  const bots = room.seats.filter(seat => seat?.bot).length;
  const humans = count - bots;
  $('lobby').hidden = true;
  $('roomScreen').hidden = false;
  $('playerNick').textContent = session.nick;
  $('roomCode').textContent = session.code;
  $('playerCount').textContent = String(count);
  $('roomTitle').textContent = room.started ? 'Gra rozpoczęta' : 'Poczekalnia';
  $('modeClassic').setAttribute('aria-pressed',String(room.mode==='classic'));
  $('modeMaster').setAttribute('aria-pressed',String(room.mode==='master'));
  $('modeClassic').disabled=!isHost;
  $('modeMaster').disabled=!isHost;
  $('modeSummary').textContent=room.mode==='master'?'Tajemniczy koszyk · Danie dnia · Wielki finał':'Wygrywa pierwszy kucharz, który ugotuje dwa dania.';


  const list = $('seats');
  list.replaceChildren();
  room.seats.forEach((seat,index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'seat';
    const self = seat && !seat.bot && seat.id === session.id;
    const state = !seat ? 'empty' : self ? 'self' : seat.bot ? 'bot' : 'human';
    button.dataset.state = state;
    button.disabled = !!seat || mine >= 0 || room.started;
    button.setAttribute('aria-label', seat ? 'Fartuch ' + (index + 1) + ': ' + seat.nick : 'Wolny fartuch ' + (index + 1) + ' — dołącz do gry');
    const img = document.createElement('img');
    img.src = './assets/fartuch.png';
    img.alt = '';
    img.draggable = false;
    const label = document.createElement('span');
    label.className = 'seat-label';
    label.textContent = seat ? seat.nick : 'WOLNE';
    if (seat) {
      button.title = seat.nick;
      label.dataset.long = String(seat.nick.length > 12);
    }
    button.append(img,label);
    if (seat) {
      const tagText = [self ? 'Ty' : '', !seat.bot && seat.id === room.host ? 'Gospodarz' : ''].filter(Boolean).join(' · ');
      if (tagText) {
        const tag = document.createElement('span');
        tag.className = 'seat-tag';
        tag.textContent = tagText;
        button.append(tag);
      }
    }
    if (!button.disabled) button.addEventListener('click', () => withRoomLock(() => joinGame(index)));
    list.append(button);
  });
  $('waitingActions').hidden = room.started;
  $('joinGame').hidden = mine >= 0 || room.started;
  $('joinGame').disabled = count >= MAX_PLAYERS || room.started;
  $('leaveGame').hidden = mine < 0 || room.started;
  $('botActions').hidden = !isHost || room.started;
  $('addBot').disabled = count >= MAX_PLAYERS || humans === 0;
  $('removeBot').disabled = bots === 0;
  $('startGame').hidden = room.started || !isHost || count < MIN_PLAYERS || count > MAX_PLAYERS || humans === 0;
  $('backToWaiting').hidden = !room.started || !isHost;
  let message;
  if (room.started) {
    message = 'Rozgrywka została rozpoczęta.';
  } else if (count < MIN_PLAYERS) {
    const needed = MIN_PLAYERS - count;
    message = mine < 0 ? 'Wybierz wolny fartuch lub dołącz do gry. Minimum 3 graczy.' :
      'Do rozpoczęcia gry brakuje ' + needed + (needed === 1 ? ' gracza.' : ' graczy.');
  } else if (mine < 0 && count < MAX_PLAYERS) {
    message = 'Możesz jeszcze dołączyć do gry.';
  } else if (mine < 0 && count === MAX_PLAYERS) {
    message = 'Wszystkie miejsca są zajęte.';
  } else {
    message = isHost ? 'Możesz rozpocząć grę.' : 'Oczekiwanie na rozpoczęcie gry przez gospodarza.';
  }
  $('roomMessage').textContent = message;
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
function withRoomLock(task) {
  // Gdy Web Locks są dostępne, operacje modyfikujące pokoje są serializowane także pomiędzy kartami.
  if (navigator.locks?.request) {
    return navigator.locks.request(roomsKey, task).catch(() => {
      feedback(session ? 'roomStatus' : 'loginStatus','Nie udało się zapisać zmiany. Spróbuj ponownie.',true);
    });
  }
  return task();
}
function createRoom() {
  const nick = validNick();
  if (!nick) return;
  try {
    const rooms = readRooms();
    let code;
    do { code = randomString(5); } while (Object.hasOwn(rooms, code));
    const id = playerId();
    const room = {code,host:id,createdAt:Date.now(),players:[{id,nick}],seats:Array(MAX_PLAYERS).fill(null),mode:'classic',started:false};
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
    const room = normalizeRoom(Object.hasOwn(rooms,code) ? rooms[code] : null);
    if (!room) {
      feedback('loginStatus','Nie znaleziono pokoju w tej przeglądarce. Sprawdź kod.',true);
      codeInput.focus();
      return;
    }
    const id = playerId();
    const old = room.players.find(p => p.id === id);
    if (room.started && !old) {
      feedback('loginStatus','Gra w tym pokoju już się rozpoczęła.',true);
      return;
    }
    if (!old && room.players.length >= MAX_PLAYERS) {
      feedback('loginStatus','W tym pokoju jest już sześciu graczy.',true);
      return;
    }
    if (room.players.some(p => p.id !== id && p.nick.toLowerCase() === nick.toLowerCase()) ||
        room.seats.some(seat => seat?.bot && seat.nick.toLowerCase() === nick.toLowerCase())) {
      feedback('loginStatus','Ten nick jest już zajęty w tym pokoju.',true);
      nickInput.focus();
      return;
    }
    if (old) old.nick = nick;
    else room.players.push({id,nick});
    normalizeRoom(room);
    writeRooms(rooms);
    persistSession({code,id,nick});
    showRoom(room);
    feedback('roomStatus');
  } catch { storageError(); }
}
function roomChange(action) {
  if (!session) return;
  try {
    const rooms = readRooms();
    const room = normalizeRoom(rooms[session.code]);
    if (!room || !room.players.some(p => p.id === session.id)) {
      persistSession(null);
      showLobby('Ten pokój nie jest już dostępny.',true);
      return;
    }
    const message = action(room);
    if (message) {
      showRoom(room);
      feedback('roomStatus',message,true);
      return;
    }
    writeRooms(rooms);
    showRoom(room);
    feedback('roomStatus');
  } catch {
    feedback('roomStatus','Nie udało się zapisać zmiany. Spróbuj ponownie.',true);
  }
}
function joinGame(index = null) {
  roomChange(room => {
    if (room.started) return 'Gra została już rozpoczęta.';
    if (playerSeat(room) >= 0) return 'Masz już swój fartuch.';
    const target = index === null ? room.seats.findIndex(seat => !seat) : index;
    if (target < 0 || target >= MAX_PLAYERS || room.seats[target]) return 'To miejsce jest już zajęte.';
    const player = room.players.find(p => p.id === session.id);
    room.seats[target] = {id:player.id,nick:player.nick,bot:false};
  });
}
function leaveGame() {
  roomChange(room => {
    if (room.started) return 'Gra została już rozpoczęta.';
    const index = playerSeat(room);
    if (index >= 0) room.seats[index] = null;
    // Nie zostawiamy samych komputerów bez żadnego uczestnika.
    if (!room.seats.some(seat => seat && !seat.bot)) room.seats = Array(MAX_PLAYERS).fill(null);
  });
}
function addComputer() {
  roomChange(room => {
    if (room.host !== session.id || room.started) return 'Tylko gospodarz może dodać komputer w poczekalni.';
    if (!room.seats.some(seat => seat && !seat.bot)) return 'Najpierw do gry musi dołączyć gracz.';
    const index = room.seats.findIndex(seat => !seat);
    if (index < 0) return 'Wszystkie miejsca są zajęte.';
    const names = new Set([...room.players.map(p => p.nick.toLowerCase()),...room.seats.filter(Boolean).map(seat => seat.nick.toLowerCase())]);
    let n=1;
    while (names.has(('Komputer '+n).toLowerCase())) n++;
    room.seats[index] = {id:'bot-'+randomString(16),nick:'Komputer '+n,bot:true};
  });
}
function removeComputer() {
  roomChange(room => {
    if (room.host !== session.id || room.started) return 'Tylko gospodarz może usunąć komputer w poczekalni.';
    for (let i=MAX_PLAYERS-1;i>=0;i--) {
      if (room.seats[i]?.bot) {
        room.seats[i]=null;
        return;
      }
    }
    return 'Brak komputerów w grze.';
  });
}
function setGameMode(mode) {
  roomChange(room=>{
    if(room.host!==session.id||room.started)return 'Tylko gospodarz może wybrać tryb w poczekalni.';
    if(!['classic','master'].includes(mode))return 'Nieprawidłowy tryb gry.';
    room.mode=mode;
  });
}
function startGame() {
  roomChange(room => {
    if (room.host !== session.id) return 'Tylko gospodarz może rozpocząć grę.';
    if (room.started) return 'Gra została już rozpoczęta.';
    const count = room.seats.filter(Boolean).length;
    if (count < MIN_PLAYERS || count > MAX_PLAYERS) return 'Rozgrywka wymaga 3–6 graczy.';
    if (!room.seats.some(seat => seat && !seat.bot)) return 'Do gry musi dołączyć co najmniej jeden gracz.';
    room.game = KuchnJAGame.newGame(room.seats.filter(Boolean),room.mode);
    room.started = true;
    room.startedAt = Date.now();
  });
}
function backToWaiting() {
  roomChange(room => {
    if (room.host !== session.id) return 'Tylko gospodarz może wrócić do poczekalni.';
    room.started = false;
    delete room.game;
    delete room.startedAt;
  });
}
function leaveRoom() {
  if (!session) { showLobby(); return; }
  try {
    const rooms = readRooms();
    const room = normalizeRoom(rooms[session.code]);
    if (room) {
      const index = playerSeat(room);
      if (index >= 0) {
        room.seats[index] = null;
        room.started = false;
        delete room.game;
        delete room.startedAt;
      }
      room.players = room.players.filter(p => p.id !== session.id);
      if (!room.players.length) delete rooms[session.code];
      else {
        if (room.host === session.id) room.host = room.players[0].id;
        if (!room.seats.some(seat => seat && !seat.bot)) room.seats = Array(MAX_PLAYERS).fill(null);
      }
      writeRooms(rooms);
    }
    persistSession(null);
    showLobby();
    codeInput.value = '';
  } catch {
    feedback('roomStatus','Nie udało się opuścić pokoju. Spróbuj ponownie.',true);
  }
}
$('roomForm').addEventListener('submit', event => { event.preventDefault(); withRoomLock(createRoom); });
$('join').addEventListener('click', () => withRoomLock(joinRoom));
codeInput.addEventListener('input', () => {
  codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0,5);
});
codeInput.addEventListener('keydown', event => {
  if (event.key === 'Enter') { event.preventDefault(); withRoomLock(joinRoom); }
});
$('leave').addEventListener('click', () => withRoomLock(leaveRoom));
$('joinGame').addEventListener('click', () => withRoomLock(() => joinGame()));
$('leaveGame').addEventListener('click', () => withRoomLock(leaveGame));
$('addBot').addEventListener('click', () => withRoomLock(addComputer));
$('removeBot').addEventListener('click', () => withRoomLock(removeComputer));
$('modeClassic').addEventListener('click',()=>withRoomLock(()=>setGameMode('classic')));
$('modeMaster').addEventListener('click',()=>withRoomLock(()=>setGameMode('master')));
$('startGame').addEventListener('click', () => withRoomLock(startGame));
$('backToWaiting').addEventListener('click', () => withRoomLock(backToWaiting));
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
KuchnJAGameUI.bind();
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
