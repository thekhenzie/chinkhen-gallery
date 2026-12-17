// Local test mode only (?emulator on localhost): pretends to upload originals to Drive.
// ?fail=name.jpg makes that file fail, to try the retry/skip screens.
export async function fakeUploadOriginal(file, { onProgress } = {}) {
  const failName = new URLSearchParams(location.search).get('fail');
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    await new Promise((r) => setTimeout(r, 120));
    onProgress?.(Math.round((file.size * i) / steps), file.size);
    if (failName && file.name === failName && i === 6) throw new Error('simulated network error');
  }
  const id = 'dev-' + Math.random().toString(36).slice(2).padEnd(10, '0');
  return { provider: 'drive', fileId: id, url: `https://drive.google.com/file/d/${id}/view` };
}
