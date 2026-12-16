/* In-memory stand-ins for the Google Apps Script services used by the backend. */
'use strict';

function createGoogleMocks() {
  const sent = [];
  const toasts = [];
  const files = {};
  let fileSeq = 0;

  class Range {
    constructor(sheet, row, col, nr = 1, nc = 1) { Object.assign(this, { sheet, row, col, nr, nc }); }
    getValues() {
      const out = [];
      for (let r = 0; r < this.nr; r++) {
        const line = [];
        for (let c = 0; c < this.nc; c++) {
          const v = (this.sheet.data[this.row - 1 + r] || [])[this.col - 1 + c];
          line.push(v === undefined ? '' : v);
        }
        out.push(line);
      }
      return out;
    }
    setValues(vals) { vals.forEach((line, r) => line.forEach((v, c) => this.sheet.set(this.row + r, this.col + c, v))); return this; }
    setValue(v) { this.sheet.set(this.row, this.col, v); return this; }
    getSheet() { return this.sheet; }
    getRow() { return this.row; }
    getColumn() { return this.col; }
    getLastRow() { return this.row + this.nr - 1; }
    getLastColumn() { return this.col + this.nc - 1; }
    setFontWeight() { return this; } setBackground() { return this; } setFontColor() { return this; }
    setNumberFormat() { return this; } setDataValidation() { return this; }
  }

  class Sheet {
    constructor(name) { this.name = name; this.data = []; this.maxRows = 1000; }
    set(r, c, v) {
      if (typeof v === 'string' && v.startsWith("'")) v = v.slice(1); // Sheets stores 'text as text
      while (this.data.length < r) this.data.push([]);
      this.data[r - 1][c - 1] = v;
    }
    getName() { return this.name; }
    getRange(r, c, nr, nc) { return new Range(this, r, c, nr, nc); }
    getLastRow() {
      for (let i = this.data.length - 1; i >= 0; i--) if ((this.data[i] || []).some(v => v !== '' && v !== undefined)) return i + 1;
      return 0;
    }
    getLastColumn() { return this.data.reduce((m, r) => Math.max(m, (r || []).length), 0); }
    appendRow(vals) { const r = this.getLastRow() + 1; vals.forEach((v, c) => this.set(r, c + 1, v)); }
    getMaxRows() { return this.maxRows; }
    insertRowsAfter() {}
    setFrozenRows() {}
    setConditionalFormatRules() {}
    getProtections() { return []; }
    protect() {
      const p = { setDescription: () => p, setUnprotectedRanges: () => p, addEditor: () => p, addEditors: () => p,
        removeEditors: () => p, getEditors: () => [], canDomainEdit: () => false, setDomainEdit: () => p };
      return p;
    }
  }

  const spreadsheet = {
    sheets: {},
    getSheetByName(n) { return this.sheets[n] || null; },
    insertSheet(n) { this.sheets[n] = new Sheet(n); return this.sheets[n]; },
    getSheets() { return Object.values(this.sheets); },
    deleteSheet() {}, setActiveSheet() {}, moveActiveSheet() {}, setSpreadsheetTimeZone() {},
    getUrl() { return 'https://docs.google.com/spreadsheets/d/TEST'; },
    getOwner() { return { getEmail: () => 'owner@wes.test' }; },
    toast(msg, title) { toasts.push({ msg, title }); }
  };

  const ruleBuilder = () => { const b = { whenTextEqualTo: () => b, setBackground: () => b, setFontColor: () => b, setRanges: () => b, build: () => ({}) }; return b; };
  const dvBuilder = () => { const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) }; return b; };

  const g = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => spreadsheet, getActive: () => spreadsheet,
      newConditionalFormatRule: ruleBuilder, newDataValidation: dvBuilder,
      ProtectionType: { SHEET: 'SHEET' },
      getUi: () => ({ createMenu: () => { const m = { addItem: () => m, addSeparator: () => m, addToUi: () => m }; return m; } })
    },
    DriveApp: {
      createFolder: () => ({ getId: () => 'FOLDER1' }),
      getFolderById: () => ({
        createFile(blob) {
          const id = 'FILE' + (++fileSeq);
          files[id] = blob;
          return { getId: () => id, getUrl: () => 'https://drive.google.com/file/d/' + id };
        }
      }),
      getFileById: (id) => ({ setTrashed: () => { files[id].trashed = true; } })
    },
    CacheService: { getScriptCache: (() => { const c = { store: {}, get(k) { return this.store[k] || null; }, put(k, v) { this.store[k] = v; }, remove(k) { delete this.store[k]; } }; return () => c; })() },
    UrlFetchApp: {
      // Fake Google tokeninfo: tokens look like "tok:<email>", "expired:<email>", "other-aud:<email>", "unverified:<email>"
      fetch(url) {
        const token = decodeURIComponent(url.split('id_token=')[1]);
        const [kind, email] = token.split(':');
        const now = Math.floor(Date.now() / 1000);
        if (!email || !['tok', 'expired', 'other-aud', 'unverified'].includes(kind)) return { getResponseCode: () => 400, getContentText: () => '{}' };
        const info = { iss: 'https://accounts.google.com', aud: kind === 'other-aud' ? 'someone-else' : 'CLIENT.apps.googleusercontent.com',
          email, email_verified: kind === 'unverified' ? 'false' : 'true', name: 'Test User', exp: String(kind === 'expired' ? now - 10 : now + 3000) };
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify(info) };
      }
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      getUuid: () => require('crypto').randomUUID(),
      computeDigest: (alg, s) => Array.from(require('crypto').createHash('sha256').update(s).digest()),
      base64EncodeWebSafe: (bytes) => Buffer.from(bytes.map(b => (b + 256) % 256)).toString('base64url'),
      base64Decode: (s) => { if (!/^[A-Za-z0-9+/=]*$/.test(s)) throw new Error('bad'); return Array.from(Buffer.from(s, 'base64')).map(b => b > 127 ? b - 256 : b); },
      newBlob: (bytes, type, name) => ({ bytes, type, name })
    },
    MailApp: { quota: 100, getRemainingDailyQuota() { return this.quota; }, sendEmail(o) { sent.push(o); this.quota -= o.to.split(',').length; } },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    Session: { getActiveUser: () => ({ getEmail: () => '' }), getEffectiveUser: () => ({ getEmail: () => 'owner@wes.test' }) },
    ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({ forSpreadsheet: () => ({ onEdit: () => ({ create() {} }) }) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) },
    console
  };
  return { globals: g, spreadsheet, sent, toasts, files };
}

module.exports = { createGoogleMocks };
