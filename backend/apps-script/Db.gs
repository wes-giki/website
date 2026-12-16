/**
 * Tiny data-access layer over Google Sheets.
 * Rows are read as plain objects keyed by header name, so column order in the
 * Sheet does not matter.
 */

var Db = (function () {
  var cache = {};

  function ss() {
    return SpreadsheetApp.getActiveSpreadsheet();
  }

  function sheet(name) {
    var sh = ss().getSheetByName(name);
    if (!sh) throw new AppError('SERVER', 'Missing sheet "' + name + '". Run setupDatabase().');
    return sh;
  }

  function headers(name) {
    var sh = sheet(name);
    var lastCol = sh.getLastColumn();
    if (lastCol === 0) return [];
    return sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  }

  /** Returns [{_row: <sheet row number>, Header: value, ...}] */
  function all(name) {
    if (cache[name]) return cache[name];
    var sh = sheet(name);
    var lastRow = sh.getLastRow();
    var hdr = headers(name);
    var rows = [];
    if (lastRow >= 2) {
      var values = sh.getRange(2, 1, lastRow - 1, hdr.length).getValues();
      for (var i = 0; i < values.length; i++) {
        var obj = { _row: i + 2 };
        var empty = true;
        for (var c = 0; c < hdr.length; c++) {
          obj[hdr[c]] = values[i][c];
          if (values[i][c] !== '' && values[i][c] !== null) empty = false;
        }
        if (!empty) rows.push(obj);
      }
    }
    cache[name] = rows;
    return rows;
  }

  function find(name, predicate) {
    var rows = all(name);
    for (var i = 0; i < rows.length; i++) if (predicate(rows[i])) return rows[i];
    return null;
  }

  function filter(name, predicate) {
    return all(name).filter(predicate);
  }

  function toRowArray(hdr, obj) {
    return hdr.map(function (h) {
      return obj.hasOwnProperty(h) ? safeCellValue(obj[h]) : '';
    });
  }

  function append(name, obj) {
    var sh = sheet(name);
    var hdr = headers(name);
    sh.appendRow(toRowArray(hdr, obj));
    invalidate(name);
  }

  function appendMany(name, objs) {
    if (!objs.length) return;
    var sh = sheet(name);
    var hdr = headers(name);
    var data = objs.map(function (o) { return toRowArray(hdr, o); });
    sh.getRange(sh.getLastRow() + 1, 1, data.length, hdr.length).setValues(data);
    invalidate(name);
  }

  /** Updates only the given fields of the row at rowNumber. */
  function update(name, rowNumber, fields) {
    var sh = sheet(name);
    var hdr = headers(name);
    Object.keys(fields).forEach(function (key) {
      var col = hdr.indexOf(key);
      if (col === -1) throw new AppError('SERVER', 'Unknown column "' + key + '" in ' + name);
      sh.getRange(rowNumber, col + 1).setValue(safeCellValue(fields[key]));
    });
    invalidate(name);
  }

  function columnIndex(name, header) {
    return headers(name).indexOf(header) + 1; // 1-based, 0 if missing
  }

  function invalidate(name) {
    if (name) delete cache[name]; else cache = {};
  }

  return {
    ss: ss, sheet: sheet, headers: headers, all: all, find: find, filter: filter,
    append: append, appendMany: appendMany, update: update, columnIndex: columnIndex,
    invalidate: invalidate
  };
})();

/**
 * Prevents formula injection: text that would be interpreted as a formula
 * (starts with = + - @) or long digit strings (lose leading zeros) are stored as text.
 */
function safeCellValue(value) {
  if (typeof value !== 'string') return value;
  if (/^[=+\-@]/.test(value) || /^0\d+$/.test(value)) return "'" + value;
  return value;
}
