export const APPS_SCRIPT_CODE_GS = `/**
 * E-Docs Backend Engine — Google Apps Script (Code.gs)
 * Develop by Brian
 *
 * Cara Deploy agar tidak error HTML / <!doctype:
 * 1. Buka https://script.google.com -> Proyek Baru -> tempel seluruh kode ini di Code.gs
 * 2. Pilih fungsi "testAuth" di toolbar atas -> klik Run -> izinkan akses Google Drive
 * 3. Klik Deploy -> New deployment -> pilih jenis "Web app"
 * 4. Execute as: "Me" | Who has access: "Anyone" (WAJIB Anyone agar bisa diakses dashboard)
 * 5. Salin URL Web App (harus berakhiran /exec) ke menu "Backend Apps Script" di E-Docs.
 */

function testAuth() {
  var rootName = DriveApp.getRootFolder().getName();
  Logger.log('Akses Google Drive berhasil untuk folder: ' + rootName);
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var action = params.action || 'search';
    var query = params.query || '';
    var category = params.category || 'Semua';

    if (action === 'ping') {
      return jsonOutput({
        ok: true,
        service: 'E-Docs Apps Script Engine',
        owner: Session.getEffectiveUser().getEmail(),
        timestamp: new Date().toISOString()
      });
    }

    var results = searchDriveFiles(query, category);
    return jsonOutput({ ok: true, count: results.length, files: results });
  } catch (err) {
    return jsonOutput({
      ok: false,
      error: (err && err.message) ? err.message : String(err)
    });
  }
}

function doPost(e) {
  try {
    var payload = {};
    try {
      payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    } catch (parseErr) {
      return jsonOutput({ ok: false, error: 'Payload JSON tidak valid' });
    }

    var action = payload.action || 'search';
    var actorRole = payload.actorRole || 'Viewer';

    if (action === 'ping') {
      return jsonOutput({
        ok: true,
        service: 'E-Docs Apps Script Engine',
        timestamp: new Date().toISOString()
      });
    }

    if (action === 'search') {
      var files = searchDriveFiles(payload.query || '', payload.category || 'Semua');
      return jsonOutput({ ok: true, count: files.length, files: files });
    }

    if (action === 'upload') {
      if (actorRole === 'Viewer') {
        return jsonOutput({ ok: false, error: 'Akses ditolak untuk peran Viewer' });
      }
      var blob = Utilities.newBlob(
        Utilities.base64Decode(payload.contentBase64 || ''),
        payload.mimeType || 'application/octet-stream',
        payload.fileName || 'dokumen-edocs'
      );
      var created = DriveApp.createFile(blob);
      if (payload.category && payload.category !== 'Semua') {
        created.setDescription('E-Docs Category: ' + payload.category);
      }
      return jsonOutput({
        ok: true,
        file: formatDriveAppFile(created, payload.category || 'Lainnya')
      });
    }

    if (action === 'delete') {
      if (actorRole !== 'Admin') {
        return jsonOutput({ ok: false, error: 'Hanya Admin yang dapat menghapus dokumen' });
      }
      var target = DriveApp.getFileById(payload.fileId);
      target.setTrashed(true);
      return jsonOutput({ ok: true, deletedId: payload.fileId });
    }

    return jsonOutput({ ok: false, error: 'Aksi tidak dikenali: ' + action });
  } catch (err) {
    return jsonOutput({
      ok: false,
      error: (err && err.message) ? err.message : String(err)
    });
  }
}

function searchDriveFiles(keyword, category) {
  var qParts = [
    'trashed = false',
    "mimeType != 'application/vnd.google-apps.folder'"
  ];

  if (keyword && keyword.trim() !== '') {
    var safe = keyword.replace(/'/g, "\\\\'");
    qParts.push("(name contains '" + safe + "' or fullText contains '" + safe + "')");
  }

  var files = [];
  var iter = DriveApp.searchFiles(qParts.join(' and '));
  var limit = 60;

  while (iter.hasNext() && files.length < limit) {
    var f = iter.next();
    var detectedCat = classifyMime(f.getMimeType(), f.getDescription());
    if (category && category !== 'Semua' && detectedCat !== category) {
      continue;
    }
    files.push(formatDriveAppFile(f, detectedCat));
  }

  files.sort(function(a, b) {
    return new Date(b.modifiedTime).getTime() - new Date(a.modifiedTime).getTime();
  });

  return files;
}

function formatDriveAppFile(f, category) {
  var owner = f.getOwner();
  return {
    id: f.getId(),
    name: f.getName(),
    mimeType: f.getMimeType(),
    sizeBytes: f.getSize(),
    modifiedTime: f.getLastUpdated().toISOString(),
    createdTime: f.getDateCreated().toISOString(),
    webViewLink: f.getUrl(),
    description: f.getDescription() || '',
    category: category,
    owners: owner ? [{ displayName: owner.getName(), emailAddress: owner.getEmail() }] : []
  };
}

function classifyMime(mime, desc) {
  if (desc && desc.indexOf('E-Docs Category: ') === 0) {
    return desc.replace('E-Docs Category: ', '').trim();
  }
  var m = (mime || '').toLowerCase();
  if (m === 'application/pdf') return 'PDF';
  if (m.indexOf('document') !== -1 || m.indexOf('word') !== -1 || m.indexOf('text/') === 0) return 'Dokumen';
  if (m.indexOf('spreadsheet') !== -1 || m.indexOf('excel') !== -1 || m.indexOf('csv') !== -1) return 'Spreadsheet';
  if (m.indexOf('presentation') !== -1 || m.indexOf('powerpoint') !== -1) return 'Presentasi';
  if (m.indexOf('image/') === 0 || m.indexOf('video/') === 0 || m.indexOf('audio/') === 0) return 'Media';
  if (m.indexOf('zip') !== -1 || m.indexOf('rar') !== -1) return 'Arsip';
  return 'Lainnya';
}

function jsonOutput(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
`;
