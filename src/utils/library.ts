import type { Track } from '../types/audio';

export interface AlbumSummary {
  key: string;
  name: string;
  artist: string;
  coverDataUrl?: string;
  tracks: Track[];
  totalDuration: number;
  formats: string[];
  totalPlays: number;
}

export interface ArtistSummary {
  name: string;
  coverDataUrl?: string;
  tracks: Track[];
  albums: AlbumSummary[];
  totalDuration: number;
  totalPlays: number;
}

export function getAlbumKey(album: string, artist: string): string {
  return `${album.trim().toLowerCase()}::${artist.trim().toLowerCase()}`;
}

export function buildAlbums(tracks: Track[]): AlbumSummary[] {
  const map = new Map<string, AlbumSummary>();

  for (const t of tracks) {
    const albumName = t.album || 'Bibliothèque locale';
    const artistName = t.artist || 'Artiste inconnu';
    const key = getAlbumKey(albumName, artistName);
    let entry = map.get(key);
    if (!entry) {
      entry = {
        key,
        name: albumName,
        artist: artistName,
        coverDataUrl: t.coverDataUrl,
        tracks: [],
        totalDuration: 0,
        formats: [],
        totalPlays: 0,
      };
      map.set(key, entry);
    }
    entry.tracks.push(t);
    entry.totalDuration += t.duration || 0;
    entry.totalPlays += t.playCount || 0;
    if (!entry.coverDataUrl && t.coverDataUrl) entry.coverDataUrl = t.coverDataUrl;
    if (!entry.formats.includes(t.format)) entry.formats.push(t.format);
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.totalPlays !== a.totalPlays) return b.totalPlays - a.totalPlays;
    return b.tracks.length - a.tracks.length || a.name.localeCompare(b.name);
  });
}

export function buildArtists(tracks: Track[]): ArtistSummary[] {
  const albums = buildAlbums(tracks);
  const map = new Map<string, ArtistSummary>();

  for (const t of tracks) {
    const name = (t.artist || 'Artiste inconnu').trim() || 'Artiste inconnu';
    const key = name.toLowerCase();
    let entry = map.get(key);
    if (!entry) {
      entry = {
        name,
        coverDataUrl: t.coverDataUrl,
        tracks: [],
        albums: [],
        totalDuration: 0,
        totalPlays: 0,
      };
      map.set(key, entry);
    }
    entry.tracks.push(t);
    entry.totalDuration += t.duration || 0;
    entry.totalPlays += t.playCount || 0;
    if (!entry.coverDataUrl && t.coverDataUrl) entry.coverDataUrl = t.coverDataUrl;
  }

  for (const alb of albums) {
    const key = (alb.artist || 'Artiste inconnu').trim().toLowerCase();
    const artist = map.get(key);
    if (artist) artist.albums.push(alb);
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.totalPlays !== a.totalPlays) return b.totalPlays - a.totalPlays;
    return b.tracks.length - a.tracks.length || a.name.localeCompare(b.name);
  });
}

export function getTimeGreeting(): { greeting: string; contextHint: string; suggestedModeId: string } {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) {
    return {
      greeting: 'Bonjour',
      contextHint: 'Démarre ta session avec clarté et précision.',
      suggestedModeId: 'studio-flat',
    };
  }
  if (hour >= 12 && hour < 18) {
    return {
      greeting: 'Bon après-midi',
      contextHint: 'Un rythme équilibré pour rester concentré.',
      suggestedModeId: 'next-room-lofi',
    };
  }
  if (hour >= 18 && hour < 22) {
    return {
      greeting: 'Bonsoir',
      contextHint: 'Profite d’une scène sonore ample et chaleureuse.',
      suggestedModeId: 'spatial-8d',
    };
  }
  return {
    greeting: 'Bonne nuit',
    contextHint: 'Écoute nocturne apaisée à dynamique lissée.',
    suggestedModeId: 'focus-night',
  };
}

export function formatListenTime(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  if (sec < 60) return `${sec} s`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs} h ${String(remMins).padStart(2, '0')} min`;
}
