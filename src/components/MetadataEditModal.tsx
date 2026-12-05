import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { DocCategory, DriveDocument } from '../types/edocs';

interface MetadataEditModalProps {
  doc: DriveDocument | null;
  onClose: () => void;
  onSave: (
    fileId: string,
    updates: {
      name: string;
      category: Exclude<DocCategory, 'Semua'>;
      description: string;
      customTag: string;
    }
  ) => Promise<void>;
}

const CATEGORIES: Array<Exclude<DocCategory, 'Semua'>> = [
  'Dokumen',
  'Spreadsheet',
  'Presentasi',
  'PDF',
  'Media',
  'Arsip',
  'Lainnya',
];

export const MetadataEditModal: React.FC<MetadataEditModalProps> = ({ doc, onClose, onSave }) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Exclude<DocCategory, 'Semua'>>('Dokumen');
  const [customTag, setCustomTag] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (doc) {
      setName(doc.name);
      setCategory(doc.category);
      setCustomTag(doc.customTag || '');
      setDescription(doc.description || '');
      setError(null);
    }
  }, [doc]);

  if (!doc) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Nama file tidak boleh kosong');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(doc.id, {
        name: name.trim(),
        category,
        customTag: customTag.trim(),
        description: description.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui metadata');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="meta-modal-title"
    >
      <div className="w-full max-w-md rounded-[24px] bg-white dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/[0.12] p-6 shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-black/[0.07] dark:border-white/[0.08]">
          <div>
            <h2 id="meta-modal-title" className="font-display font-bold text-lg">
              Edit Metadata Dokumen
            </h2>
            <p className="text-xs text-[#6E6E73] dark:text-[#98989D] mt-0.5">
              Perubahan langsung disinkronkan ke properti file Google Drive
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal edit metadata"
            className="w-9 h-9 rounded-full bg-[#F2F2F7] dark:bg-[#2C2C2E] flex items-center justify-center text-[#6E6E73] hover:text-[#1C1C1E] dark:hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5 text-[#3A3A3C] dark:text-[#AEAEB2]">
              Nama File
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5 text-[#3A3A3C] dark:text-[#AEAEB2]">
                Kategori
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Exclude<DocCategory, 'Semua'>)}
                className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5 text-[#3A3A3C] dark:text-[#AEAEB2]">
                Tag Metadata
              </label>
              <input
                type="text"
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                placeholder="Opsional"
                className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5 text-[#3A3A3C] dark:text-[#AEAEB2]">
              Deskripsi
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full p-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
            />
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[#FF3B30]/10 border border-[#FF3B30]/25 text-xs text-[#D70015] dark:text-[#FF6961]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] text-sm font-medium hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] transition-colors whitespace-nowrap shrink-0"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-display font-semibold text-sm transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
