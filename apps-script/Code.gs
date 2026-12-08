/**
 * Totem Kingdom – รับข้อมูลจากฟอร์ม, เก็บลง Google Sheet, ส่งสรุปทางอีเมลทุกวัน 20:00 น.
 * วิธีติดตั้ง: ดู README.md
 */

const CONFIG = {
  RECIPIENTS: 'Pankrua Wilawan <pankrua.wi@jaymartinsurance.co.th>', // เพิ่มหลายคนคั่นด้วย ,
  SHEET_NAME: 'Records',
  TIMEZONE: 'Asia/Bangkok',
  REPORT_HOUR: 20,
};

const HEADERS = [
  'เลขที่', 'เวลาบันทึก', 'วันที่เข้าใช้', 'เวลาเข้า', 'เวลาออก',
  'ผู้ใหญ่', 'เด็ก', 'รวม', 'ชื่อ-นามสกุล', 'เบอร์โทร', 'ยินยอม PDPA', 'clientId', 'ระยะเวลา', 'ผู้สูงอายุ', 'วันหยุดนักขัตฤกษ์', 'เลขตั๋ว',
];

/* ---------------- ตั๋วรายคน: 1 คน = 1 เลขตั๋ว (เลขที่การจอง-ลำดับ) ---------------- */
const TICKET_SHEET = 'Tickets';
const TICKET_HEADERS = ['เลขตั๋ว', 'เลขที่การจอง', 'ลำดับ', 'ประเภท', 'วันที่เข้าใช้', 'รอบเวลาเข้า', 'เวลาออก',
  'ระยะเวลา', 'ชื่อผู้ติดต่อ', 'เบอร์โทร', 'เวลาบันทึก'];

