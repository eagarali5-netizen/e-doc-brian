import React, { useRef, useState } from 'react';
import { UploadCloud, X, FileCheck2 } from 'lucide-react';
import type { DocCategory } from '../types/edocs';

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUpload: (payload: {
    file: File;
    category: Exclude<DocCategory, 'Semua'>;
    description: string;
    customTag: string;
  }) => Promise<void>;
  allowedCategories: DocCategory[];
}

const UPLOAD_CATEGORIES: Array<Exclude<DocCategory, 'Semua'>> = [
  'Dokumen',
  'Spreadsheet',
  'Presentasi',
  'PDF',
  'Media',
  'Arsip',
  'Lainnya',
];

export const UploadModal: React.FC<UploadModalProps> = ({
  isOpen,
  onClose,
  onUpload,
  allowedCategories,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [category, setCategory] = useState<Exclude<DocCategory, 'Semua'>>('Dokumen');
  const [description, setDescription] = useState('');
  const [customTag, setCustomTag] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const availableCategories = allowedCategories.includes('Semua')
    ? UPLOAD_CATEGORIES
    : UPLOAD_CATEGORIES.filter((c) => allowedCategories.includes(c));

  const handleFileSelect = (file: File | undefined) => {
    if (!file) return;
    setSelectedFile(file);
    setError(null);
    // Smart auto-category guess
    const m = file.type.toLowerCase();
    if (m === 'application/pdf') setCategory('PDF');
    else if (m.includes('sheet') || m.includes('excel') || m.includes('csv')) setCategory('Spreadsheet');
    else if (m.includes('presentation') || m.includes('powerpoint')) setCategory('Presentasi');
    else if (m.startsWith('image/') || m.startsWith('video/') || m.startsWith('audio/')) setCategory('Media');
    else if (m.includes('zip') || m.includes('rar')) setCategory('Arsip');
    else setCategory('Dokumen');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Pilih file terlebih dahulu sebelum mengunggah');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      await onUpload({
        file: selectedFile,
        category,
        description: description.trim(),
        customTag: customTag.trim(),
      });
      setSelectedFile(null);
      setDescription('');
      setCustomTag('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah file');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="w-full max-w-lg rounded-[24px] bg-white dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/[0.12] p-6 shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-black/[0.07] dark:border-white/[0.08]">
          <div>
            <h2 id="upload-modal-title" className="font-display font-bold text-lg">
              Unggah File ke Google Drive
            </h2>
            <p className="text-xs text-[#6E6E73] dark:text-[#98989D] mt-0.5">
              File disimpan langsung ke Drive Anda beserta metadata kategori E-Docs
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal unggah"
            className="w-9 h-9 rounded-full bg-[#F2F2F7] dark:bg-[#2C2C2E] flex items-center justify-center text-[#6E6E73] hover:text-[#1C1C1E] dark:hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFileSelect(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-[18px] border border-dashed p-6 text-center transition-colors ${
              isDragging
                ? 'border-[#007AFF] bg-[#007AFF]/5'
                : 'border-black/20 dark:border-white/20 bg-[#F2F2F7]/60 dark:bg-[#2C2C2E]/50 hover:border-[#007AFF]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => handleFileSelect(e.target.files?.[0])}
            />
            {selectedFile ? (
              <div className="flex flex-col items-center gap-2">
                <FileCheck2 className="w-8 h-8 text-[#34C759]" />
                <div className="font-display font-semibold text-sm truncate max-w-full">
                  {selectedFile.name}
                </div>
                <div className="text-xs font-mono tabular-nums text-[#6E6E73] dark:text-[#98989D]">
                  {(selectedFile.size / 1024).toFixed(1)} KB · Klik untuk ganti file
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <UploadCloud className="w-8 h-8 text-[#007AFF]" />
                <div className="font-display font-semibold text-sm">
                  Tarik & letakkan file di sini, atau klik untuk memilih
                </div>
                <div className="text-xs text-[#6E6E73] dark:text-[#98989D]">
                  Mendukung PDF, Dokumen, Spreadsheet, Presentasi, Gambar, dan Arsip
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium mb-1.5 text-[#3A3A3C] dark:text-[#AEAEB2]">
                Kategori Dokumen
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Exclude<DocCategory, 'Semua'>)}
                className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
              >
                {(availableCategories.length > 0 ? availableCategories : UPLOAD_CATEGORIES).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5 text-[#3A3A3C] dark:text-[#AEAEB2]">
                Label / Kata Kunci Tag
              </label>
              <input
                type="text"
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                placeholder="Misal: Kontrak Q4, Pajak"
                className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5 text-[#3A3A3C] dark:text-[#AEAEB2]">
              Deskripsi Metadata (opsional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Catatan ringkas agar dokumen lebih mudah ditemukan saat pencarian..."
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
              disabled={uploading || !selectedFile}
              className="h-10 px-5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-display font-semibold text-sm transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {uploading ? 'Mengunggah...' : 'Unggah Sekarang'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
