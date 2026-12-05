export async function parseJsonSafe<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!text) {
    return {} as T;
  }
  const trimmed = text.trimStart();
  if (trimmed.startsWith('<')) {
    throw new Error(
      'Server atau Apps Script mengembalikan halaman HTML bukan JSON. Pastikan URL Web App Apps Script berakhiran /exec dan akses deployment diatur ke "Anyone" (Siapa saja).'
    );
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('Respons dari server bukan format JSON yang valid.');
  }
}
