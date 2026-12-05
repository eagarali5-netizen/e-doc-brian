import React from 'react';
import {
  FileText,
  FileSpreadsheet,
  Presentation,
  FileType,
  Image as ImageIcon,
  Archive,
  File as FileIcon,
  ExternalLink,
  Download,
  Pencil,
  Trash2,
  Star,
} from 'lucide-react';
import type { DriveDocument, UserRole } from '../types/edocs';

interface DocumentRowProps {
  doc: DriveDocument;
  userRole: UserRole;
  viewMode: 'threads' | 'table';
  onEditMetadata: (doc: DriveDocument) => void;
  onRequestDelete: (doc: DriveDocument) => void;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Cloud Doc';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function getCategoryIcon(category: DriveDocument['category']) {
  switch (category) {
    case 'Dokumen':
      return <FileText className="w-5 h-5 text-[#007AFF]" />;
    case 'Spreadsheet':
      return <FileSpreadsheet className="w-5 h-5 text-[#34C759]" />;
    case 'Presentasi':
      return <Presentation className="w-5 h-5 text-[#FF9F0A]" />;
    case 'PDF':
      return <FileType className="w-5 h-5 text-[#FF3B30]" />;
    case 'Media':
      return <ImageIcon className="w-5 h-5 text-[#AF52DE]" />;
    case 'Arsip':
      return <Archive className="w-5 h-5 text-[#5856D6]" />;
    default:
      return <FileIcon className="w-5 h-5 text-[#8E8E93]" />;
  }
}

export const DocumentRow: React.FC<DocumentRowProps> = ({
  doc,
  userRole,
  viewMode,
  onEditMetadata,
  onRequestDelete,
}) => {
  const ownerName = doc.owners[0]?.displayName || 'Drive Saya';
  const canEdit = userRole === 'Admin' || userRole === 'Editor';
  const canDelete = userRole === 'Admin';

  if (viewMode === 'table') {
    return (
      <tr className="group border-b border-black/[0.06] dark:border-white/[0.07] last:border-b-0 hover:bg-[#F2F2F7]/70 dark:hover:bg-[#2C2C2E]/60 transition-colors">
        <td className="py-3 pl-4 pr-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[10px] bg-[#F2F2F7] dark:bg-[#2C2C2E] flex items-center justify-center shrink-0">
              {getCategoryIcon(doc.category)}
            </div>
            <div className="min-w-0">
              <div className="font-medium text-sm text-[#1C1C1E] dark:text-[#F5F5F7] truncate max-w-[260px] sm:max-w-[360px]">
                {doc.name}
              </div>
              {doc.description && (
                <div className="text-xs text-[#6E6E73] dark:text-[#98989D] truncate max-w-[260px] sm:max-w-[360px]">
                  {doc.description}
                </div>
              )}
            </div>
          </div>
        </td>
        <td className="py-3 px-3 text-xs text-[#3A3A3C] dark:text-[#AEAEB2] whitespace-nowrap">
          {doc.category}
          {doc.customTag ? ` · ${doc.customTag}` : ''}
        </td>
        <td className="py-3 px-3 text-xs text-[#6E6E73] dark:text-[#98989D] whitespace-nowrap">
          {ownerName}
        </td>
        <td className="py-3 px-3 text-xs font-mono tabular-nums text-[#6E6E73] dark:text-[#98989D] text-right whitespace-nowrap">
          {formatBytes(doc.sizeBytes)}
        </td>
        <td className="py-3 px-3 text-xs font-mono tabular-nums text-[#6E6E73] dark:text-[#98989D] text-right whitespace-nowrap">
          {formatRelativeDate(doc.modifiedTime)}
        </td>
        <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
          <div className="inline-flex items-center gap-1">
            {doc.webViewLink && (
              <a
                href={doc.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                title="Buka di Google Drive"
                className="p-2 rounded-lg text-[#007AFF] hover:bg-[#007AFF]/10 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
            {doc.webContentLink && (
              <a
                href={doc.webContentLink}
                target="_blank"
                rel="noopener noreferrer"
                title="Unduh File"
                className="p-2 rounded-lg text-[#3A3A3C] dark:text-[#AEAEB2] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
              >
                <Download className="w-4 h-4" />
              </a>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => onEditMetadata(doc)}
                title="Edit Kategori & Metadata"
                className="p-2 rounded-lg text-[#3A3A3C] dark:text-[#AEAEB2] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => onRequestDelete(doc)}
                title="Hapus Dokumen"
                className="p-2 rounded-lg text-[#FF3B30] hover:bg-[#FF3B30]/10 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </td>
      </tr>
    );
  }

  // Threads-inspired conversational feed item
  return (
    <article className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.07] last:border-b-0 hover:bg-[#F2F2F7]/50 dark:hover:bg-[#2C2C2E]/40 transition-colors">
      <div className="flex items-start gap-3.5">
        {/* Left Thread Icon + Subtle Vertical Connector */}
        <div className="flex flex-col items-center shrink-0 pt-0.5">
          <div className="w-10 h-10 rounded-[12px] bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center">
            {getCategoryIcon(doc.category)}
          </div>
          {doc.description && (
            <div className="w-px h-5 bg-black/[0.08] dark:bg-white/[0.1] mt-2" aria-hidden="true" />
          )}
        </div>

        {/* Content Column */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h3 className="font-display font-semibold text-[15px] text-[#1C1C1E] dark:text-[#F5F5F7] truncate max-w-full sm:max-w-[520px] flex items-center gap-1.5">
              <span className="truncate">{doc.name}</span>
              {doc.starred && <Star className="w-3.5 h-3.5 text-[#FF9F0A] fill-[#FF9F0A] shrink-0" />}
            </h3>
            <span className="text-xs font-mono tabular-nums text-[#8E8E93] whitespace-nowrap shrink-0">
              {formatRelativeDate(doc.modifiedTime)}
            </span>
          </div>

          {/* Unboxed Zero-Pill Metadata Line */}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6E6E73] dark:text-[#98989D]">
            <span className="font-medium text-[#007AFF]">{doc.category}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatBytes(doc.sizeBytes)}</span>
            <span aria-hidden="true">·</span>
            <span>{ownerName}</span>
            {doc.customTag && (
              <>
                <span aria-hidden="true">·</span>
                <span>Tag: {doc.customTag}</span>
              </>
            )}
            {doc.shared && (
              <>
                <span aria-hidden="true">·</span>
                <span>Dibagikan</span>
              </>
            )}
          </div>

          {doc.description && (
            <p className="mt-2 text-[13px] leading-relaxed text-[#3A3A3C] dark:text-[#AEAEB2] line-clamp-2">
              {doc.description}
            </p>
          )}

          {/* Action Bar */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {doc.webViewLink && (
              <a
                href={doc.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 px-3 rounded-lg bg-[#007AFF]/10 text-[#007AFF] hover:bg-[#007AFF]/15 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka Drive</span>
              </a>
            )}
            {doc.webContentLink && (
              <a
                href={doc.webContentLink}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 px-3 rounded-lg bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[#1C1C1E] dark:text-[#F5F5F7] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh</span>
              </a>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => onEditMetadata(doc)}
                className="h-8 px-3 rounded-lg bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[#1C1C1E] dark:text-[#F5F5F7] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Metadata</span>
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => onRequestDelete(doc)}
                className="h-8 px-3 rounded-lg text-[#FF3B30] hover:bg-[#FF3B30]/10 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};
