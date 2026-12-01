/* eslint-disable */
// =============================================================================================
// FROZEN ORACLE. DO NOT EDIT TO MAKE THE NEW CODE PASS.
//
// This file is the original Pikachu client (game-src/js/pikachu.js at git commit 1295f1f) with
// only the browser plumbing replaced, so that the new TypeScript engine in
// src/shared/games/pikachu can be compared against the real original, step by step, under the
// same random sequence.
//
// What is VERBATIM (copied line by line, do not touch): every board algorithm, the scoring, the
// level and deadlock flow, the clock, pick / hint / shuffle, the settings constants and
// chooseSize.
// What is REPLACED (marked "STUB" below): the DOM, audio, modal, toast, network sync and timers.
// The only edit inside copied code is `rnd`, which reads the injected `random` instead of
// Math.random so both implementations can be fed one deterministic sequence.
//
// If a differential test fails, the NEW code is wrong (or the behaviour change must be a
// deliberate, documented product decision), never this file.
// =============================================================================================

export function createLegacy(opts) {
'use strict';
var random = opts.random;

/* STUB: the browser globals the original code touches. */
var viewport = { w: opts.viewportW || 1000, h: opts.viewportH || 700, coarse: !!opts.coarse };
var window = {
    PIKA_SETTINGS: opts.settings,
    PIKA_INITIAL_MATRIX: opts.boards || undefined,
    PIKA_ROOM_ID: opts.roomMode ? '1' : '',
    location: { search: '', href: '' },
    matchMedia: function () { return { matches: viewport.coarse }; },
    innerWidth: 1000, innerHeight: 700
};
var fakeNow = 1000;
var performance = { now: function () { return fakeNow; } };
var setInterval = function () { return 1; };
var clearInterval = function () {};
var setTimeout = function () { return 1; };
var clearTimeout = function () {};
var localStorage = { setItem: function () {}, getItem: function () { return null; } };
var log = { sounds: [], toasts: [], modals: [], paths: [], reports: 0 };

/* ----- verbatim: constants, settings, presets, state ----- */
var PW = 42, PH = 52;          // kích thước một ô lưới (toạ độ nội bộ)
var IW = 40, IH = 50;          // kích thước một icon trong sprite
var MAX_SCALE = 1.35;          // không phóng quá to trên màn hình lớn
var TRACK_THICK = 8;           // bề dày thanh thời gian (khớp với CSS)
var LEVELS = 10;
/* Luật ván chơi: mặc định là luật gốc; phòng thi đấu có thể ghi đè qua window.PIKA_SETTINGS. */
function pikaSetting(key, def) {
    var src = window.PIKA_SETTINGS;
    var v = src && typeof src === 'object' ? src[key] : undefined;
    return (typeof v === 'number' && isFinite(v)) ? v : def;
}
var SEC_PER_PIECE = pikaSetting('secPerPiece', 4);     // 16x9 -> 576s, đúng bằng nhịp của bản gốc
var HINT_MAX = pikaSetting('hintLimit', 3);            // số lượt gợi ý cho CẢ VÁN (bàn 1 -> 10), không phải mỗi bàn
var HINT_PENALTY = pikaSetting('hintPenalty', 0);      // điểm trừ mỗi lượt gợi ý
var SHUFFLE_PENALTY = pikaSetting('shufflePenalty', 50); // điểm trừ mỗi lần đổi vị trí
var SHUFFLE_START = pikaSetting('shuffleLimit', 10);   // số lượt đổi vị trí ban đầu
var SHUFFLE_BONUS = pikaSetting('shuffleBonusPerLevel', 1); // lượt đổi vị trí thưởng mỗi bàn

/* Điểm CHUẨN HOÁ theo bàn, không theo số quân. Bàn cờ co theo màn hình nên nếu
   cứ 10 điểm/cặp thì người chơi máy tính (72 cặp) ăn đứt người chơi điện thoại
   ngang (30 cặp) hơn gấp đôi — bảng xếp hạng chung sẽ vô nghĩa. Với cách này,
   ăn xong một bàn luôn đúng 720 điểm và thưởng thời gian tối đa 576, mọi cỡ bàn
   như nhau. Hai số này phải khớp với PIKA_MAX_PER_LEVEL bên leaderboard.php. */
var PTS_LEVEL = pikaSetting('pointsPerLevel', 720);
var PTS_TIME  = pikaSetting('timeBonusMax', 576);

/* Các cỡ bàn khả dụng. Ràng buộc: cols*rows chia hết cho 4 và cols*rows/4 <= 36
   (chỉ có 36 icon). Danh sách có cả dạng nằm ngang lẫn dạng đứng — màn hình dọc
   của điện thoại thừa chiều cao nhưng thiếu chiều ngang, nên bàn nhiều hàng ít
   cột chứa được nhiều quân hơn hẳn ở cùng cỡ ô. */
var PRESETS = [
    [16, 9],            // 144 — máy tính
    [10, 12], [8, 14],  // 120 / 112 — điện thoại dọc
    [14, 8],            // 112
    [12, 9], [9, 12],   // 108
    [16, 6], [12, 8], [8, 12],
    [10, 8], [8, 10],
    [8, 9], [6, 12],
    [12, 5],            // 60 — điện thoại nằm ngang
    [8, 7], [8, 6], [6, 6]
].filter(function (p) { var n = p[0] * p[1]; return n % 4 === 0 && n / 4 <= 36; });

var UU = [0, 0, 1, -1], VV = [1, -1, 0, 0];

/* -------------------------------------------------------------- trạng thái */

var COLS = 16, ROWS = 9;
var MI = COLS + 2, MJ = ROWS + 2;      // ma trận có viền ngoài để đường nối đi vòng
var BW = MI * PW, BH = MJ * PH;        // kích thước bàn cờ theo toạ độ nội bộ
var scale = 1;
var builtW = 0, builtH = 0;            // khung nhìn tại thời điểm dựng bàn hiện tại

var mat = null;                        // ma trận giá trị
var cells = null;                      // ma trận phần tử DOM
var lines = [];                        // 3 vạch vẽ đường nối

var level = 1, blood = SHUFFLE_START, score = 0, best = 0, remainPairs = 0, hintsLeft = 3;
var levelPairs = 0, pairsDone = 0, levelAwarded = 0;   // để chia đều 720 điểm cho số cặp của bàn
var gameStartTs = 0;                                   // mốc tính thời lượng ván, gửi kèm điểm
var firstSel = null, busy = false, gameOver = false;
var soundOn = true;
var sizeMode = 'auto';                 // 'auto' = vừa màn hình | 'full' = ép 16x9 như máy tính

var timeLimit = 0, timeLeft = 0, lastTs = 0, clockId = 0, clockOn = false;

/* STUB: DOM handles. */
var stage = { get clientWidth() { return viewport.w; }, get clientHeight() { return viewport.h; } };
var board = { querySelectorAll: function () { return []; } };
var lastTimeText = '', lastColorStep = -1;
function fakeCell() {
    return { classList: { add: function () {}, remove: function () {}, contains: function () { return false; } }, style: {} };
}

/* ----- verbatim: board algorithms (only `rnd` is changed to use the injected source) ----- */
function rnd(n) { return Math.floor(random() * n); }

function createSeededRandom(seed) {
    var s = (seed | 0) || 123456789;
    return function () {
        s = (s + 0x6d2b79f5) | 0;
        var t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function cloneMatrix(m) {
    if (!m || !Array.isArray(m)) return null;
    var out = new Array(m.length);
    for (var i = 0; i < m.length; i++) {
        out[i] = Array.isArray(m[i]) ? m[i].slice() : [];
    }
    return out;
}

function getSeededMatrix(seed) {
    var random = createSeededRandom(seed);
    var a = newMatrix();
    var total = COLS * ROWS, kinds = total / 4, remain = total;
    for (var k = 1; k <= kinds; k++) {
        for (var t = 0; t < 4; t++) {
            var key = Math.floor(random() * remain--) + 1, placed = false;
            for (var i = 1; i <= COLS && !placed; i++) {
                for (var j = 1; j <= ROWS; j++) {
                    if (a[i][j] === 0 && --key === 0) { a[i][j] = k; placed = true; break; }
                }
            }
        }
    }
    return a;
}

function getLevelMatrix(lvl) {
    if (window.PIKA_INITIAL_MATRIX && Array.isArray(window.PIKA_INITIAL_MATRIX)) {
        // Mảng 3 chiều: 10 map cho 10 level [map1, map2, ..., map10]
        if (Array.isArray(window.PIKA_INITIAL_MATRIX[0]) && Array.isArray(window.PIKA_INITIAL_MATRIX[0][0])) {
            var idx = lvl - 1;
            if (idx >= 0 && idx < window.PIKA_INITIAL_MATRIX.length) {
                return cloneMatrix(window.PIKA_INITIAL_MATRIX[idx]);
            }
            // Lv 11 trở lên: ngẫu nhiên
            return getNewMatrix();
        }
        // Dự phòng ma trận 2D đơn lẻ
        if (lvl === 1) {
            return cloneMatrix(window.PIKA_INITIAL_MATRIX);
        }
    }
    // Dự phòng phòng chơi có map seed
    if (getActiveRoomId() && window.PIKA_ROOM_SEED) {
        if (lvl <= 10) {
            return getSeededMatrix(window.PIKA_ROOM_SEED + (lvl - 1));
        }
        return getNewMatrix();
    }
    // Chơi đơn hoặc qua level 10: ngẫu nhiên
    return getNewMatrix();
}

function newMatrix() {
    var a = new Array(MI), i, j;
    for (i = 0; i < MI; i++) { a[i] = new Array(MJ); for (j = 0; j < MJ; j++) a[i][j] = 0; }
    return a;
}

function Point(x, y) { this.x = x; this.y = y; }
function Rect(x, y, w, h) { this.x = x; this.y = y; this.width = w; this.height = h; }
function inside(i, j) { return i >= 0 && i < MI && j >= 0 && j < MJ; }
function swap(a, i1, j1, i2, j2) { var t = a[i1][j1]; a[i1][j1] = a[i2][j2]; a[i2][j2] = t; }

function getNewMatrix() {
    var a = newMatrix();
    var total = COLS * ROWS, kinds = total / 4, remain = total;
    for (var k = 1; k <= kinds; k++) {
        for (var t = 0; t < 4; t++) {
            var key = rnd(remain--) + 1, placed = false;
            for (var i = 1; i <= COLS && !placed; i++) {
                for (var j = 1; j <= ROWS; j++) {
                    if (a[i][j] === 0 && --key === 0) { a[i][j] = k; placed = true; break; }
                }
            }
        }
    }
    return a;
}

/* BFS tối đa 2 lần rẽ — giữ nguyên logic bản gốc */
function checkPath(a, i1, j1, i2, j2) {
    if (i1 === i2 && j1 === j2) return null;
    if (a[i1][j1] === 0 || a[i2][j2] === 0) return null;
    if (a[i1][j1] !== a[i2][j2]) return null;

    var cap = MI * MJ + 4, queue = new Array(cap), i, j, t;
    for (i = 0; i < cap; i++) queue[i] = new Point(0, 0);

    var dad = new Array(MI), count = new Array(MI);
    for (i = 0; i < MI; i++) {
        dad[i] = new Array(MJ); count[i] = new Array(MJ);
        for (j = 0; j < MJ; j++) { dad[i][j] = new Point(-1, -1); count[i][j] = 0; }
    }

    var first = 0, last = 0;
    queue[0].x = i1; queue[0].y = j1;
    dad[i1][j1].x = -2;

    var canGo = [], p = [], q = [];
    while (first <= last) {
        i = queue[first].x; j = queue[first].y; first++;
        for (t = 0; t < 4; t++) { canGo[t] = true; p[t] = i; q[t] = j; }
        do {
            for (t = 0; t < 4; t++) {
                if (!canGo[t]) continue;
                p[t] += UU[t]; q[t] += VV[t];
                if (!inside(p[t], q[t])) { canGo[t] = false; continue; }
                if (p[t] === i2 && q[t] === j2) {
                    dad[p[t]][q[t]].x = i; dad[p[t]][q[t]].y = j;
                    return buildPath(dad, i2, j2);
                }
                if (a[p[t]][q[t]] > 0) { canGo[t] = false; continue; }
                if (dad[p[t]][q[t]].x !== -1) continue;
                if (count[i][j] === 2) continue;
                last++;
                queue[last].x = p[t]; queue[last].y = q[t];
                dad[p[t]][q[t]].x = i; dad[p[t]][q[t]].y = j;
                count[p[t]][q[t]] = count[i][j] + 1;
            }
        } while (canGo[0] || canGo[1] || canGo[2] || canGo[3]);
    }
    return null;
}

function buildPath(dad, i, j) {
    var list = [], p, q;
    do {
        list.push(new Point(i, j));
        p = dad[i][j].x; q = dad[i][j].y;
        i = p; j = q;
    } while (i !== -2);
    return list;
}

function findTwin(a, i1, j1) {
    var cap = MI * MJ + 4, queue = new Array(cap), i, j, t;
    for (i = 0; i < cap; i++) queue[i] = new Point(0, 0);

    var cx = new Array(MI), count = new Array(MI);
    for (i = 0; i < MI; i++) {
        cx[i] = new Array(MJ); count[i] = new Array(MJ);
        for (j = 0; j < MJ; j++) { cx[i][j] = true; count[i][j] = 0; }
    }

    var first = 0, last = 0;
    queue[0].x = i1; queue[0].y = j1;
    cx[i1][j1] = false;

    var canGo = [], p = [], q = [];
    while (first <= last) {
        i = queue[first].x; j = queue[first].y; first++;
        for (t = 0; t < 4; t++) { canGo[t] = true; p[t] = i; q[t] = j; }
        do {
            for (t = 0; t < 4; t++) {
                if (!canGo[t]) continue;
                p[t] += UU[t]; q[t] += VV[t];
                if (!inside(p[t], q[t])) { canGo[t] = false; continue; }
                if (a[p[t]][q[t]] === a[i1][j1] && cx[p[t]][q[t]]) return new Point(p[t], q[t]);
                if (a[p[t]][q[t]] > 0) { canGo[t] = false; continue; }
                if (!cx[p[t]][q[t]]) continue;
                if (count[i][j] === 2) continue;
                last++;
                queue[last].x = p[t]; queue[last].y = q[t];
                cx[p[t]][q[t]] = false;
                count[p[t]][q[t]] = count[i][j] + 1;
            }
        } while (canGo[0] || canGo[1] || canGo[2] || canGo[3]);
    }
    return null;
}

function isEnd(a) {
    for (var i = 1; i <= COLS; i++)
        for (var j = 1; j <= ROWS; j++)
            if (a[i][j] > 0 && findTwin(a, i, j) !== null) return false;
    return true;
}

function findCheat(a) {
    var b = [], c = [], k = 0, i, j;
    for (i = 1; i <= COLS; i++)
        for (j = 1; j <= ROWS; j++)
            if (a[i][j] > 0) { b[k] = i; c[k] = j; k++; }
    mixPair(b, c, k);
    for (i = 0; i < k - 1; i++)
        for (j = k - 1; j > i; j--)
            if (checkPath(a, b[i], c[i], b[j], c[j]) !== null)
                return new Rect(b[i], c[i], b[j], c[j]);
    return null;
}

function permutation(n) {
    var a = new Array(n), i, k, t;
    for (i = 0; i < n; i++) a[i] = n;
    var j = n;
    for (i = 0; i < n; i++) {
        k = rnd(j--) + 1; t = 0;
        while (k > 0) { if (a[t++] === n) k--; }
        a[t - 1] = i;
    }
    return a;
}

function mixArray(a, n) {
    var b = permutation(n), c = [], i;
    for (i = 0; i < n; i++) c[i] = a[b[i]];
    for (i = 0; i < n; i++) a[i] = c[i];
}

function mixPair(a, aa, n) {
    var b = permutation(n), c = [], i;
    for (i = 0; i < n; i++) c[i] = a[b[i]];
    for (i = 0; i < n; i++) a[i] = c[i];
    for (i = 0; i < n; i++) c[i] = aa[b[i]];
    for (i = 0; i < n; i++) aa[i] = c[i];
}

/* Xáo lại các quân còn sống, đảm bảo luôn tồn tại ít nhất một cặp đi được */
function repairMatrix(a) {
    var b = [], i, j, k = 0;
    for (i = 1; i <= COLS; i++)
        for (j = 1; j <= ROWS; j++)
            if (a[i][j] > 0) b[k++] = a[i][j];
    if (k < 2) return;

    mixArray(b, k);
    k = 0;
    for (i = 1; i <= COLS; i++)
        for (j = 1; j <= ROWS; j++)
            if (a[i][j] > 0) a[i][j] = b[k++];

    var tmp = newMatrix();
    for (i = 0; i < MI; i++)
        for (j = 0; j < MJ; j++)
            tmp[i][j] = a[i][j] > 0 ? 1 : 0;

    var rect = findCheat(tmp);
    if (!rect) return;

    var u = 0, v = 0, found = false;
    for (i = 1; i <= COLS && !found; i++) {
        for (j = 1; j <= ROWS; j++) {
            if ((i !== rect.x || j !== rect.y) && a[i][j] === a[rect.x][rect.y]) {
                u = i; v = j; found = true; break;
            }
        }
    }
    if (found) swap(a, rect.width, rect.height, u, v);
}

/* Trọng lực theo màn: từ màn 2 trở đi các quân bị dồn về một phía sau mỗi cặp */
function fixZone(a, i1, j1, i2, j2, vec) {
    var i, j, p, q, stop;
    do {
        stop = true;
        for (i = i1; i <= i2; i++) {
            for (j = j1; j <= j2; j++) {
                if (a[i][j] > 0) {
                    p = i + UU[vec]; q = j + VV[vec];
                    if (p >= 1 && p <= COLS && q >= 1 && q <= ROWS && a[p][q] === 0) {
                        swap(a, i, j, p, q); stop = false;
                    }
                }
            }
        }
    } while (!stop);
}

function fixMatrix(a, type) {
    var hc = Math.floor(COLS / 2), hr = Math.ceil(ROWS / 2);
    var t = ((type - 1) % 9) + 1;
    if (t === 1) return;
    if (t === 2)      fixZone(a, 1, 1, COLS, ROWS, 0);
    else if (t === 3) fixZone(a, 1, 1, COLS, ROWS, 1);
    else if (t === 4) fixZone(a, 1, 1, COLS, ROWS, 3);
    else if (t === 5) fixZone(a, 1, 1, COLS, ROWS, 2);
    else if (t === 6) { fixZone(a, 1, hr, COLS, ROWS, 0); fixZone(a, 1, 1, COLS, hr - 1, 1); }
    else if (t === 7) { fixZone(a, 1, hr, COLS, ROWS, 1); fixZone(a, 1, 1, COLS, hr - 1, 0); }
    else if (t === 8) { fixZone(a, 1, 1, hc, ROWS, 3); fixZone(a, hc + 1, 1, COLS, ROWS, 2); }
    else if (t === 9) { fixZone(a, 1, 1, hc, ROWS, 2); fixZone(a, hc + 1, 1, COLS, ROWS, 3); }
}

function chooseSize() {
    if (getActiveRoomId() || window.PIKA_INITIAL_MATRIX || sizeMode === 'full') return [16, 9];        // người chơi tự chọn bàn đầy đủ như máy tính hoặc thi đấu phòng

    /* #timeTrack nay la anh em cua #stage nen so do cua stage da tru san cho no */
    var aw = Math.max(stage.clientWidth, 120), ah = Math.max(stage.clientHeight, 120);

    var coarse = window.matchMedia('(pointer: coarse)').matches;
    var minPiece = coarse ? 30 : 24;                // ngón tay cần ô to hơn con trỏ chuột

    /* Trong số các bàn còn tap được, lấy bàn NHIỀU QUÂN NHẤT (không phải bàn đầu
       tiên vừa đủ) — nếu bằng nhau thì lấy bàn có ô to hơn. */
    var pick = null, pickCount = -1, pickSize = -1;
    var fallback = null, fallbackSize = -1;

    for (var n = 0; n < PRESETS.length; n++) {
        var c = PRESETS[n][0], r = PRESETS[n][1];
        var k = Math.min(aw / ((c + 2) * PW), ah / ((r + 2) * PH));
        var size = k * PW, count = c * r;

        if (size >= minPiece && (count > pickCount || (count === pickCount && size > pickSize))) {
            pick = PRESETS[n]; pickCount = count; pickSize = size;
        }
        if (size > fallbackSize) { fallbackSize = size; fallback = PRESETS[n]; }
    }
    return pick || fallback;
}

/* STUB: buildBoard keeps only the size bookkeeping of the original (no DOM building). */
function buildBoard(cols, rows) {
    COLS = cols; ROWS = rows;
    MI = COLS + 2; MJ = ROWS + 2;
    BW = MI * PW; BH = MJ * PH;
    lines = [];
    cells = new Array(MI);
    var i, j;
    for (i = 0; i < MI; i++) {
        cells[i] = new Array(MJ);
        for (j = 0; j < MJ; j++) cells[i][j] = null;
    }
    for (i = 1; i <= COLS; i++) for (j = 1; j <= ROWS; j++) cells[i][j] = fakeCell();
}

/* ----- verbatim: applyMatrix ----- */
function applyMatrix() {
    for (var i = 1; i <= COLS; i++) {
        for (var j = 1; j <= ROWS; j++) {
            var el = cells[i][j], v = mat[i][j];
            el.classList.remove('sel', 'hint');
            if (v === 0) {
                el.classList.add('hidden');
            } else {
                el.classList.remove('hidden');
                el.style.backgroundPosition = (-(v - 1) * IW) + 'px 0';
            }
        }
    }
    firstSel = null;
}

/* STUBS: presentation and side effects. */
function updateHud() {}
function updateHints() {}
function pickTheme() {}
function hideLines() {}
function drawPath(list) { log.paths.push(list); }
function renderTime() {}
function saveBest() {}
function syncRoomProgress() {}
function play(kind) { log.sounds.push(kind); }
function toast(msg) { log.toasts.push(msg); }
/* Mirrors the clock side effect of the original showModal (the clock pauses while a modal is open). */
function showModal(title, html, actions, withBoard) {
    var wasRunning = clockOn;
    clockOn = false;
    log.modals.push({ title: title, html: html, actions: actions, wasRunning: wasRunning });
}

/* ----- verbatim: game flow (newGame ... timeUp) ----- */
function newGame() {
    pickTheme();
    var p = chooseSize();
    if (!cells || p[0] !== COLS || p[1] !== ROWS) buildBoard(p[0], p[1]);
    level = 1; blood = SHUFFLE_START; score = 0; gameOver = false;
    hintsLeft = HINT_MAX; updateHints();
    gameStartTs = Date.now();
    play('start');
    startLevel();
}

function getRoomRemainingTime() {
    var activeRoomId = getActiveRoomId();
    var isSpec = (new URLSearchParams(window.location.search).get('spectate') || '').trim();
    if (!activeRoomId || isSpec) return null;
    var durMins = Number(window.PIKA_ROOM_DURATION) || 0;
    var startedAt = window.PIKA_ROOM_STARTED_AT || '';
    if (durMins <= 0 || !startedAt) return null;
    var startMs = new Date(startedAt).getTime();
    if (isNaN(startMs)) return null;
    var totalSec = durMins * 60;
    var leftSec = Math.max(0, (startMs + totalSec * 1000 - (Date.now() + PIKA_CLOCK_OFFSET)) / 1000);
    return { totalSec: totalSec, leftSec: leftSec };
}

function startLevel() {
    var p = chooseSize();
    if (p[0] !== COLS || p[1] !== ROWS) buildBoard(p[0], p[1]);

    mat = getLevelMatrix(level);
    remainPairs = COLS * ROWS / 2;
    levelPairs = remainPairs; pairsDone = 0; levelAwarded = 0;
    busy = false; firstSel = null;
    hideLines();
    applyMatrix();
    updateHud();

    // Thanh thời gian luôn là thời gian của từng bàn (reset mỗi bàn); đồng hồ phòng chạy ngầm trong tick()
    timeLimit = COLS * ROWS * SEC_PER_PIECE;
    timeLeft = timeLimit;
    renderTime();
    startClock();
    syncRoomProgress();
}

function afterMatch() {
    hideLines();

    /* Cộng theo tỉ lệ đã hoàn thành rồi trừ phần đã cộng: điểm luôn là số nguyên
       và ăn hết bàn thì tổng đúng bằng PTS_LEVEL, không lệch do làm tròn. */
    pairsDone++;
    var target = Math.round(PTS_LEVEL * pairsDone / levelPairs);
    score += target - levelAwarded;
    levelAwarded = target;

    remainPairs--;
    if (score > best) { best = score; saveBest(); }
    updateHud();

    if (remainPairs === 0) { stopClock(); busy = false; syncRoomProgress(); nextLevel(); return; }

    if (level > 1) { fixMatrix(mat, level); applyMatrix(); }
    busy = false;

    if (isEnd(mat)) deadlock();
    syncRoomProgress();
}

function nextLevel() {
    var bonus = timeLimit > 0 ? Math.round(PTS_TIME * timeLeft / timeLimit) : 0;
    score += bonus;
    if (score > best) { best = score; saveBest(); }

    var isRoom = Boolean(getActiveRoomId());
    if (!isRoom && level >= LEVELS) {
        updateHud();
        gameOver = true;
        reportScore();
        showModal('🏆 Hoàn thành!', 'Bạn đã qua hết ' + LEVELS + ' bàn. Tổng điểm: <b>' + score + '</b>',
            [{ label: 'Chơi lại', fn: newGame }, { label: 'Đóng', ghost: true, fn: null }], true);
        return;
    }

    level++;
    blood += SHUFFLE_BONUS;
    updateHud();                       // cập nhật sau khi tăng, để HUD sau lưng hộp thoại không hiện số cũ
    showModal('Qua bàn ' + (level - 1), 'Thưởng thời gian: <b>+' + bonus + '</b> điểm.<br>Tổng điểm: <b>' + score + '</b>',
        [{ label: 'Bàn tiếp theo', fn: startLevel }]);
}

/* Gửi điểm lên bảng xếp hạng. Gọi ở cả ba đường kết thúc ván: hết giờ,
   hết lượt đổi, và hoàn thành 9 bàn. */
function reportScore() {
    if (!window.PikaLB) return;
    /* Không gửi ván 0 điểm. Hết giờ mà chưa ăn cặp nào thì chẳng có gì để xếp
       hạng, gửi lên chỉ làm bảng lúc mới mở đầy những dòng "0 điểm". */
    if (score <= 0) return;
    window.PikaLB.gameOver({
        score: score,
        level: level,
        cols: COLS,
        rows: ROWS,
        duration: Math.max(0, Math.round((Date.now() - gameStartTs) / 1000))
    });
}

function deadlock() {
    blood--;
    updateHud();
    if (blood <= 0) {
        stopClock();
        gameOver = true;
        play('lose');
        reportScore();
        showModal('Hết lượt đổi', 'Không còn cặp nào ghép được và bạn đã hết lượt đổi.<br>Điểm: <b>' + score + '</b>',
            [{ label: 'Chơi lại', fn: newGame }, { label: 'Đóng', ghost: true, fn: null }], true);
    } else {
        play('start');
        repairMatrix(mat);
        applyMatrix();
        toast('Không còn cặp nào — đã tự đổi vị trí (còn ' + blood + ' lượt)');
    }
}

function timeUp() {
    stopClock();
    gameOver = true;
    play('lose');
    reportScore();
    var activeRoomId = getActiveRoomId();
    if (activeRoomId && !spectateUser) {
        syncRoomProgress();
        isMatchFinishedRedirect = true;
        window.location.href = '/rooms/' + activeRoomId;
        return;
    }
    showModal('Hết giờ', 'Thời gian của bàn ' + level + ' đã hết.<br>Điểm: <b>' + score + '</b>',
        [{ label: 'Chơi lại', fn: newGame }, { label: 'Đóng', ghost: true, fn: null }], true);
}

/* ----- verbatim: clock ----- */
var CLOCK_MS = 250;

function startClock() {
    lastTs = 0;
    clockOn = true;
    if (!clockId) clockId = setInterval(tick, CLOCK_MS);
}

function stopClock() {
    clockOn = false;
    if (clockId) { clearInterval(clockId); clockId = 0; }
}

function tick() {
    // Đồng hồ phòng chạy ẩn: hết giờ phòng thì kết thúc trận
    var roomTimer = getRoomRemainingTime();
    if (roomTimer && roomTimer.leftSec <= 0) { timeLeft = 0; renderTime(); timeUp(); return; }

    var ts = performance.now();
    if (!clockOn) { lastTs = ts; return; }
    if (!lastTs) { lastTs = ts; return; }

    var dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (dt > 1) dt = 1;                       // vừa quay lại tab: không trừ dồn một cục

    timeLeft -= dt;
    if (timeLeft <= 0) { timeLeft = 0; renderTime(); timeUp(); return; }
    renderTime();
}

/* ----- verbatim: interaction ----- */
function select(i, j) {
    firstSel = { i: i, j: j };
    cells[i][j].classList.add('sel');
    syncRoomProgress();
}

function clearSelect() {
    if (firstSel) cells[firstSel.i][firstSel.j].classList.remove('sel');
    firstSel = null;
}

function pick(i, j) {
    if (busy || gameOver || !mat) return;
    if (i < 1 || i > COLS || j < 1 || j > ROWS) return;
    if (mat[i][j] === 0) return;

    if (!firstSel) { play('select'); select(i, j); return; }

    if (firstSel.i === i && firstSel.j === j) { clearSelect(); syncRoomProgress(); return; }   // chạm lại để bỏ chọn

    var list = checkPath(mat, firstSel.i, firstSel.j, i, j);
    if (!list) {
        play('wrong');
        clearSelect();
        select(i, j);                                                     // chọn luôn quân vừa chạm
        return;
    }

    busy = true;
    play('match');
    var a = firstSel;
    clearSelect();
    mat[a.i][a.j] = 0; mat[i][j] = 0;
    cells[a.i][a.j].classList.remove('hint');
    cells[i][j].classList.remove('hint');
    cells[a.i][a.j].classList.add('hidden');
    cells[i][j].classList.add('hidden');
    drawPath(list);
    syncRoomProgress(list);
    setTimeout(afterMatch, 200);
}

function doHint() {
    if (busy || gameOver || !mat) return;
    if (hintsLeft <= 0) { toast('Hết lượt gợi ý — mỗi ván chỉ có ' + HINT_MAX + ' lượt'); return; }

    var old = board.querySelectorAll('.piece.hint');
    for (var n = 0; n < old.length; n++) old[n].classList.remove('hint');

    var rect = findCheat(mat);
    if (!rect) { toast('Không tìm được cặp nào'); return; }   // không tìm ra thì không trừ lượt

    hintsLeft--;
    if (HINT_PENALTY > 0) { score -= HINT_PENALTY; updateHud(); }
    updateHints();
    if (hintsLeft === 0) toast('Đây là lượt gợi ý cuối cùng của ván');

    var a = cells[rect.x][rect.y], b = cells[rect.width][rect.height];
    a.classList.add('hint'); b.classList.add('hint');
    setTimeout(function () { a.classList.remove('hint'); b.classList.remove('hint'); }, 1200);
}

function doShuffle() {
    if (busy || gameOver || !mat) return;
    if (blood <= 0) { toast('Bạn đã hết lượt đổi vị trí'); return; }
    blood--;
    score -= SHUFFLE_PENALTY;
    play('start');
    repairMatrix(mat);
    applyMatrix();
    updateHud();
    toast('Đã đổi vị trí (-' + SHUFFLE_PENALTY + ' điểm, còn ' + blood + ' lượt)');
    syncRoomProgress();
}

function setSizeMode(m) {
    sizeMode = m;
    try { localStorage.setItem('pikachu.size', m); } catch (e) {}
    startLevel();                      // dựng lại bàn với cỡ mới, giữ điểm và số bàn
}

/* ----- verbatim: room detection ----- */
var roomSyncTimer = 0, lastPathSent = null, lastPathTs = 0, lastSpectatePathTs = 0;
var isMatchFinishedRedirect = false, unloadBound = false, spectateEliminatedShown = false;
var syncInFlight = false, pendingSync = false;
var urlParams = new URLSearchParams(window.location.search);
var spectateUser = (urlParams.get('spectate') || '').trim();
if (!/^[\p{L}\p{N}][\p{L}\p{N}_.'-]{1,22}[\p{L}\p{N}]$/u.test(spectateUser)) spectateUser = '';
function getActiveRoomId() {
    var queryId = urlParams.has('spectate') ? urlParams.get('roomId') : '';
    var id = (queryId || window.PIKA_ROOM_ID || '').toString().trim();
    return (id === '0' || !id) ? '' : id;
}

/* ----- test API ----- */
function clone(m) { return m ? JSON.parse(JSON.stringify(m)) : m; }

/* Pushes the fake clock forward by `ms` and runs one tick; primes lastTs like the real timer. */
function tickMs(ms) {
    if (!lastTs) tick();
    fakeNow += ms;
    tick();
}

return {
    log: log,
    state: function () {
        return {
            level: level, blood: blood, score: score, best: best, hintsLeft: hintsLeft,
            remainPairs: remainPairs, levelPairs: levelPairs, pairsDone: pairsDone, levelAwarded: levelAwarded,
            timeLimit: timeLimit, timeLeft: timeLeft, mat: clone(mat), firstSel: firstSel ? { i: firstSel.i, j: firstSel.j } : null,
            busy: busy, gameOver: gameOver, cols: COLS, rows: ROWS, clockOn: clockOn
        };
    },
    setViewport: function (w, h, coarse) { viewport.w = w; viewport.h = h; viewport.coarse = !!coarse; },
    /* Sets the board dimensions used by the stand-alone algorithms (what buildBoard does). */
    setDims: function (c, r) { buildBoard(c, r); },
    setMat: function (m) { mat = m; },
    setBest: function (b) { best = b; },
    chooseSize: chooseSize,
    newGame: newGame,
    startLevel: startLevel,
    pick: pick,
    afterMatch: afterMatch,
    doHint: doHint,
    doShuffle: doShuffle,
    setSizeMode: setSizeMode,
    tickMs: tickMs,
    /* Clicks a button of the most recent modal (the level-cleared "next level" button is index 0). */
    clickModal: function (idx) {
        var m = log.modals[log.modals.length - 1];
        var a = m.actions[idx];
        if (a.fn) a.fn(); else if (m.wasRunning) { lastTs = 0; clockOn = true; }
    },
    /* The visibilitychange handler of the original boot(), with the modal state passed in. */
    visibility: function (hidden, modalOpen) {
        if (hidden) clockOn = false;
        else if (!gameOver && !modalOpen && mat) { lastTs = 0; clockOn = true; }
    },
    algo: {
        newMatrix: newMatrix, getNewMatrix: getNewMatrix, getSeededMatrix: getSeededMatrix,
        checkPath: checkPath, findTwin: findTwin, isEnd: isEnd, findCheat: findCheat,
        permutation: permutation, mixArray: mixArray, mixPair: mixPair, repairMatrix: repairMatrix,
        fixZone: fixZone, fixMatrix: fixMatrix, createSeededRandom: createSeededRandom, PRESETS: PRESETS
    }
};
}