// ลำดับตั๋ว: ผู้ใหญ่ → เด็ก → ผู้สูงอายุ
function ticketTypes_(a, c, s) {
  return [].concat(Array(a).fill('ผู้ใหญ่'), Array(c).fill('เด็ก'), Array(s).fill('ผู้สูงอายุ'));
}
function ticketRange_(ref, n) {
  return n > 1 ? ref + '-1 ถึง ' + ref + '-' + n : ref + '-1';
}
// info: { ref, recordedAt, visitDate, timeIn, timeOut, pkg, name, phone, a, c, s }
function ticketRows_(info) {
  return ticketTypes_(info.a, info.c, info.s).map((type, i) => [
    info.ref + '-' + (i + 1), info.ref, i + 1, type, info.visitDate, "'" + info.timeIn, "'" + info.timeOut,
    info.pkg, info.name, "'" + info.phone, info.recordedAt,
  ]);
}
// อ่านข้อมูลจากแถวในชีต Records
function infoFromRecord_(r) {
  const tz = CONFIG.TIMEZONE;
  return {
    ref: String(r[0]), recordedAt: r[1], visitDate: fmtDate_(r[2], tz),
    timeIn: fmtTime_(r[3], tz), timeOut: fmtTime_(r[4], tz), pkg: r[12] || '',
    name: String(r[8]), phone: String(r[9]),
    a: Number(r[5] || 0), c: Number(r[6] || 0), s: Number(r[13] || 0),
  };
}
function ticketList_(info) {
  return ticketTypes_(info.a, info.c, info.s).map((type, i) => ({ no: info.ref + '-' + (i + 1), type: type }));
}
function getTicketSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(TICKET_SHEET);
  if (!sh) {
    sh = ss.insertSheet(TICKET_SHEET);
    sh.getRange(1, 1, 1, TICKET_HEADERS.length).setValues([TICKET_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function appendTickets_(rows) {
  if (!rows.length) return;
  const sh = getTicketSheet_();
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, TICKET_HEADERS.length).setValues(rows);
}

// ผู้สูงอายุ: จันทร์-ศุกร์ ฟรี (ไม่บันทึก) / เสาร์-อาทิตย์ และวันหยุดนักขัตฤกษ์ เสียค่าเข้า (บันทึก)
// วันหยุดนักขัตฤกษ์: เจ้าหน้าที่ติ๊ก "วันนี้เป็นวันหยุดนักขัตฤกษ์" ในฟอร์มเอง (บันทึกไว้ในคอลัมน์ให้ตรวจย้อนหลังได้)
function isWeekend_(dateStr) {
  const p = dateStr.split('-').map(Number);
  const w = new Date(p[0], p[1] - 1, p[2]).getDay();
  return w === 0 || w === 6;
}
function seniorPaid_(d) {
  return isWeekend_(d.visitDate) || d.holiday === true;
}

// รอบเวลา: 10:00–19:00 (10 รอบ) ปิด 20:00
const OPEN_HOUR = 10, ROUNDS = 10, CLOSE_HOUR = 20;
const PACKAGES = { '2H': '2 ชั่วโมง', 'ALLDAY': 'All day' };
function hm_(h) { return String(h).padStart(2, '0') + ':00'; }
function calcOut_(timeIn, pkg) {
  return pkg === 'ALLDAY' ? hm_(CLOSE_HOUR) : hm_(Math.min(parseInt(timeIn, 10) + 2, CLOSE_HOUR));
}

/* ---------------- รับข้อมูลจากฟอร์ม ---------------- */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const d = JSON.parse(e.postData.contents);
    const err = validate_(d);
    if (err) return json_({ ok: false, error: err });

    const sheet = getSheet_();

    // กันบันทึกซ้ำ ถ้าพนักงานกดซ้ำตอนเน็ตช้า (clientId เดิม)
    const last = sheet.getLastRow();
    if (last > 1) {
      const n = Math.min(200, last - 1);
      const ids = sheet.getRange(last - n + 1, 12, n, 1).getValues().flat();
      const i = ids.indexOf(d.clientId);
      if (i !== -1) {
        const row = sheet.getRange(last - n + 1 + i, 1, 1, HEADERS.length).getValues()[0];
        return json_({ ok: true, ref: row[0], tickets: ticketList_(infoFromRecord_(row)), duplicate: true });
      }
    }

    const now = new Date();
    const ref = 'TK' + Utilities.formatDate(now, CONFIG.TIMEZONE, 'yyMMdd') + '-' + String(nextSeq_(sheet)).padStart(4, '0');
    // เวลาบันทึก = เวลาของ server (เชื่อถือได้กว่าเครื่องพนักงาน); เวลาออกคำนวณที่นี่ ไม่เชื่อค่าจากหน้าเว็บ
    const timeOut = calcOut_(d.timeIn, d.package);
    const total = d.adult + d.child + d.senior;
    sheet.appendRow([
      ref, now, d.visitDate, "'" + d.timeIn, "'" + timeOut,
      d.adult, d.child, total,
      clean_(d.fullName), "'" + d.phone, 'ยินยอม', d.clientId, PACKAGES[d.package], d.senior,
      d.holiday === true && !isWeekend_(d.visitDate) ? 'ใช่' : '',
      ticketRange_(ref, total),
    ]);
    // ตั๋วรายคน → แท็บ Tickets
    const info = {
      ref: ref, recordedAt: now, visitDate: d.visitDate, timeIn: d.timeIn, timeOut: timeOut,
      pkg: PACKAGES[d.package], name: clean_(d.fullName), phone: d.phone, a: d.adult, c: d.child, s: d.senior,
    };
    appendTickets_(ticketRows_(info));
    return json_({ ok: true, ref: ref, tickets: ticketList_(info) });
  } catch (ex) {
    return json_({ ok: false, error: 'บันทึกไม่สำเร็จ: ' + ex.message });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return json_({ ok: true, service: 'totem-kingdom-form' });
}

/* ---------------- ส่งสรุปรายวัน (ตัวตั้งเวลาเรียก) ---------------- */
function sendDailyReport() {
  const tz = CONFIG.TIMEZONE;
  const todayStr = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  // สร้างเลขตั๋วให้การจองที่ยังไม่มีตั๋ว (เช่น บันทึกก่อนอัปเดตโค้ด) เพื่อให้ไฟล์แนบครบทุกคน
  backfillTickets();
  const sheet = getSheet_();
  const values = sheet.getDataRange().getValues();
  const rows = values.slice(1).filter(r => r[1] instanceof Date &&
    Utilities.formatDate(r[1], tz, 'yyyy-MM-dd') === todayStr);

  const adults = rows.reduce((s, r) => s + Number(r[5] || 0), 0);
  const children = rows.reduce((s, r) => s + Number(r[6] || 0), 0);
  const seniors = rows.reduce((s, r) => s + Number(r[13] || 0), 0);
  const all = adults + children + seniors;
  const subject = `[Totem Kingdom] สรุปผู้เข้าใช้บริการ ${todayStr} – ${rows.length} รายการ (${all} คน)`;

  let body = `สรุปข้อมูลผู้เข้าใช้บริการ Totem Kingdom ประจำวันที่ ${todayStr}\n\n` +
    `จำนวนรายการ: ${rows.length}\nผู้ใหญ่: ${adults} คน\nเด็ก: ${children} คน\n` +
    `ผู้สูงอายุ: ${seniors} คน (บันทึกเฉพาะเสาร์-อาทิตย์/วันหยุดนักขัตฤกษ์ — จ-ศ ฟรี)\nรวม: ${all} คน\n\n`;

  const options = { name: 'Totem Kingdom Form' };
  if (rows.length) {
    // ไฟล์แนบ: 1 แถว = 1 คน (1 เลขตั๋ว)
    const refs = {};
    rows.forEach(r => { refs[String(r[0])] = r; });
    const tk = getTicketSheet_().getDataRange().getValues().slice(1).filter(t => refs[String(t[1])]);
    const outHeaders = ['เลขตั๋ว', 'เลขที่การจอง', 'ประเภท', 'วันที่เข้าใช้', 'รอบเวลาเข้า', 'ระยะเวลา', 'เวลาออก',
      'ชื่อผู้ติดต่อ', 'เบอร์โทร', 'วันหยุดนักขัตฤกษ์', 'เวลาบันทึก'];
    const csvRows = [outHeaders].concat(tk.map(t => [
      t[0], t[1], t[3], fmtDate_(t[4], tz), fmtTime_(t[5], tz), t[7], fmtTime_(t[6], tz),
      t[8], String(t[9]), refs[String(t[1])][14] || '',
      t[10] instanceof Date ? Utilities.formatDate(t[10], tz, 'yyyy-MM-dd HH:mm:ss') : t[10],
    ]));
    body += `จำนวนตั๋ว (รายคน): ${tk.length} ใบ
`;
    const csv = '﻿' + csvRows.map(r => r.map(csvCell_).join(',')).join('\r\n'); // BOM ให้ Excel อ่านภาษาไทยได้
    options.attachments = [Utilities.newBlob(csv, 'text/csv', `totem-kingdom-${todayStr}.csv`)];
    body += 'รายละเอียดอยู่ในไฟล์แนบ (เปิดด้วย Excel ได้)\n';
  } else {
    body += 'วันนี้ไม่มีการบันทึกข้อมูล\n';
  }
  body += '\nข้อมูลในอีเมลนี้เป็นข้อมูลส่วนบุคคล โปรดอย่าส่งต่อ';

  MailApp.sendEmail(CONFIG.RECIPIENTS, subject, body, options);
}

/* ---------------- รันครั้งเดียวตอนติดตั้ง ---------------- */
function setupDailyTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'sendDailyReport')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendDailyReport')
    .timeBased().everyDays(1).atHour(CONFIG.REPORT_HOUR).nearMinute(0)
    .inTimezone(CONFIG.TIMEZONE).create();
  getSheet_();
  getTicketSheet_();
  Logger.log('ตั้งเวลาส่งอีเมลทุกวัน %s:00 น. (%s) เรียบร้อย', CONFIG.REPORT_HOUR, CONFIG.TIMEZONE);
}

