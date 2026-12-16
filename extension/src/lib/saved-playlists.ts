// Playlists enregistrées (whiteboard CA-19), dans le navigateur : un nom et des identifiants de cartes, dans l'ordre.
const KEY = 'playlists';

export interface SavedPlaylist {
  name: string;
  cardIds: number[];
}

export async function loadPlaylists(): Promise<SavedPlaylist[]> {
  return ((await chrome.storage.local.get(KEY))[KEY] as SavedPlaylist[] | undefined) ?? [];
}

/** Une playlist du même nom est remplacée. */
export async function savePlaylist(playlist: SavedPlaylist): Promise<void> {
  const others = (await loadPlaylists()).filter((p) => p.name !== playlist.name);
  await chrome.storage.local.set({ [KEY]: [...others, playlist] });
}

export async function deletePlaylist(name: string): Promise<void> {
  await chrome.storage.local.set({ [KEY]: (await loadPlaylists()).filter((p) => p.name !== name) });
}
