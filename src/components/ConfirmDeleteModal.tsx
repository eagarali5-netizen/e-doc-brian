import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { DriveDocument } from '../types/edocs';

interface ConfirmDeleteModalProps {
  doc: DriveDocument | null;
  onClose: () => void;
  onConfirmDelete: (doc: DriveDocument) => Promise<void>;
}

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  doc,
  onClose,
  onConfirmDelete,
}) => {
  const [deleting, setDeleting] = useState(false);

  if (!doc) return null;

  const handleConfirm = async () => {
    setDeleting(true);
    try {
      await onConfirmDelete(doc);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
    >
      <div className="w-full max-w-md rounded-[24px] bg-white dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/[0.12] p-6 shadow-2xl">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-full bg-[#FF3B30]/12 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-[#FF3B30]" />
          </div>
          <div className="min-w-0">
            <h2 id="delete-modal-title" className="font-display font-bold text-base">
              Hapus Dokumen dari Google Drive?
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
              Anda akan menghapus file <strong className="text-[#1C1C1E] dark:text-[#F5F5F7] break-all">{doc.name}</strong> (Kategori: {doc.category}) secara permanen dari Google Drive. Tindakan ini tidak dapat dibatalkan.
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="h-10 px-4 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] text-sm font-medium hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] transition-colors whitespace-nowrap shrink-0"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={deleting}
            className="h-10 px-4 rounded-xl bg-[#FF3B30] hover:bg-[#D70015] text-white font-display font-semibold text-sm transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {deleting ? 'Menghapus...' : 'Hapus Permanen'}
          </button>
        </div>
      </div>
    </div>
  );
};