/* ---------------- รันครั้งเดียว: สร้างตั๋วรายคนให้การจองเก่าที่ยังไม่มีตั๋ว ---------------- */
function backfillTickets() {
  const sheet = getSheet_();
  const values = sheet.getDataRange().getValues();
  const tsh = getTicketSheet_();
  const have = {};
  tsh.getDataRange().getValues().slice(1).forEach(t => { have[String(t[1])] = true; });
  let bookings = 0, tickets = 0;
  values.slice(1).forEach((r, i) => {
    if (!r[0] || have[String(r[0])]) return;
    const info = infoFromRecord_(r);
    const rows = ticketRows_(info);
    appendTickets_(rows);
    sheet.getRange(i + 2, HEADERS.length).setValue(ticketRange_(info.ref, rows.length));
    bookings++; tickets += rows.length;
  });
  Logger.log('สร้างตั๋วให้การจองเก่า %s รายการ รวม %s ใบ', bookings, tickets);
}

/* ---------------- helpers ---------------- */
// เลขที่รายการไม่ซ้ำแม้ลบแถว: จำเลขล่าสุดไว้ใน Script Properties (ครั้งแรกเริ่มต่อจากเลขสูงสุดในชีต)
function nextSeq_(sheet) {
  const props = PropertiesService.getScriptProperties();
  let seq = Number(props.getProperty('lastSeq'));
  if (!seq) {
    const last = sheet.getLastRow();
    const refs = last > 1 ? sheet.getRange(2, 1, last - 1, 1).getValues().flat() : [];
    seq = refs.reduce((m, r) => Math.max(m, Number((String(r).match(/-(\d+)$/) || [])[1] || 0)), 0);
  }
  seq += 1;
  props.setProperty('lastSeq', String(seq));
  return seq;
}

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(CONFIG.SHEET_NAME);
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  } else if (sh.getLastColumn() < HEADERS.length) {
    // ชีตเดิมที่สร้างก่อนมีคอลัมน์ "ระยะเวลา" — เติมหัวคอลัมน์ให้ครบ
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
  }
  return sh;
}

