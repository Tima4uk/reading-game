// Единый контекст активного игрока для всех модулей

export function normalizePlayerId(id) {
  return id === 'player2' ? 'player2' : 'player1';
}

export function getActivePlayerId() {
  try {
    if (typeof localStorage === 'undefined') return 'player1';
    return normalizePlayerId(localStorage.getItem('reading_game_active_player'));
  } catch (_) {
    return 'player1';
  }
}

export function setActivePlayerId(id) {
  const pid = normalizePlayerId(id);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('reading_game_active_player', pid);
    }
  } catch (_) {}
  return pid;
}
