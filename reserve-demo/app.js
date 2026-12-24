(function () {
  'use strict';

  var cfg = window.__LINEPRODUCTS_CONFIG__;
  if (!cfg || !cfg.shop) return;

  var isDemoMode = !cfg.api || cfg.api.publicBookingEndpoint === 'DEMO_LOCAL';
  var DEMO_PASSCODE = 'demo-owner-2026';
  var WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'];
  var DATES_PER_PAGE = 8;

  var initToday = (function () {
    var d = new Date(Date.now() + 9 * 60 * 60 * 1000);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 };
  })();

  var state = {
    selectedMenuId: cfg.menus && cfg.menus[0] ? cfg.menus[0].id : '',
    slots: [],
    dates: [],
    datePage: 0,
    selectedDate: '',
    selectedSlotStart: '',
    ownerSessionToken: '',
    pendingReview: null, // { bookingId, token }
    lastDisplayCode: '',
    isSubmitting: false,
    ownerBookings: [],
    ownerShifts: [],
    calYear: initToday.y,
    calMonth: initToday.m,
    calSelectedDates: {},
    demoShifts: [],
    demoBookings: [],
    demoLineUsed: 12,
    demoUsedTokens: {}
  };

  var el = {
    demoBanner: document.getElementById('demo-banner'),
    demoResultGuidance: document.getElementById('demo-result-guidance'),
    menuList: document.getElementById('menu-list'),
    datePager: document.getElementById('date-pager'),
    datePrevBtn: document.getElementById('date-prev-btn'),
    dateNextBtn: document.getElementById('date-next-btn'),
    datePageLabel: document.getElementById('date-page-label'),
    dateTabs: document.getElementById('date-tabs'),
    slotGrid: document.getElementById('slot-grid'),
    selectedSlotSummary: document.getElementById('selected-slot-summary'),
    dynamicFields: document.getElementById('dynamic-fields'),
    bookingForm: document.getElementById('booking-form'),
    formError: document.getElementById('form-error'),
    submitBtn: document.getElementById('submit-booking-btn'),
    bookingResult: document.getElementById('booking-result'),
    resultSummary: document.getElementById('result-summary'),
    copyCodeBtn: document.getElementById('copy-code-btn'),
    newBookingBtn: document.getElementById('new-booking-btn'),
    openOwnerBtn: document.getElementById('open-owner-drawer-btn'),
    footerOwnerBtn: document.getElementById('footer-owner-btn'),
    openOwnerAfterBookBtn: document.getElementById('open-owner-after-book-btn'),
    ownerModal: document.getElementById('owner-modal'),
    closeOwnerModalBtn: document.getElementById('close-owner-modal-btn'),
    ownerLoginView: document.getElementById('owner-login-view'),
    ownerAuthedView: document.getElementById('owner-authed-view'),
    demoPasscodeHint: document.getElementById('demo-passcode-hint'),
    ownerLoginForm: document.getElementById('owner-login-form'),
    ownerPasscodeInput: document.getElementById('owner-passcode-input'),
    ownerLoginError: document.getElementById('owner-login-error'),
    ownerLogoutBtn: document.getElementById('owner-logout-btn'),
    ownerQuotaBadge: document.getElementById('owner-quota-badge'),
    ownerActionMessage: document.getElementById('owner-action-message'),
    ownerReviewFocus: document.getElementById('owner-review-focus'),
    ownerReviewFocusBody: document.getElementById('owner-review-focus-body'),
    ownerBookingList: document.getElementById('owner-booking-list'),
    ownerCalPrevBtn: document.getElementById('owner-cal-prev-btn'),
    ownerCalNextBtn: document.getElementById('owner-cal-next-btn'),
    ownerCalMonthLabel: document.getElementById('owner-cal-month-label'),
    ownerCalGrid: document.getElementById('owner-cal-grid'),
    ownerCalSelectedInfo: document.getElementById('owner-cal-selected-info'),
    ownerCalClearSelBtn: document.getElementById('owner-cal-clear-sel-btn'),
    ownerCalTimeInput: document.getElementById('owner-cal-time-input'),
    ownerCalApplyCustomBtn: document.getElementById('owner-cal-apply-custom-btn'),
    ownerCalPresetOpenBtn: document.getElementById('owner-cal-preset-open-btn'),
    ownerCalPresetSplitBtn: document.getElementById('owner-cal-preset-split-btn'),
    ownerCalPresetClosedBtn: document.getElementById('owner-cal-preset-closed-btn'),
    ownerCalPresetClearBtn: document.getElementById('owner-cal-preset-clear-btn'),
    ownerLineScheduleSection: document.getElementById('owner-line-schedule-section'),
    lineScheduleInput: document.getElementById('line-schedule-input'),
    sendLineScheduleBtn: document.getElementById('send-line-schedule-btn'),
    checkLineScheduleBtn: document.getElementById('check-line-schedule-btn'),
    lineScheduleReply: document.getElementById('line-schedule-reply'),
    ownerShiftSection: document.getElementById('owner-shift-section'),
    shiftCsvInput: document.getElementById('shift-csv-input'),
    applyShiftCsvBtn: document.getElementById('apply-shift-csv-btn')
  };

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function toJstParts(dateLike) {
    var d = new Date(new Date(dateLike).getTime() + 9 * 60 * 60 * 1000);
    var y = d.getUTCFullYear();
    var m = pad2(d.getUTCMonth() + 1);
    var day = pad2(d.getUTCDate());
    var hh = pad2(d.getUTCHours());
    var mm = pad2(d.getUTCMinutes());
    return {
      weekday: d.getUTCDay(),
      dateStr: y + '-' + m + '-' + day,
      shortDate: Number(m) + '/' + Number(day),
      timeStr: hh + ':' + mm
    };
  }

  function addDaysJst(dateStr, offset) {
    var base = new Date(dateStr + 'T00:00:00+09:00').getTime();
    return toJstParts(base + offset * 86400000).dateStr;
  }

  function timeToMin(hhmm) {
    var parts = String(hhmm).split(':');
    return Number(parts[0]) * 60 + Number(parts[1]);
  }

  function minToTime(total) {
    return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
  }

  function getSelectedMenu() {
    for (var i = 0; i < cfg.menus.length; i++) {
      if (cfg.menus[i].id === state.selectedMenuId) return cfg.menus[i];
    }
    return cfg.menus[0];
  }

  function fieldLabelByKey(key) {
    var fields = cfg.formFields || [];
    for (var i = 0; i < fields.length; i++) {
      if (fields[i].key === key) return fields[i].label;
    }
    return key;
  }

  function parseShiftCsv(text) {
    var out = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var t = line.trim();
      if (!t) return;
      var cols = t.split(',').map(function (c) { return c.trim(); });
      if (cols[0].toLowerCase() === 'date' || cols[0] === '日付') return;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cols[0])) return;
      var st = (cols[3] || 'open').toLowerCase();
      out.push({
        date: cols[0],
        open: cols[1] || '',
        close: cols[2] || '',
        status: (st === 'closed' || st === '休' || st === '休業') ? 'closed' : 'open'
      });
    });
    return out;
  }

  function normalizeFullWidth(str) {
    return String(str || '')
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xfee0); })
      .replace(/：/g, ':')
      .replace(/／/g, '/')
      .replace(/[－ー―]/g, '-')
      .replace(/　/g, ' ')
      .replace(/[〜～~]/g, '-')
      .replace(/から/g, '-');
  }

  function isValidYmd(y, m, d) {
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function parseFlexDate(token, todayParts) {
    var s = String(token || '').trim();
    var m = s.match(/^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?$/);
    if (m) {
      var y4 = Number(m[1]), mo4 = Number(m[2]), d4 = Number(m[3]);
      return isValidYmd(y4, mo4, d4) ? (y4 + '-' + pad2(mo4) + '-' + pad2(d4)) : '';
    }
    m = s.match(/^(\d{1,2})[-/月](\d{1,2})日?$/);
    if (m) {
      var mo = Number(m[1]), da = Number(m[2]);
      var yr = Number(todayParts.dateStr.slice(0, 4));
      if (!isValidYmd(yr, mo, da)) return '';
      var cand = yr + '-' + pad2(mo) + '-' + pad2(da);
      if (cand < todayParts.dateStr) {
        yr += 1;
        if (!isValidYmd(yr, mo, da)) return '';
        cand = yr + '-' + pad2(mo) + '-' + pad2(da);
      }
      return cand;
    }
    return '';
  }

  function parseFlexTime(token) {
    var s = String(token || '').trim();
    var m = s.match(/^(\d{1,2}):(\d{2})$/) || s.match(/^(\d{1,2})時(?:(\d{1,2})分?)?$/);
    if (!m) return '';
    var h = Number(m[1]), mi = m[2] !== undefined ? Number(m[2]) : 0;
    if (h < 0 || h > 23 || mi < 0 || mi > 59) return '';
    return pad2(h) + ':' + pad2(mi);
  }

  function parseDemoTimeRanges(restText) {
    var chunks = String(restText || '').split(/[,、/]+|\s+(?=\d)/).map(function (c) { return c.trim(); }).filter(Boolean);
    if (!chunks.length) return null;
    var out = [];
    for (var i = 0; i < chunks.length; i++) {
      var rg = chunks[i].match(/^([^\s-]+)\s*-\s*([^\s-]+)$/);
      if (!rg) return null;
      var op = parseFlexTime(rg[1]), cl = parseFlexTime(rg[2]);
      if (!op || !cl || timeToMin(op) >= timeToMin(cl)) return null;
      out.push({ open: op, close: cl });
    }
    return out;
  }

  function normalizeDemoRanges(rec) {
    if (!rec) return [];
    if (Array.isArray(rec)) return rec;
    if (rec.status === 'closed') return [];
    if (Array.isArray(rec.ranges) && rec.ranges.length) return rec.ranges;
    if (rec.open && String(rec.open).indexOf('-') !== -1) return parseDemoTimeRanges(rec.open) || [];
    if (rec.open && rec.close) return [{ open: rec.open, close: rec.close }];
    return [];
  }

  function parseDemoLineCommand(rawText) {
    var norm = normalizeFullWidth(rawText).trim();
    if (!norm) return { type: 'error', error: 'コマンドを入力してください。' };
    if (/^(?:開店予定|シフト一覧|予定確認|営業予定|シフト確認)$/.test(norm)) return { type: 'list' };
    var lines = norm.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var head = lines[0].match(/^(開店解除|シフト解除|開店|営業|シフト|受付|予約枠|休み|休業|閉店|定休|通常|解除)(?:\s+(.*))?$/);
    if (!head) return { type: 'error', error: '先頭に「開店」「休み」「通常」「開店予定」のいずれかを付けてください。' };
    var root = head[1];
    var defAct = /^(?:休み|休業|閉店|定休)$/.test(root) ? 'closed' : (/^(?:開店解除|シフト解除|通常|解除)$/.test(root) ? 'clear' : 'open');
    var body = [];
    if (head[2] && head[2].trim()) body.push({ lineNo: 1, text: head[2].trim(), fallback: defAct });
    for (var i = 1; i < lines.length; i++) body.push({ lineNo: i + 1, text: lines[i], fallback: defAct });
    if (!body.length) return { type: 'error', error: '日付と営業時間（または「休み」）を入力してください。' };

    var todayParts = toJstParts(Date.now());
    var items = [];
    var errs = [];
    body.forEach(function (entry) {
      var txt = entry.text;
      var act = entry.fallback;
      var pf = txt.match(/^(開店解除|シフト解除|開店|営業|シフト|受付|予約枠|休み|休業|閉店|定休|通常|解除)\s+(.*)$/);
      if (pf) {
        act = /^(?:休み|休業|閉店|定休)$/.test(pf[1]) ? 'closed' : (/^(?:開店解除|シフト解除|通常|解除)$/.test(pf[1]) ? 'clear' : 'open');
        txt = pf[2].trim();
      }
      var parts = txt.split(/\s+/).filter(Boolean);
      var dStr = parseFlexDate(parts[0] || '', todayParts);
      if (!dStr) { errs.push(entry.lineNo + '行目: 日付を読み取れません'); return; }
      var rest = parts.slice(1).join(' ').trim();
      if (!rest) {
        if (act === 'closed' || act === 'clear') items.push({ date: dStr, action: act, open: '', close: '', ranges: [] });
        else errs.push(entry.lineNo + '行目: 営業時間を指定してください');
        return;
      }
      if (/^(?:休み|休業|休|閉店|定休|closed)$/i.test(rest)) { items.push({ date: dStr, action: 'closed', open: '', close: '', ranges: [] }); return; }
      if (/^(?:通常|解除|リセット|clear)$/i.test(rest)) { items.push({ date: dStr, action: 'clear', open: '', close: '', ranges: [] }); return; }
      var ranges = parseDemoTimeRanges(rest);
      if (!ranges) { errs.push(entry.lineNo + '行目: 開始・終了時刻を確認してください'); return; }
      if (ranges.length === 1) items.push({ date: dStr, action: 'open', open: ranges[0].open, close: ranges[0].close, ranges: ranges });
      else items.push({ date: dStr, action: 'open', open: ranges.map(function (r) { return r.open + '-' + r.close; }).join(','), close: '', ranges: ranges });
    });
    if (errs.length) return { type: 'error', error: '入力エラーのため反映を中止しました。\n' + errs.join('\n') };
    return { type: 'update', items: items };
  }

  function showLineScheduleReply(text) {
    if (!el.lineScheduleReply) return;
    el.lineScheduleReply.hidden = false;
    el.lineScheduleReply.textContent = text;
  }

  function formatDemoRangesText(rec) {
    return normalizeDemoRanges(rec).map(function (r) { return r.open + '-' + r.close; }).join(' / ');
  }

  function formatDemoUpcomingShifts() {
    var todayStr = toJstParts(Date.now()).dateStr;
    var list = state.demoShifts.filter(function (s) { return s.date >= todayStr; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
    if (!list.length) return '【LINE Reply（0通消費）】\n現在、登録済みの特別開店・臨時休業はありません（通常の曜日設定で受付中です）。';
    return '【LINE Reply（0通消費）】\n【登録済みの開店・休業予定（' + list.length + '件）】\n' + list.map(function (s) {
      return s.status === 'closed' ? ('・' + s.date + ': 臨時休業') : ('・' + s.date + ': 開店 ' + formatDemoRangesText(s));
    }).join('\n');
  }

  function handleSendLineSchedule(overrideText) {
    var cmdText = overrideText !== undefined ? overrideText : (el.lineScheduleInput ? el.lineScheduleInput.value : '');
    if (isDemoMode) {
      var parsed = parseDemoLineCommand(cmdText);
      if (parsed.type === 'list') {
        showLineScheduleReply(formatDemoUpcomingShifts());
        return;
      }
      if (parsed.type === 'error') {
        showLineScheduleReply('【LINE Reply（0通消費）】\n' + parsed.error);
        showOwnerActionMsg('LINE 開店予定コマンドにエラーがあります。', true);
        return;
      }
      var warnings = [];
      parsed.items.forEach(function (item) {
        var idx = -1;
        for (var i = 0; i < state.demoShifts.length; i++) {
          if (state.demoShifts[i].date === item.date) { idx = i; break; }
        }
        if (item.action === 'clear') {
          if (idx >= 0) state.demoShifts.splice(idx, 1);
        } else {
          var rec = { date: item.date, open: item.open || '', close: item.close || '', ranges: item.ranges || [], status: item.action === 'closed' ? 'closed' : 'open' };
          if (idx >= 0) state.demoShifts[idx] = rec;
          else state.demoShifts.push(rec);
        }
        var active = state.demoBookings.filter(function (b) {
          return (b.status === 'pending' || b.status === 'approved') && toJstParts(b.slotStart).dateStr === item.date;
        });
        if (active.length > 0 && item.action === 'closed') {
          warnings.push('⚠️ ' + item.date + ' は既存の予約が ' + active.length + ' 件あります（自動キャンセルされません）。');
        }
      });
      state.ownerShifts = state.demoShifts;
      loadAvailability();
      renderOwnerCalendar();
      var lines = parsed.items.map(function (a) {
        return a.action === 'clear' ? ('・' + a.date + ': 通常設定に戻しました')
          : (a.action === 'closed' ? ('・' + a.date + ': 臨時休業に設定しました') : ('・' + a.date + ': 開店 ' + formatDemoRangesText(a) + ' に設定しました'));
      });
      showLineScheduleReply('【LINE Reply（0通消費）】\n【開店予定を更新しました（' + parsed.items.length + '件）】\n' + lines.join('\n') + (warnings.length ? ('\n\n' + warnings.join('\n')) : ''));
      showOwnerActionMsg('LINE 開店予定（' + parsed.items.length + '件）を空き枠へ反映しました（無料通数 0 消費）。', false);
      return;
    }

    postGas({
      action: 'updateShifts',
      sessionToken: state.ownerSessionToken,
      commandText: cmdText
    }).then(function (res) {
      if (!res || !res.ok) {
        showOwnerActionMsg('開店予定の更新に失敗しました（' + ((res && res.error) || 'error') + '）。', true);
        return;
      }
      loadAvailability();
      refreshOwnerBookings();
      showLineScheduleReply(res.replyText || '更新しました。');
      showOwnerActionMsg('開店予定をスプレッドシートと空き枠へ反映しました。', false);
    });
  }

  /* Owner Monthly Calendar Shift Editor */
  function getDefaultOpenRangeText() {
    var rules = (cfg.schedule && cfg.schedule.weeklyRules) || {};
    var order = ['1', '2', '3', '4', '5', '6', '0'];
    for (var i = 0; i < order.length; i++) {
      var ranges = normalizeDemoRanges(rules[order[i]]);
      if (ranges.length) {
        return ranges.map(function (r) { return r.open + '-' + r.close; }).join(',');
      }
    }
    return '10:00-16:00';
  }

  function getOwnerShiftMap() {
    var map = {};
    var src = isDemoMode ? state.demoShifts : state.ownerShifts;
    (src || []).forEach(function (s) {
      if (s && s.date) map[s.date] = s;
    });
    return map;
  }

  function countActiveBookingsOnDate(dateStr) {
    var list = isDemoMode ? state.demoBookings : state.ownerBookings;
    var cnt = 0;
    (list || []).forEach(function (b) {
      if ((b.status === 'pending' || b.status === 'approved') && toJstParts(b.slotStart).dateStr === dateStr) {
        cnt += 1;
      }
    });
    return cnt;
  }

  function getDateEffectiveSchedule(dateStr, shiftMap) {
    if (Object.prototype.hasOwnProperty.call(shiftMap, dateStr)) {
      var ov = shiftMap[dateStr];
      if (ov.status === 'closed') {
        return { kind: 'override-closed', badge: '臨休', label: '臨時休業（特別設定）', ranges: [] };
      }
      var ovRanges = normalizeDemoRanges(ov);
      return {
        kind: 'override-open',
        badge: ovRanges.length > 1 ? '2部' : '開店',
        label: '特別開店 ' + ovRanges.map(function (r) { return r.open + '-' + r.close; }).join(' / '),
        ranges: ovRanges
      };
    }
    var wd = toJstParts(dateStr + 'T12:00:00+09:00').weekday;
    var wkRule = cfg.schedule && cfg.schedule.weeklyRules ? cfg.schedule.weeklyRules[String(wd)] : null;
    var wkRanges = normalizeDemoRanges(wkRule);
    if (wkRanges.length) {
      return {
        kind: 'weekly-open',
        badge: wkRanges.length > 1 ? '2部' : '通常',
        label: '通常営業 ' + wkRanges.map(function (r) { return r.open + '-' + r.close; }).join(' / '),
        ranges: wkRanges
      };
    }
    return { kind: 'weekly-closed', badge: '定休', label: '通常定休日', ranges: [] };
  }

  function getSelectedCalendarDates() {
    return Object.keys(state.calSelectedDates).filter(function (d) { return state.calSelectedDates[d]; }).sort();
  }

  function updateOwnerCalendarSelectionInfo() {
    if (!el.ownerCalSelectedInfo) return;
    var selected = getSelectedCalendarDates();
    if (!selected.length) {
      el.ownerCalSelectedInfo.textContent = '日付をタップして選択してください（複数選択可）';
      return;
    }
    var shiftMap = getOwnerShiftMap();
    if (selected.length === 1) {
      var d = selected[0];
      var wd = WEEKDAYS_JA[toJstParts(d + 'T12:00:00+09:00').weekday];
      var info = getDateEffectiveSchedule(d, shiftMap);
      var bkCnt = countActiveBookingsOnDate(d);
      el.ownerCalSelectedInfo.textContent =
        d + '（' + wd + '）: ' + info.label + (bkCnt > 0 ? (' ／ 既存予約 ' + bkCnt + '件') : '');
      if (el.ownerCalTimeInput && info.ranges.length) {
        el.ownerCalTimeInput.value = info.ranges.map(function (r) { return r.open + '-' + r.close; }).join(',');
      }
      return;
    }
    var preview = selected.slice(0, 4).map(function (s) { return s.slice(5).replace('-', '/'); }).join('・');
    if (selected.length > 4) preview += ' ほか';
    el.ownerCalSelectedInfo.textContent = '選択中 ' + selected.length + '日（' + preview + '）— 下のボタンで一括反映';
  }

  function renderOwnerCalendar() {
    if (!el.ownerCalGrid || !el.ownerCalMonthLabel) return;
    var year = state.calYear;
    var month = state.calMonth;
    el.ownerCalMonthLabel.textContent = year + '年' + month + '月';
    el.ownerCalGrid.innerHTML = '';

    var firstDayStr = year + '-' + pad2(month) + '-01';
    var firstWeekday = toJstParts(firstDayStr + 'T12:00:00+09:00').weekday;
    var daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    var todayStr = toJstParts(Date.now()).dateStr;
    var shiftMap = getOwnerShiftMap();

    for (var sp = 0; sp < firstWeekday; sp++) {
      var blank = document.createElement('div');
      blank.className = 'cal-spacer';
      blank.setAttribute('aria-hidden', 'true');
      el.ownerCalGrid.appendChild(blank);
    }

    for (var day = 1; day <= daysInMonth; day++) {
      (function (dayNum) {
        var dateStr = year + '-' + pad2(month) + '-' + pad2(dayNum);
        var info = getDateEffectiveSchedule(dateStr, shiftMap);
        var bkCnt = countActiveBookingsOnDate(dateStr);
        var isSelected = Boolean(state.calSelectedDates[dateStr]);
        var isPast = dateStr < todayStr;

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cal-day cal-' + info.kind + (isSelected ? ' is-selected' : '') + (isPast ? ' is-past' : '');
        btn.dataset.date = dateStr;
        btn.setAttribute('aria-pressed', String(isSelected));
        btn.setAttribute('title', dateStr + ' ' + info.label + (bkCnt ? ('（予約' + bkCnt + '件）') : ''));

        var numSpan = document.createElement('span');
        numSpan.className = 'cal-day-num';
        numSpan.textContent = String(dayNum);
        var tagSpan = document.createElement('span');
        tagSpan.className = 'cal-day-tag';
        tagSpan.textContent = info.badge;
        btn.appendChild(numSpan);
        btn.appendChild(tagSpan);

        if (bkCnt > 0) {
          var bkSpan = document.createElement('span');
          bkSpan.className = 'cal-day-bk';
          bkSpan.textContent = '予' + bkCnt;
          btn.appendChild(bkSpan);
        }

        btn.addEventListener('click', function () {
          if (state.calSelectedDates[dateStr]) {
            delete state.calSelectedDates[dateStr];
          } else {
            state.calSelectedDates[dateStr] = true;
          }
          renderOwnerCalendar();
        });

        el.ownerCalGrid.appendChild(btn);
      })(day);
    }

    updateOwnerCalendarSelectionInfo();
  }

  function applyOwnerCalendarAction(action, customRangeText) {
    var selected = getSelectedCalendarDates();
    if (!selected.length) {
      showOwnerActionMsg('先にカレンダーから日付をタップして選択してください。', true);
      return;
    }

    var items = [];
    if (action === 'open') {
      var parsedRanges = parseDemoTimeRanges(normalizeFullWidth(customRangeText || ''));
      if (!parsedRanges || !parsedRanges.length) {
        showOwnerActionMsg('営業時間の形式を確認してください（例: 10:00-16:00 または 10:00-12:00,14:00-17:00）。', true);
        return;
      }
      var openField = parsedRanges.length === 1
        ? parsedRanges[0].open
        : parsedRanges.map(function (r) { return r.open + '-' + r.close; }).join(',');
      var closeField = parsedRanges.length === 1 ? parsedRanges[0].close : '';
      selected.forEach(function (dateStr) {
        items.push({ date: dateStr, action: 'open', open: openField, close: closeField, ranges: parsedRanges });
      });
    } else {
      selected.forEach(function (dateStr) {
        items.push({ date: dateStr, action: action, open: '', close: '', ranges: [] });
      });
    }

    if (isDemoMode) {
      var warnings = [];
      items.forEach(function (item) {
        var idx = -1;
        for (var i = 0; i < state.demoShifts.length; i++) {
          if (state.demoShifts[i].date === item.date) { idx = i; break; }
        }
        if (item.action === 'clear') {
          if (idx >= 0) state.demoShifts.splice(idx, 1);
        } else {
          var rec = { date: item.date, open: item.open || '', close: item.close || '', ranges: item.ranges || [], status: item.action === 'closed' ? 'closed' : 'open' };
          if (idx >= 0) state.demoShifts[idx] = rec;
          else state.demoShifts.push(rec);
        }
        var activeCnt = countActiveBookingsOnDate(item.date);
        if (activeCnt > 0 && item.action === 'closed') {
          warnings.push('⚠️ ' + item.date + ' は既存予約が ' + activeCnt + ' 件あります（自動キャンセルされません）。');
        }
      });
      state.ownerShifts = state.demoShifts;
      state.calSelectedDates = {};
      loadAvailability();
      renderOwnerCalendar();
      showOwnerActionMsg(
        '月間カレンダーから ' + items.length + '日分を更新し、空き枠へ反映しました。' + (warnings.length ? (' ' + warnings.join(' ')) : ''),
        false
      );
      return;
    }

    postGas({
      action: 'updateShifts',
      sessionToken: state.ownerSessionToken,
      items: items
    }).then(function (res) {
      if (!res || !res.ok) {
        showOwnerActionMsg('月間スケジュールの保存に失敗しました（' + ((res && res.error) || 'error') + '）。', true);
        return;
      }
      state.calSelectedDates = {};
      loadAvailability();
      refreshOwnerBookings();
      showOwnerActionMsg(res.replyText || ('月間カレンダーから ' + items.length + '日分を保存しました。'), false);
    }).catch(function () {
      showOwnerActionMsg('通信エラーによりスケジュールを保存できませんでした。', true);
    });
  }

  function computeLocalAvailability(menuId) {
    var menu = null;
    for (var i = 0; i < cfg.menus.length; i++) {
      if (cfg.menus[i].id === menuId) menu = cfg.menus[i];
    }
    if (!menu) return [];

    var sched = cfg.schedule || {};
    var nowMs = Date.now();
    var leadMs = (sched.bookingLeadHours != null ? sched.bookingLeadHours : 24) * 3600000;
    var horizonDays = sched.bookingHorizonDays || 45;
    var intervalMin = sched.slotIntervalMin || 30;
    var bufferAfterMin = sched.bufferAfterMin != null ? sched.bufferAfterMin : 30;
    var blockMin = menu.durationMin + bufferAfterMin;
    var todayJst = toJstParts(nowMs).dateStr;

    var shiftMap = {};
    state.demoShifts.forEach(function (s) { shiftMap[s.date] = s; });

    var activeBookings = state.demoBookings.filter(function (b) {
      return b.status === 'pending' || b.status === 'approved';
    });

    var slots = [];
    for (var offset = 0; offset <= horizonDays; offset++) {
      var dateStr = addDaysJst(todayJst, offset);
      var ranges = [];
      if (Object.prototype.hasOwnProperty.call(shiftMap, dateStr)) {
        ranges = normalizeDemoRanges(shiftMap[dateStr]);
      } else if (sched.weeklyRules) {
        var wd = toJstParts(dateStr + 'T12:00:00+09:00').weekday;
        ranges = normalizeDemoRanges(sched.weeklyRules[String(wd)] || null);
      }
      if (!ranges.length) continue;

      ranges.forEach(function (rg) {
        var openMin = timeToMin(rg.open);
        var closeMin = timeToMin(rg.close);
        for (var t = openMin; t + menu.durationMin <= closeMin; t += intervalMin) {
          var startTime = minToTime(t);
          var endTime = minToTime(t + menu.durationMin);
          var startIso = new Date(dateStr + 'T' + startTime + ':00+09:00').toISOString();
          var endIso = new Date(dateStr + 'T' + endTime + ':00+09:00').toISOString();
          var startMs = new Date(startIso).getTime();
          var blockEndMs = startMs + blockMin * 60000;
          if (startMs < nowMs + leadMs) continue;

          var overlaps = activeBookings.some(function (b) {
            var bStart = new Date(b.slotStart).getTime();
            var bBlockEnd = new Date(b.slotBlockEnd).getTime();
            return startMs < bBlockEnd && blockEndMs > bStart;
          });

          slots.push({
            date: dateStr,
            startTime: startTime,
            endTime: endTime,
            start: startIso,
            end: endIso,
            available: !overlaps
          });
        }
      });
    }
    return slots;
  }

  function postGas(payload) {
    return fetch(cfg.api.publicBookingEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    }).then(function (r) { return r.json(); });
  }

  function loadAvailability() {
    if (isDemoMode) {
      applySlots(computeLocalAvailability(state.selectedMenuId));
      return Promise.resolve();
    }
    var url = cfg.api.publicBookingEndpoint + '?action=availability&menuId=' + encodeURIComponent(state.selectedMenuId);
    return fetch(url)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        applySlots((data && data.slots) || []);
      })
      .catch(function () {
        showFormError('空き枠の読み込みに失敗しました。しばらくしてから再度お試しください。');
      });
  }

  function applySlots(slots) {
    state.slots = slots;
    var dateSeen = {};
    var dates = [];
    slots.forEach(function (s) {
      if (!dateSeen[s.date]) {
        dateSeen[s.date] = true;
        dates.push(s.date);
      }
    });
    state.dates = dates;
    var totalPages = Math.max(1, Math.ceil(state.dates.length / DATES_PER_PAGE));
    if (state.datePage >= totalPages) state.datePage = 0;

    if (!state.selectedDate || state.dates.indexOf(state.selectedDate) === -1) {
      state.selectedDate = state.dates[0] || '';
      state.datePage = 0;
    } else {
      state.datePage = Math.floor(state.dates.indexOf(state.selectedDate) / DATES_PER_PAGE);
    }
    state.selectedSlotStart = '';
    renderDates();
    renderSlots();
  }

  function renderMenus() {
    el.menuList.innerHTML = '';
    cfg.menus.forEach(function (menu) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-option';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(menu.id === state.selectedMenuId));
      btn.dataset.menuId = menu.id;

      var top = document.createElement('div');
      top.className = 'menu-top';
      var nameSpan = document.createElement('span');
      nameSpan.className = 'menu-name';
      nameSpan.textContent = menu.name;
      var priceSpan = document.createElement('span');
      priceSpan.className = 'menu-price';
      priceSpan.textContent = menu.priceDisplay;
      top.appendChild(nameSpan);
      top.appendChild(priceSpan);

      var desc = document.createElement('p');
      desc.className = 'menu-desc';
      desc.textContent = menu.description || '';

      btn.appendChild(top);
      btn.appendChild(desc);
      btn.addEventListener('click', function () {
        state.selectedMenuId = menu.id;
        renderMenus();
        loadAvailability();
      });
      el.menuList.appendChild(btn);
    });
  }

  function renderDates() {
    el.dateTabs.innerHTML = '';
    if (!state.dates.length) {
      el.datePager.hidden = true;
      el.dateTabs.textContent = '現在ご案内できる日程がありません。';
      return;
    }

    var totalPages = Math.max(1, Math.ceil(state.dates.length / DATES_PER_PAGE));
    var startIdx = state.datePage * DATES_PER_PAGE;
    var pageDates = state.dates.slice(startIdx, startIdx + DATES_PER_PAGE);

    el.datePager.hidden = totalPages <= 1;
    if (totalPages > 1) {
      el.datePrevBtn.disabled = state.datePage <= 0;
      el.dateNextBtn.disabled = state.datePage >= totalPages - 1;
      el.datePageLabel.textContent =
        (state.datePage + 1) + ' / ' + totalPages + ' ページ（全 ' + state.dates.length + ' 営業日）';
    }

    pageDates.forEach(function (dateStr) {
      var p = toJstParts(dateStr + 'T12:00:00+09:00');
      var openCount = state.slots.filter(function (s) { return s.date === dateStr && s.available; }).length;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'date-tab';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(dateStr === state.selectedDate));
      btn.dataset.date = dateStr;

      var mainLabel = document.createElement('span');
      mainLabel.textContent = p.shortDate + '（' + WEEKDAYS_JA[p.weekday] + '）';
      var subLabel = document.createElement('span');
      subLabel.className = 'date-tab-sub';
      subLabel.textContent = openCount > 0 ? ('空き ' + openCount) : '満枠';

      btn.appendChild(mainLabel);
      btn.appendChild(subLabel);
      btn.addEventListener('click', function () {
        state.selectedDate = dateStr;
        state.selectedSlotStart = '';
        renderDates();
        renderSlots();
      });
      el.dateTabs.appendChild(btn);
    });
  }

  function renderSlots() {
    el.slotGrid.innerHTML = '';
    var daySlots = state.slots.filter(function (s) { return s.date === state.selectedDate; });
    if (!daySlots.length) {
      el.slotGrid.textContent = '選択中の日程に空き枠がありません。別の日程をお選びください。';
      updateSlotSummary();
      return;
    }
    daySlots.forEach(function (slot) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'slot-btn';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(slot.start === state.selectedSlotStart));
      btn.disabled = !slot.available;
      btn.textContent = slot.available ? slot.startTime : (slot.startTime + ' 満');
      btn.dataset.slotStart = slot.start;
      btn.addEventListener('click', function () {
        state.selectedSlotStart = slot.start;
        renderSlots();
      });
      el.slotGrid.appendChild(btn);
    });
    updateSlotSummary();
  }

  function updateSlotSummary() {
    var menu = getSelectedMenu();
    var matched = null;
    for (var i = 0; i < state.slots.length; i++) {
      if (state.slots[i].start === state.selectedSlotStart) {
        matched = state.slots[i];
        break;
      }
    }
    if (!matched) {
      el.selectedSlotSummary.textContent = 'ご希望の時間枠を選択してください。';
      return;
    }
    var p = toJstParts(matched.date + 'T12:00:00+09:00');
    el.selectedSlotSummary.textContent =
      '選択中: ' + matched.date + '（' + WEEKDAYS_JA[p.weekday] + '） ' +
      matched.startTime + '〜' + matched.endTime + ' ／ ' + menu.name;
  }

  function renderFormFields() {
    el.dynamicFields.innerHTML = '';
    (cfg.formFields || []).forEach(function (field) {
      var group = document.createElement('div');
      group.className = 'form-group';
      var fieldId = 'field-' + field.key;

      var label = document.createElement('label');
      label.setAttribute('for', fieldId);
      label.textContent = field.label;
      if (field.required) {
        var req = document.createElement('span');
        req.className = 'req-mark';
        req.textContent = '必須';
        label.appendChild(req);
      }

      var inputEl;
      if (field.type === 'select') {
        inputEl = document.createElement('select');
        var defOpt = document.createElement('option');
        defOpt.value = '';
        defOpt.textContent = '選択してください';
        inputEl.appendChild(defOpt);
        (field.options || []).forEach(function (optText) {
          var opt = document.createElement('option');
          opt.value = optText;
          opt.textContent = optText;
          inputEl.appendChild(opt);
        });
      } else if (field.type === 'textarea') {
        inputEl = document.createElement('textarea');
        inputEl.rows = 3;
      } else {
        inputEl = document.createElement('input');
        inputEl.type = field.type || 'text';
      }

      inputEl.id = fieldId;
      inputEl.name = field.key;
      if (field.required) inputEl.required = true;
      if (field.placeholder) inputEl.placeholder = field.placeholder;

      group.appendChild(label);
      group.appendChild(inputEl);
      el.dynamicFields.appendChild(group);
    });
  }

  function showFormError(msg) {
    if (!msg) {
      el.formError.hidden = true;
      el.formError.textContent = '';
      return;
    }
    el.formError.hidden = false;
    el.formError.textContent = msg;
  }

  function renderResult(booking) {
    state.lastDisplayCode = booking.displayCode || '';
    if (el.copyCodeBtn) el.copyCodeBtn.textContent = '受付番号をコピー（' + state.lastDisplayCode + '）';
    el.bookingForm.hidden = true;
    el.bookingResult.hidden = false;
    el.resultSummary.innerHTML = '';

    var pStart = toJstParts(booking.slotStart);
    var pEnd = toJstParts(booking.slotEnd);
    var items = [
      ['受付番号', booking.displayCode],
      ['状態', '仮予約（事業者の承認待ち）'],
      ['メニュー', booking.menuName],
      ['希望日時', pStart.dateStr + '（' + WEEKDAYS_JA[pStart.weekday] + '） ' + pStart.timeStr + '〜' + pEnd.timeStr]
    ];
    items.forEach(function (pair) {
      var row = document.createElement('div');
      row.className = 'summary-row';
      var dt = document.createElement('dt');
      dt.textContent = pair[0];
      var dd = document.createElement('dd');
      dd.textContent = pair[1];
      row.appendChild(dt);
      row.appendChild(dd);
      el.resultSummary.appendChild(row);
    });
  }

  function handleBookingSubmit(ev) {
    ev.preventDefault();
    if (state.isSubmitting) return;
    showFormError('');

    var hp = document.getElementById('hp-website');
    if (hp && hp.value) return;

    if (!state.selectedSlotStart) {
      showFormError('ご希望の時間枠を選択してください。');
      return;
    }

    var fd = new FormData(el.bookingForm);
    var name = String(fd.get('name') || '').trim();
    var email = String(fd.get('email') || '').trim();
    var answers = {};

    for (var i = 0; i < (cfg.formFields || []).length; i++) {
      var f = cfg.formFields[i];
      var val = String(fd.get(f.key) || '').trim();
      if (f.required && !val) {
        showFormError('「' + f.label + '」をご入力ください。');
        return;
      }
      if (f.key !== 'name' && f.key !== 'email') {
        answers[f.key] = val;
      }
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showFormError('メールアドレスの形式をご確認のうえ入力してください。');
      return;
    }

    var menu = getSelectedMenu();
    if (isDemoMode) {
      var slotsNow = computeLocalAvailability(menu.id);
      var matched = null;
      for (var s = 0; s < slotsNow.length; s++) {
        if (slotsNow[s].start === state.selectedSlotStart && slotsNow[s].available) {
          matched = slotsNow[s];
          break;
        }
      }
      if (!matched) {
        showFormError('タッチの差でこの枠は埋まりました。別の日時をお選びください。');
        loadAvailability();
        return;
      }
      var bufferAfterMin = (cfg.schedule && cfg.schedule.bufferAfterMin != null) ? cfg.schedule.bufferAfterMin : 30;
      var blockEnd = new Date(new Date(matched.start).getTime() + (menu.durationMin + bufferAfterMin) * 60000).toISOString();
      var code = Math.random().toString(36).slice(2, 7).toUpperCase();
      var id = 'bk_demo_' + Date.now();
      var demoBooking = {
        bookingId: id,
        displayCode: code,
        menuId: menu.id,
        menuName: menu.name,
        slotStart: matched.start,
        slotEnd: matched.end,
        slotBlockEnd: blockEnd,
        status: 'pending',
        version: 1,
        customerName: name,
        customerEmail: email,
        answers: answers,
        approvalToken: 'demo_tok_' + code,
        approvalTokenUsed: false
      };
      state.demoBookings.unshift(demoBooking);
      state.demoLineUsed += 1;
      loadAvailability();
      renderResult(demoBooking);
      return;
    }

    state.isSubmitting = true;
    el.submitBtn.disabled = true;
    var origSubmitLabel = el.submitBtn.textContent;
    el.submitBtn.textContent = '送信しています…';
    postGas({
      action: 'book',
      menuId: menu.id,
      slotStart: state.selectedSlotStart,
      name: name,
      email: email,
      answers: answers,
      website: ''
    }).then(function (res) {
      state.isSubmitting = false;
      el.submitBtn.disabled = false;
      el.submitBtn.textContent = origSubmitLabel;
      if (!res || !res.ok) {
        showFormError(res && res.error === 'slot_taken'
          ? 'タッチの差でこの枠は埋まりました。別の日時をお選びください。'
          : '仮予約の送信に失敗しました（' + ((res && res.error) || 'error') + '）。');
        loadAvailability();
        return;
      }
      res.menuName = menu.name;
      loadAvailability();
      renderResult(res);
    }).catch(function () {
      state.isSubmitting = false;
      el.submitBtn.disabled = false;
      el.submitBtn.textContent = origSubmitLabel;
      showFormError('通信エラーが発生しました。時間を置いて再度お試しください。');
    });
  }

  /* Owner Modal (2-Factor Auth Demo & GAS Admin) */
  function openOwnerModal() {
    el.ownerModal.hidden = false;
    el.ownerLoginError.hidden = true;
    el.ownerActionMessage.hidden = true;
    el.demoPasscodeHint.hidden = !isDemoMode;
    el.ownerShiftSection.hidden = !isDemoMode;
    if (el.ownerLineScheduleSection) el.ownerLineScheduleSection.hidden = !isDemoMode;
    syncOwnerModalView();
  }

  function closeOwnerModal() {
    el.ownerModal.hidden = true;
  }

  function syncOwnerModalView() {
    var authed = Boolean(state.ownerSessionToken);
    el.ownerLoginView.hidden = authed;
    el.ownerAuthedView.hidden = !authed;
    if (authed) {
      loadPendingReviewIfPresent();
      refreshOwnerBookings();
    } else {
      el.ownerReviewFocus.hidden = true;
      el.ownerPasscodeInput.focus();
    }
  }

  function showOwnerActionMsg(text, isError) {
    el.ownerActionMessage.hidden = false;
    el.ownerActionMessage.className = isError ? 'alert alert-error' : 'alert alert-info';
    el.ownerActionMessage.textContent = text;
  }

  function handleOwnerLogin(ev) {
    ev.preventDefault();
    el.ownerLoginError.hidden = true;
    var pass = String(el.ownerPasscodeInput.value || '').trim();

    if (isDemoMode) {
      if (pass !== DEMO_PASSCODE) {
        el.ownerLoginError.hidden = false;
        el.ownerLoginError.textContent = 'パスコードが一致しません（HTTP 401 相当）。';
        return;
      }
      state.ownerSessionToken = 'demo_session_' + Date.now();
      el.ownerPasscodeInput.value = '';
      syncOwnerModalView();
      return;
    }

    postGas({ action: 'adminLogin', passcode: pass })
      .then(function (res) {
        if (!res || !res.ok) {
          el.ownerLoginError.hidden = false;
          el.ownerLoginError.textContent = res && res.status === 429
            ? '連続失敗により一時ロック中です。しばらく時間をおいてお試しください。'
            : '認証に失敗しました（パスコードをご確認ください）。';
          return;
        }
        state.ownerSessionToken = res.sessionToken;
        el.ownerPasscodeInput.value = '';
        syncOwnerModalView();
      })
      .catch(function () {
        el.ownerLoginError.hidden = false;
        el.ownerLoginError.textContent = '認証サーバーとの通信に失敗しました。';
      });
  }

  function buildBookingCardElement(b, overrideToken) {
    var item = document.createElement('article');
    item.className = 'owner-booking-item';

    var head = document.createElement('div');
    head.className = 'owner-booking-head';
    var title = document.createElement('strong');
    title.textContent = b.displayCode + ' — ' + b.customerName + '様';
    var tag = document.createElement('span');
    tag.className = 'state-tag state-' + b.status;
    tag.textContent = b.status === 'pending'
      ? '承認待ち'
      : (b.status === 'approved' ? '確定' : (b.status === 'cancelled' ? 'キャンセル済' : '却下'));
    head.appendChild(title);
    head.appendChild(tag);

    var pStart = toJstParts(b.slotStart);
    var meta = document.createElement('p');
    meta.className = 'muted-small';
    meta.textContent = pStart.dateStr + ' ' + pStart.timeStr + ' ／ ' + b.menuName + (b.customerEmail ? (' ／ ' + b.customerEmail) : '');

    item.appendChild(head);
    item.appendChild(meta);

    var ansObj = b.answers || {};
    var ansKeys = Object.keys(ansObj).filter(function (k) { return String(ansObj[k] || '').trim(); });
    if (ansKeys.length > 0) {
      var ansBox = document.createElement('div');
      ansBox.className = 'owner-answers';
      ansKeys.forEach(function (k) {
        var row = document.createElement('div');
        row.textContent = fieldLabelByKey(k) + ': ' + String(ansObj[k]).trim();
        ansBox.appendChild(row);
      });
      item.appendChild(ansBox);
    }

    var actions = document.createElement('div');
    actions.className = 'owner-booking-actions';

    if (b.status === 'pending') {
      var approveBtn = document.createElement('button');
      approveBtn.type = 'button';
      approveBtn.className = 'btn btn-primary';
      approveBtn.textContent = '承認して確定通知';
      approveBtn.addEventListener('click', function () { decideOwnerBooking(b, 'approve', false, overrideToken); });

      var rejectBtn = document.createElement('button');
      rejectBtn.type = 'button';
      rejectBtn.className = 'btn btn-danger';
      rejectBtn.textContent = '却下する';
      rejectBtn.addEventListener('click', function () { decideOwnerBooking(b, 'reject', false, overrideToken); });

      actions.appendChild(approveBtn);
      actions.appendChild(rejectBtn);
    } else if (b.status === 'approved') {
      var cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-danger';
      cancelBtn.textContent = 'キャンセルして枠を戻す';
      cancelBtn.addEventListener('click', function () { cancelOwnerBooking(b); });
      actions.appendChild(cancelBtn);
      if (isDemoMode) {
        var retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'btn btn-outline';
        retryBtn.textContent = '使用済みトークン再実行テスト';
        retryBtn.addEventListener('click', function () { decideOwnerBooking(b, 'approve', true, overrideToken); });
        actions.appendChild(retryBtn);
      }
    } else if (isDemoMode) {
      var retryBtn2 = document.createElement('button');
      retryBtn2.type = 'button';
      retryBtn2.className = 'btn btn-outline';
      retryBtn2.textContent = '使用済みトークン再実行テスト';
      retryBtn2.addEventListener('click', function () { decideOwnerBooking(b, 'approve', true, overrideToken); });
      actions.appendChild(retryBtn2);
    }

    item.appendChild(actions);
    return item;
  }

  function loadPendingReviewIfPresent() {
    if (!state.pendingReview || !state.pendingReview.token) {
      el.ownerReviewFocus.hidden = true;
      return;
    }
    var reviewToken = state.pendingReview.token;
    var reviewBookingId = state.pendingReview.bookingId;

    if (isDemoMode) {
      var found = null;
      for (var i = 0; i < state.demoBookings.length; i++) {
        if (state.demoBookings[i].bookingId === reviewBookingId && state.demoBookings[i].approvalToken === reviewToken) {
          found = state.demoBookings[i];
          break;
        }
      }
      if (!found || found.approvalTokenUsed || state.demoUsedTokens[reviewToken]) {
        el.ownerReviewFocus.hidden = true;
        showOwnerActionMsg('承認リンクのワンタイムトークンが無効または使用済みです（HTTP 403 相当）。', true);
        return;
      }
      el.ownerReviewFocus.hidden = false;
      el.ownerReviewFocusBody.innerHTML = '';
      el.ownerReviewFocusBody.appendChild(buildBookingCardElement(found, reviewToken));
      return;
    }

    postGas({
      action: 'review',
      sessionToken: state.ownerSessionToken,
      approvalToken: reviewToken
    }).then(function (res) {
      if (!res || !res.ok || !res.booking) {
        el.ownerReviewFocus.hidden = true;
        showOwnerActionMsg('承認リンクを検証できませんでした（' + ((res && res.error) || 'invalid_token') + '）。', true);
        return;
      }
      el.ownerReviewFocus.hidden = false;
      el.ownerReviewFocusBody.innerHTML = '';
      el.ownerReviewFocusBody.appendChild(buildBookingCardElement(res.booking, reviewToken));
    }).catch(function () {
      el.ownerReviewFocus.hidden = true;
    });
  }

  function refreshOwnerBookings() {
    if (isDemoMode) {
      var stopAt = (cfg.approval && cfg.approval.lineQuotaStopThreshold) || 180;
      el.ownerQuotaBadge.textContent =
        'LINE 月間消費（デモ）: ' + state.demoLineUsed + ' / ' + stopAt + '通ガード';
      state.ownerBookings = state.demoBookings;
      state.ownerShifts = state.demoShifts;
      renderOwnerBookings(state.demoBookings);
      renderOwnerCalendar();
      return;
    }
    postGas({ action: 'listAdminBookings', sessionToken: state.ownerSessionToken })
      .then(function (res) {
        if (!res || !res.ok) {
          state.ownerSessionToken = '';
          syncOwnerModalView();
          return;
        }
        state.ownerBookings = res.bookings || [];
        state.ownerShifts = res.shifts || [];
        renderOwnerBookings(state.ownerBookings);
        renderOwnerCalendar();
      });
  }

  function decideOwnerBooking(booking, decision, reuseCheckOnly, explicitApprovalToken) {
    if (isDemoMode) {
      var tok = explicitApprovalToken || booking.approvalToken;
      if (reuseCheckOnly) {
        if (booking.approvalTokenUsed || state.demoUsedTokens[tok]) {
          showOwnerActionMsg('HTTP 403 token_already_used: このワンタイム承認トークンは使用済みのため拒否されました（状態不変）。', true);
          return;
        }
      }
      if (booking.status !== 'pending') {
        showOwnerActionMsg('HTTP 409: この予約はすでに処理済みです（状態不変）。', true);
        return;
      }
      booking.status = decision === 'approve' ? 'approved' : 'rejected';
      booking.approvalTokenUsed = true;
      state.demoUsedTokens[tok] = true;
      booking.version += 1;
      state.demoLineUsed += 1;
      el.ownerReviewFocus.hidden = true;
      loadAvailability();
      refreshOwnerBookings();
      showOwnerActionMsg(
        decision === 'approve'
          ? ('受付番号 ' + booking.displayCode + ' を承認し確定通知を発行しました（ワンタイムトークン即時失効済）。')
          : ('受付番号 ' + booking.displayCode + ' を却下しました。該当枠は空き枠へ戻りました。'),
        false
      );
      return;
    }

    var payload = {
      action: 'decide',
      bookingId: booking.bookingId,
      decision: decision,
      sessionToken: state.ownerSessionToken
    };
    if (explicitApprovalToken) {
      payload.approvalToken = explicitApprovalToken;
    } else if (state.pendingReview && state.pendingReview.bookingId === booking.bookingId && state.pendingReview.token) {
      payload.approvalToken = state.pendingReview.token;
    }

    postGas(payload).then(function (res) {
      if (!res || !res.ok) {
        showOwnerActionMsg('処理できませんでした（' + ((res && res.error) || 'error') + '）。', true);
        return;
      }
      el.ownerReviewFocus.hidden = true;
      if (state.pendingReview && state.pendingReview.bookingId === booking.bookingId) {
        state.pendingReview = null;
      }
      loadAvailability();
      refreshOwnerBookings();
      showOwnerActionMsg('予約ステータスを「' + res.bookingStatus + '」へ更新しました。', false);
    });
  }

  function cancelOwnerBooking(booking) {
    if (isDemoMode) {
      booking.status = 'cancelled';
      booking.approvalTokenUsed = true;
      booking.version += 1;
      loadAvailability();
      refreshOwnerBookings();
      showOwnerActionMsg('受付番号 ' + booking.displayCode + ' をキャンセルし、該当枠を空き枠へ戻しました。', false);
      return;
    }
    postGas({
      action: 'cancel',
      bookingId: booking.bookingId,
      sessionToken: state.ownerSessionToken,
      reason: 'owner_panel_cancel'
    }).then(function (res) {
      if (!res || !res.ok) {
        showOwnerActionMsg('キャンセルできませんでした（' + ((res && res.error) || 'error') + '）。', true);
        return;
      }
      loadAvailability();
      refreshOwnerBookings();
      showOwnerActionMsg(res.replyText || '予約をキャンセルし枠を空きに戻しました。', false);
    });
  }

  function renderOwnerBookings(list) {
    el.ownerBookingList.innerHTML = '';
    if (!list.length) {
      el.ownerBookingList.textContent = '現在、仮予約・予約データはありません。画面から1件仮予約を送信するとここに表示されます。';
      return;
    }

    list.forEach(function (b) {
      var tokenForItem = (state.pendingReview && state.pendingReview.bookingId === b.bookingId)
        ? state.pendingReview.token
        : null;
      el.ownerBookingList.appendChild(buildBookingCardElement(b, tokenForItem));
    });
  }

  function init() {
    // デモ専用 UI は DEMO_LOCAL 時のみ表示（本番 GAS 接続時は顧客画面にデモボタンを出さない）
    el.demoBanner.hidden = !isDemoMode;
    el.openOwnerBtn.hidden = !isDemoMode;
    el.demoResultGuidance.hidden = !isDemoMode;
    el.openOwnerAfterBookBtn.hidden = !isDemoMode;

    if (isDemoMode) {
      var sampleDay = addDaysJst(toJstParts(Date.now()).dateStr, 2);
      var sampleDay2 = addDaysJst(toJstParts(Date.now()).dateStr, 3);
      el.shiftCsvInput.value = 'date,open,close,status\n' + sampleDay + ',11:00,14:00,open';
      if (el.lineScheduleInput) {
        el.lineScheduleInput.value = '開店\n' + sampleDay + ' 11:00-15:00\n' + sampleDay2 + ' 休み';
      }
    }

    renderMenus();
    renderFormFields();
    loadAvailability();

    el.datePrevBtn.addEventListener('click', function () {
      if (state.datePage > 0) {
        state.datePage -= 1;
        state.selectedDate = state.dates[state.datePage * DATES_PER_PAGE] || state.selectedDate;
        state.selectedSlotStart = '';
        renderDates();
        renderSlots();
      }
    });
    el.dateNextBtn.addEventListener('click', function () {
      var totalPages = Math.max(1, Math.ceil(state.dates.length / DATES_PER_PAGE));
      if (state.datePage < totalPages - 1) {
        state.datePage += 1;
        state.selectedDate = state.dates[state.datePage * DATES_PER_PAGE] || state.selectedDate;
        state.selectedSlotStart = '';
        renderDates();
        renderSlots();
      }
    });

    el.bookingForm.addEventListener('submit', handleBookingSubmit);
    if (el.copyCodeBtn) {
      el.copyCodeBtn.addEventListener('click', function () {
        if (!state.lastDisplayCode) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(state.lastDisplayCode).then(function () {
            el.copyCodeBtn.textContent = 'コピーしました（' + state.lastDisplayCode + '）';
          }).catch(function () {
            el.copyCodeBtn.textContent = '受付番号: ' + state.lastDisplayCode;
          });
        } else {
          el.copyCodeBtn.textContent = '受付番号: ' + state.lastDisplayCode;
        }
      });
    }
    el.newBookingBtn.addEventListener('click', function () {
      el.bookingResult.hidden = true;
      el.bookingForm.hidden = false;
      el.bookingForm.reset();
      state.selectedSlotStart = '';
      renderSlots();
    });
    el.openOwnerBtn.addEventListener('click', openOwnerModal);
    el.footerOwnerBtn.addEventListener('click', openOwnerModal);
    el.openOwnerAfterBookBtn.addEventListener('click', openOwnerModal);
    el.closeOwnerModalBtn.addEventListener('click', closeOwnerModal);
    el.ownerLoginForm.addEventListener('submit', handleOwnerLogin);
    el.ownerLogoutBtn.addEventListener('click', function () {
      state.ownerSessionToken = '';
      syncOwnerModalView();
    });
    if (el.ownerCalTimeInput) {
      el.ownerCalTimeInput.value = getDefaultOpenRangeText();
    }
    if (el.ownerCalPrevBtn) {
      el.ownerCalPrevBtn.addEventListener('click', function () {
        state.calMonth -= 1;
        if (state.calMonth < 1) { state.calMonth = 12; state.calYear -= 1; }
        renderOwnerCalendar();
      });
    }
    if (el.ownerCalNextBtn) {
      el.ownerCalNextBtn.addEventListener('click', function () {
        state.calMonth += 1;
        if (state.calMonth > 12) { state.calMonth = 1; state.calYear += 1; }
        renderOwnerCalendar();
      });
    }
    if (el.ownerCalClearSelBtn) {
      el.ownerCalClearSelBtn.addEventListener('click', function () {
        state.calSelectedDates = {};
        renderOwnerCalendar();
      });
    }
    if (el.ownerCalApplyCustomBtn) {
      el.ownerCalApplyCustomBtn.addEventListener('click', function () {
        applyOwnerCalendarAction('open', el.ownerCalTimeInput ? el.ownerCalTimeInput.value : '');
      });
    }
    if (el.ownerCalPresetOpenBtn) {
      el.ownerCalPresetOpenBtn.addEventListener('click', function () {
        var defRange = getDefaultOpenRangeText();
        if (el.ownerCalTimeInput) el.ownerCalTimeInput.value = defRange;
        applyOwnerCalendarAction('open', defRange);
      });
    }
    if (el.ownerCalPresetSplitBtn) {
      el.ownerCalPresetSplitBtn.addEventListener('click', function () {
        if (el.ownerCalTimeInput) el.ownerCalTimeInput.value = '10:00-12:00,14:00-17:00';
        applyOwnerCalendarAction('open', '10:00-12:00,14:00-17:00');
      });
    }
    if (el.ownerCalPresetClosedBtn) {
      el.ownerCalPresetClosedBtn.addEventListener('click', function () {
        applyOwnerCalendarAction('closed');
      });
    }
    if (el.ownerCalPresetClearBtn) {
      el.ownerCalPresetClearBtn.addEventListener('click', function () {
        applyOwnerCalendarAction('clear');
      });
    }

    if (el.sendLineScheduleBtn) {
      el.sendLineScheduleBtn.addEventListener('click', function () {
        handleSendLineSchedule();
      });
    }
    if (el.checkLineScheduleBtn) {
      el.checkLineScheduleBtn.addEventListener('click', function () {
        handleSendLineSchedule('開店予定');
      });
    }
    el.applyShiftCsvBtn.addEventListener('click', function () {
      state.demoShifts = parseShiftCsv(el.shiftCsvInput.value);
      state.ownerShifts = state.demoShifts;
      loadAvailability();
      renderOwnerCalendar();
      showOwnerActionMsg('シフト CSV（' + state.demoShifts.length + '行）を空き枠へ反映しました。', false);
    });

    // URL クエリに ?review=1&bookingId=...&token=... がある場合は保持し、ログイン必須モーダルを開く
    var qs = new URLSearchParams(window.location.search);
    if (qs.get('review') === '1' || qs.get('token')) {
      state.pendingReview = {
        bookingId: qs.get('bookingId') || '',
        token: qs.get('token') || ''
      };
      openOwnerModal();
    }
  }

  init();
})();