function validate_(d) {
  if (!d || typeof d !== 'object') return 'ข้อมูลไม่ถูกต้อง';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.visitDate || '')) return 'วันที่ไม่ถูกต้อง';
  // บันทึกได้เฉพาะวันนี้ (เวลาไทย)
  if (d.visitDate !== Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd')) return 'บันทึกได้เฉพาะวันนี้เท่านั้น กรุณารีเฟรชหน้า';
  const rounds = Array.from({ length: ROUNDS }, (_, i) => hm_(OPEN_HOUR + i));
  if (rounds.indexOf(d.timeIn) === -1) return 'รอบเวลาเข้าไม่ถูกต้อง';
  if (!PACKAGES[d.package]) return 'กรุณาเลือก 2 ชั่วโมง หรือ All day';
  d.senior = d.senior == null ? 0 : d.senior;   // หน้าเว็บเวอร์ชันเก่าที่ยังไม่มีช่องผู้สูงอายุ
  const a = Number(d.adult), c = Number(d.child), s = Number(d.senior);
  if (![a, c, s].every(n => Number.isInteger(n) && n >= 0 && n <= 50) || a + c + s < 1) return 'จำนวนตั๋วไม่ถูกต้อง';
  if (s > 0 && !seniorPaid_(d)) return 'ผู้สูงอายุเข้าฟรีวันจันทร์-ศุกร์ ไม่ต้องบันทึก';
  if (!d.fullName || String(d.fullName).trim().length < 3 || String(d.fullName).length > 120) return 'ชื่อไม่ถูกต้อง';
  if (!/^0\d{8,9}$/.test(d.phone || '')) return 'เบอร์โทรไม่ถูกต้อง';
  if (d.consent !== true) return 'ยังไม่ได้รับความยินยอม';
  if (!d.clientId) return 'ข้อมูลไม่ครบ';
  return '';
}

// กันสูตร Excel/Sheets injection (=, +, -, @)
function clean_(s) {
  s = String(s).trim();
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function csvCell_(v) {
  let s = String(v == null ? '' : v);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function fmtDate_(v, tz) { return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v || ''); }
function fmtTime_(v, tz) { return v instanceof Date ? Utilities.formatDate(v, tz, 'HH:mm') : String(v || ''); }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
