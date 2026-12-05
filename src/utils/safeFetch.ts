export async function parseJsonSafe<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!text) {
    return {} as T;
  }
  const trimmed = text.trimStart();
  if (trimmed.startsWith('<')) {
    throw new Error(
      `Server atau Apps Script mengembalikan halaman HTML (HTTP ${res.status}) bukan JSON. Pastikan URL Apps Script berakhiran /exec dengan akses "Anyone".`
    );
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    const snippet = trimmed.slice(0, 90).replace(/\s+/g, ' ');
    throw new Error(`Respons server bukan JSON valid (HTTP ${res.status}): ${snippet}`);
  }
}
