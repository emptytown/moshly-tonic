/** Hands a recording or file kept on this device to the person: the system share sheet, or a plain download where there is none. */

export type ShareOutcome = 'shared' | 'cancelled' | 'downloaded';
type ShareApi = Pick<Navigator, 'share' | 'canShare'>;

/** The audio byte for byte, under its own name. The codec is dropped from the type: share sheets match on the plain MIME type. */
export function shareableFile(audio: Blob, name: string): File {
  return new File([audio], name, { type: audio.type.split(';')[0].trim() || 'application/octet-stream' });
}

export function download(file: File): void {
  const url = URL.createObjectURL(file), a = document.createElement('a');
  a.href = url; a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000); // Safari reads the blob after the click returns
}

/**
 * Call it straight from the tap, with the audio already in hand: Safari only opens the share sheet while the tap is fresh.
 * Closing the sheet is a choice, not an error; a browser or frame that refuses to share files gets the download instead.
 */
export async function shareAudio(audio: Blob, name: string, nav: Partial<ShareApi> = navigator, save: (f: File) => void = download): Promise<ShareOutcome> {
  const file = shareableFile(audio, name);
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file] }); return 'shared'; }
    catch (e) { if ((e as { name?: string } | null)?.name === 'AbortError') return 'cancelled'; }
  }
  save(file);
  return 'downloaded';
}
