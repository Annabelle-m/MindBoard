// Vidéos PeerTube (spec docs/specs/extraction.md, CA-11). La page elle-même ne contient presque aucun texte :
// la description et les sous-titres viennent de l'API publique du même site. Exécuté dans l'onglet de la vidéo.
const TIMEOUT_MS = 8_000;

export interface PeertubeVideo {
  title: string;
  content: string;
  transcript: boolean;
  image?: string;
}

/** Identifiant de la vidéo, ou null si l'adresse n'a pas la forme de celles de PeerTube. */
export function peertubeId(url: string): string | null {
  return /^\/(?:videos\/watch|w)\/([\w-]{8,64})\/?$/.exec(new URL(url).pathname)?.[1] ?? null;
}

/** Texte d'un fichier WebVTT : sans minutage, numéro ni balise. Les sous-titres automatiques répètent souvent la ligne d'avant. */
export function subtitleText(vtt: string): string {
  const lines: string[] = [];
  for (const block of vtt.replace(/\r/g, '').split(/\n{2,}/)) {
    const rows = block.split('\n');
    const timing = rows.findIndex((row) => row.includes('-->'));
    if (timing < 0) continue; // en-tête, note ou style
    for (const row of rows.slice(timing + 1)) {
      const text = row.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|nbsp);/g, (_, name: string) => ({ amp: '&', lt: '<', gt: '>', nbsp: ' ' })[name]!).trim();
      if (text && text !== lines.at(-1)) lines.push(text);
    }
  }
  return lines.join(' ');
}

export async function readPeertube(origin: string, id: string, get: typeof fetch = fetch): Promise<PeertubeVideo | null> {
  const ask = async (path: string): Promise<Response> => {
    const url = new URL(path, origin);
    if (url.origin !== origin) throw new Error('autre site');
    const response = await get(url.href, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  };
  try {
    const video = await (await ask(`/api/v1/videos/${id}`)).json();
    if (typeof video?.name !== 'string' || !video.name.trim()) return null;
    const text = await captions(ask, id, video.language?.id).catch(() => ''); // facultatifs
    return {
      title: video.name.trim(),
      content: [video.name.trim(), video.description, text && `Transcription de la vidéo :\n${text}`].filter((part) => typeof part === 'string' && part).join('\n\n'),
      transcript: text !== '',
      ...(typeof video.previewPath === 'string' && { image: new URL(video.previewPath, origin).href }),
    };
  } catch {
    return null;
  }
}

async function captions(ask: (path: string) => Promise<Response>, id: string, spoken: unknown): Promise<string> {
  const { data } = await (await ask(`/api/v1/videos/${id}/captions`)).json() as { data: { language: { id: string }; captionPath: string }[] };
  const best = data.find((c) => c.language.id === 'fr') ?? data.find((c) => c.language.id === spoken) ?? data[0];
  return best ? subtitleText(await (await ask(best.captionPath)).text()) : '';
}
