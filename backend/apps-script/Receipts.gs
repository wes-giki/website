/** Payment receipt validation and storage in a private Google Drive folder. */

function validateReceipt(receipt) {
  if (!receipt || !receipt.base64 || !receipt.mimeType) {
    throw new AppError('VALIDATION', 'Please upload a screenshot or PDF of your payment receipt.', 'receipt');
  }
  var type = str(receipt.mimeType).toLowerCase();
  if (ALLOWED_RECEIPT_TYPES.indexOf(type) === -1) {
    throw new AppError('VALIDATION', 'Receipt must be a JPG, PNG, WEBP or PDF file.', 'receipt');
  }
  var bytes;
  try {
    bytes = Utilities.base64Decode(String(receipt.base64).replace(/^data:[^,]+,/, ''));
  } catch (e) {
    throw new AppError('VALIDATION', 'The receipt file could not be read. Please upload it again.', 'receipt');
  }
  var maxMb = Number(setting('MAX_RECEIPT_MB', 5)) || 5;
  if (!bytes.length || bytes.length > maxMb * 1024 * 1024) {
    throw new AppError('VALIDATION', 'Receipt must be smaller than ' + maxMb + ' MB.', 'receipt');
  }
  if (!matchesMagicBytes(bytes, type)) {
    throw new AppError('VALIDATION', 'The receipt file type does not match its contents.', 'receipt');
  }
  return { bytes: bytes, mimeType: type };
}

/** Checks the file signature so a renamed file can't pass as an image/PDF. */
function matchesMagicBytes(bytes, type) {
  function b(i) { return (bytes[i] + 256) % 256; }
  if (type === 'image/jpeg') return b(0) === 0xFF && b(1) === 0xD8;
  if (type === 'image/png') return b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4E && b(3) === 0x47;
  if (type === 'application/pdf') return b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46;
  if (type === 'image/webp') return b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50;
  return false;
}

function receiptsFolder() {
  var id = str(setting('RECEIPTS_FOLDER_ID', ''));
  if (!id) throw new AppError('SERVER', 'Receipts folder is not configured. Run setupDatabase().');
  return DriveApp.getFolderById(id);
}

function saveReceipt(validated, registrationId, attempt) {
  var ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[validated.mimeType];
  var name = registrationId + '_receipt' + (attempt ? '_' + attempt : '') + '.' + ext;
  var blob = Utilities.newBlob(validated.bytes, validated.mimeType, name);
  var file = receiptsFolder().createFile(blob);
  return { id: file.getId(), url: file.getUrl() };
}

function trashFileQuietly(fileId) {
  try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) { /* ignore */ }
}
