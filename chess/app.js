/* ==========================================================================
   Nick's Gambit — chess, peer to peer
   UI, clocks, replay, local/bot games and PeerJS/WebRTC networking.
   ========================================================================== */
(function () {
    'use strict';

    const Engine = window.ChessEngine;
    if (!Engine) {
        document.body.innerHTML = '<p style="padding:24px;font-family:sans-serif">The chess engine failed to load.</p>';
        return;
    }

    const $ = id => document.getElementById(id);
    const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

    const FILES = 'abcdefgh';
    const PIECE_NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
    const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    const CHESS_ASSET_BASE = './assets/';
    const PIECE_BASE = CHESS_ASSET_BASE + 'pieces/';
    const STICKER_BASE = CHESS_ASSET_BASE + 'stickers/';
    const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const MAX_CLOCK_MS = 24 * 60 * 60 * 1000;
    const HOST_GRACE_MS = 45000;
    const GUEST_RECONNECT_MS = 30000;
    const PEER_OPTIONS = {
        debug: 0,
        config: {
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' },
                { urls: 'stun:global.stun.twilio.com:3478' }
            ]
        }
    };

    const TC_PRESETS = [
        { label: '1 + 0', kind: 'Bullet', base: 1, inc: 0 },
        { label: '2 + 1', kind: 'Bullet', base: 2, inc: 1 },
        { label: '3 + 0', kind: 'Blitz', base: 3, inc: 0 },
        { label: '3 + 2', kind: 'Blitz', base: 3, inc: 2 },
        { label: '5 + 0', kind: 'Blitz', base: 5, inc: 0 },
        { label: '5 + 3', kind: 'Blitz', base: 5, inc: 3 },
        { label: '10 + 0', kind: 'Rapid', base: 10, inc: 0 },
        { label: '10 + 5', kind: 'Rapid', base: 10, inc: 5 },
        { label: '15 + 10', kind: 'Rapid', base: 15, inc: 10 },
        { label: '30 + 0', kind: 'Classical', base: 30, inc: 0 },
        { label: '∞', kind: 'Unlimited', base: 0, inc: 0, unlimited: true }
    ];

    const ICON = {
        flag: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4"/><path d="M6 4h11l-2 4 2 4H6"/></svg>',
        handshake: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 6l-3-2-5 5 4 6 2-1"/><path d="M13 6l3-2 5 5-4 6-2-1"/><path d="M8 14l3 3 2-2 2 2 3-3"/></svg>',
        flip: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h12l-3-3M20 17H8l3 3"/><path d="M16 7l4 4-4 4M8 17l-4-4 4-4"/></svg>',
        refresh: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.1"/><path d="M20 4v7h-7"/></svg>',
        check: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
        x: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
        eye: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>',
        plus: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
        copy: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
        play: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7V5z"/></svg>'
    };

    // ---------------------------------------------------------------------
    // Chaos cards
    // ---------------------------------------------------------------------

    const CARD_ORDER = ['teleport', 'dynamite', 'swap', 'defection', 'airdrop', 'heist'];
    const CARDS_PER_TYPE = 6;
    const CHAOS_START_HAND = 2;
    const CHAOS_MAX_HAND = 4;
    const CHAOS_TYPES = {
        teleport: {
            name: 'Teleport',
            short: 'Move a piece anywhere',
            text: 'Move one of your pieces (not the king) to any empty square.',
            prompt: 'Teleport: choose one of your pieces (not the king).',
            prompt2: 'Teleport: choose an empty square.',
            stages: 2,
            icon: '<img src="' + PIECE_BASE + 'wN.svg" alt="">'
        },
        dynamite: {
            name: 'Dynamite',
            short: 'Blow up pawn or knight',
            text: 'Blow up one enemy pawn or knight.',
            prompt: 'Dynamite: choose an enemy pawn or knight.',
            stages: 1,
            icon: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="14" r="5.5"/><path d="M14.5 10c1.2-1.2 2.8-1.4 4-2.2M18.5 7.8l1.8-2.3M18.6 8.4l2.6-.5M17.4 6.8l.2-2.2"/></svg>'
        },
        swap: {
            name: 'Body Swap',
            short: 'Swap knight or bishop',
            text: 'Swap one of your knights or bishops with an enemy knight or bishop.',
            prompt: 'Body Swap: choose your knight or bishop.',
            prompt2: 'Body Swap: choose an enemy knight or bishop.',
            stages: 2,
            icon: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/></svg>'
        },
        defection: {
            name: 'Defection',
            short: 'Convert enemy pawn',
            text: 'Convert one enemy pawn to fight for your side.',
            prompt: 'Defection: choose an enemy pawn to convert.',
            stages: 1,
            icon: '<img src="' + PIECE_BASE + 'bP.svg" alt="">'
        },
        airdrop: {
            name: 'Airdrop',
            short: 'Drop a new knight',
            text: 'Drop a fresh knight onto any empty square.',
            prompt: 'Airdrop: choose an empty square for your new knight.',
            stages: 1,
            icon: '<img src="' + PIECE_BASE + 'wN.svg" alt="">'
        },
        heist: {
            name: 'Time Heist',
            short: '+30s / −15s or draw 2',
            text: 'Timed game: add 30 seconds to your clock and take 15 seconds from your opponent. No clock: draw 2 cards.',
            prompt: '',
            stages: 0,
            icon: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7"/><path d="M12 9v4l2.8 1.8M9.5 3h5M12 3v3"/></svg>'
        }
    };

    function newChaosSeed() {
        try {
            if (window.crypto && window.crypto.getRandomValues) {
                const arr = new Uint32Array(1);
                window.crypto.getRandomValues(arr);
                return arr[0] >>> 0;
            }
        } catch (err) { /* ignore */ }
        return (Date.now() ^ Math.floor(Math.random() * 0xFFFFFFFF)) >>> 0;
    }

    function emptyChaos() {
        return {
            enabled: false,
            seed: 0,
            rngState: 0,
            deck: [],
            discard: [],
            hands: { w: [], b: [] },
            playedThisTurn: false,
            targeting: null,
            maxHand: CHAOS_MAX_HAND
        };
    }

    function chaosRandom(chaos) {
        let t = chaos.rngState = (chaos.rngState + 0x6D2B79F5) >>> 0;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    function shuffleChaos(chaos, list) {
        for (let i = list.length - 1; i > 0; i--) {
            const j = Math.floor(chaosRandom(chaos) * (i + 1));
            const tmp = list[i];
            list[i] = list[j];
            list[j] = tmp;
        }
        return list;
    }

    function createChaosState(seed) {
        const chaos = emptyChaos();
        chaos.enabled = true;
        chaos.seed = (Number(seed) >>> 0) || 1;
        chaos.rngState = chaos.seed;
        CARD_ORDER.forEach(function (type) {
            for (let i = 0; i < CARDS_PER_TYPE; i++) {
                chaos.deck.push({ id: type + '-' + i, type: type });
            }
        });
        shuffleChaos(chaos, chaos.deck);
        // Deal two cards to each player, alternating from the top of the deck.
        for (let i = 0; i < CHAOS_START_HAND; i++) {
            chaos.hands.w.push(chaos.deck.pop());
            chaos.hands.b.push(chaos.deck.pop());
        }
        return chaos;
    }

    function ensureChaosDrawPile(chaos) {
        if (chaos.deck.length) return true;
        if (!chaos.discard.length) return false;
        chaos.deck = chaos.discard.splice(0, chaos.discard.length);
        shuffleChaos(chaos, chaos.deck);
        return chaos.deck.length > 0;
    }

    function drawChaosCards(chaos, color, count) {
        for (let i = 0; i < count; i++) {
            if (chaos.hands[color].length >= chaos.maxHand) break;
            if (!ensureChaosDrawPile(chaos)) break;
            chaos.hands[color].push(chaos.deck.pop());
        }
    }

    function exportChaosSync() {
        const chaos = state.chaos;
        return {
            enabled: true,
            seed: chaos.seed,
            rngState: chaos.rngState,
            deck: chaos.deck.map(function (card) { return { id: card.id, type: card.type }; }),
            discard: chaos.discard.map(function (card) { return { id: card.id, type: card.type }; }),
            hands: {
                w: chaos.hands.w.map(function (card) { return { id: card.id, type: card.type }; }),
                b: chaos.hands.b.map(function (card) { return { id: card.id, type: card.type }; })
            },
            playedThisTurn: !!chaos.playedThisTurn
        };
    }

    function sanitizeChaosCard(raw) {
        if (!raw || typeof raw !== 'object') return null;
        if (typeof raw.id !== 'string' || raw.id.length > 40) return null;
        if (typeof raw.type !== 'string' || !CHAOS_TYPES[raw.type]) return null;
        return { id: raw.id, type: raw.type };
    }

    function sanitizeChaosList(raw, limit) {
        if (!Array.isArray(raw) || raw.length > limit) return null;
        const list = [];
        for (let i = 0; i < raw.length; i++) {
            const card = sanitizeChaosCard(raw[i]);
            if (!card) return null;
            list.push(card);
        }
        return list;
    }

    function sanitizeChaosSnapshot(raw) {
        if (!raw || raw.enabled !== true) return null;
        const deck = sanitizeChaosList(raw.deck, 60);
        const discard = sanitizeChaosList(raw.discard, 60);
        if (!deck || !discard || !raw.hands) return null;
        const w = sanitizeChaosList(raw.hands.w, CHAOS_MAX_HAND);
        const b = sanitizeChaosList(raw.hands.b, CHAOS_MAX_HAND);
        if (!w || !b) return null;
        const chaos = emptyChaos();
        chaos.enabled = true;
        chaos.seed = (Number(raw.seed) >>> 0) || 1;
        chaos.rngState = (Number(raw.rngState) >>> 0) || chaos.seed;
        chaos.deck = deck;
        chaos.discard = discard;
        chaos.hands = { w: w, b: b };
        chaos.playedThisTurn = !!raw.playedThisTurn;
        return chaos;
    }

    function exportTimelineEvents() {
        return state.game.records.map(function (record) {
            if (record.kind === 'card') {
                return {
                    kind: 'card',
                    san: record.san,
                    color: record.color || record.before.turn,
                    cardType: record.cardType || null,
                    afterFen: Engine.toFen(record.after)
                };
            }
            const move = record.move;
            return {
                kind: 'move',
                san: record.san,
                color: move.color,
                from: Engine.squareName(move.from),
                to: Engine.squareName(move.to),
                promotion: move.promotion || undefined,
                flags: move.flags,
                captured: move.captured || undefined,
                piece: move.piece,
                afterFen: Engine.toFen(record.after)
            };
        });
    }

    function rebuildGameFromEvents(events) {
        if (!Array.isArray(events) || events.length > 1500) return null;
        const game = new Engine.Game();
        let lastKey = Engine.positionKey(game.initial);
        for (let i = 0; i < events.length; i++) {
            const ev = events[i];
            if (!ev || typeof ev !== 'object' || typeof ev.afterFen !== 'string' ||
                typeof ev.san !== 'string' || (ev.color !== 'w' && ev.color !== 'b')) {
                return null;
            }
            let after;
            try {
                after = Engine.fenToState(ev.afterFen);
            } catch (err) {
                return null;
            }
            const before = game.state;
            let record;
            if (ev.kind === 'card') {
                record = {
                    kind: 'card',
                    move: null,
                    san: ev.san.slice(0, 80),
                    cardType: typeof ev.cardType === 'string' ? ev.cardType.slice(0, 24) : null,
                    color: ev.color,
                    meta: null,
                    before: before,
                    after: after,
                    ply: game.records.length + 1
                };
            } else {
                const from = Engine.squareToIndex(ev.from);
                const to = Engine.squareToIndex(ev.to);
                if (from < 0 || to < 0) return null;
                const move = {
                    from: from,
                    to: to,
                    color: ev.color,
                    type: typeof ev.piece === 'string' ? ev.piece.toLowerCase() : 'p',
                    piece: typeof ev.piece === 'string' ? ev.piece : (ev.color === 'w' ? 'P' : 'p'),
                    captured: typeof ev.captured === 'string' ? ev.captured : null,
                    flags: typeof ev.flags === 'string' ? ev.flags : 'n',
                    promotion: typeof ev.promotion === 'string' ? ev.promotion : null
                };
                record = {
                    kind: 'move',
                    move: move,
                    san: ev.san.slice(0, 40),
                    before: before,
                    after: after,
                    ply: game.records.length + 1
                };
            }
            game.records.push(record);
            game.state = after;
            const key = Engine.positionKey(after);
            if (key !== lastKey) {
                game.keys.push(key);
                lastKey = key;
            }
        }
        return game;
    }

    // ----- Card effects (validated identically on both peers) -----

    function cardResultOk(after, color) {
        if (!after || after.turn !== color) return false;
        if (Engine.inCheck(after, color)) return false;
        return Engine.generateLegalMoves(after).length > 0;
    }

    function dropCastlingForSquare(castling, index) {
        let next = castling;
        if (index === 63) next = next.replace('K', '');
        if (index === 56) next = next.replace('Q', '');
        if (index === 7) next = next.replace('k', '');
        if (index === 0) next = next.replace('q', '');
        return next;
    }

    function applyBoardCard(base, type, targets, color) {
        color = color || base.turn;
        if (base.turn !== color) return null;
        const from = targets && Number.isInteger(targets.from) ? targets.from : -1;
        const to = targets && Number.isInteger(targets.to) ? targets.to : -1;
        const after = Engine.cloneState(base);
        const board = after.board;
        const enemy = other(color);
        const sqName = Engine.squareName;
        let san = '';

        if (type === 'teleport') {
            if (from < 0 || from > 63 || to < 0 || to > 63 || from === to) return null;
            const piece = board[from];
            if (!piece || colorOf(piece) !== color || piece.toLowerCase() === 'k') return null;
            if (board[to]) return null;
            if (piece.toLowerCase() === 'p' && ((to >> 3) === 0 || (to >> 3) === 7)) return null;
            board[from] = null;
            board[to] = piece;
            after.castling = dropCastlingForSquare(dropCastlingForSquare(after.castling, from), to);
            after.ep = -1;
            after.halfmove = 0;
            if (!cardResultOk(after, color)) return null;
            san = 'Teleport ' + piece.toUpperCase() + sqName(from) + '→' + sqName(to);
        } else if (type === 'dynamite') {
            if (to < 0 || to > 63) return null;
            const piece = board[to];
            if (!piece || colorOf(piece) !== enemy) return null;
            const kind = piece.toLowerCase();
            if (kind !== 'p' && kind !== 'n') return null;
            board[to] = null;
            after.ep = -1;
            after.halfmove = 0;
            if (!cardResultOk(after, color)) return null;
            san = 'Dynamite ' + PIECE_NAMES[kind] + ' ' + sqName(to);
        } else if (type === 'swap') {
            if (from < 0 || from > 63 || to < 0 || to > 63 || from === to) return null;
            const own = board[from];
            const theirs = board[to];
            if (!own || colorOf(own) !== color) return null;
            if (!theirs || colorOf(theirs) !== enemy) return null;
            if (!['n', 'b'].includes(own.toLowerCase()) || !['n', 'b'].includes(theirs.toLowerCase())) return null;
            board[from] = theirs;
            board[to] = own;
            after.castling = dropCastlingForSquare(dropCastlingForSquare(after.castling, from), to);
            after.ep = -1;
            after.halfmove = 0;
            if (!cardResultOk(after, color)) return null;
            san = 'Body Swap ' + own.toUpperCase() + sqName(from) + '↔' + theirs.toUpperCase() + sqName(to);
        } else if (type === 'defection') {
            if (to < 0 || to > 63) return null;
            const piece = board[to];
            if (!piece || colorOf(piece) !== enemy || piece.toLowerCase() !== 'p') return null;
            board[to] = color === 'w' ? 'P' : 'p';
            after.ep = -1;
            after.halfmove = 0;
            if (!cardResultOk(after, color)) return null;
            san = 'Defection pawn ' + sqName(to);
        } else if (type === 'airdrop') {
            if (to < 0 || to > 63 || board[to]) return null;
            board[to] = color === 'w' ? 'N' : 'n';
            after.halfmove = 0;
            if (!cardResultOk(after, color)) return null;
            san = 'Airdrop N' + sqName(to);
        } else {
            return null;
        }
        return { after: after, san: san, meta: { from: from, to: to, type: type } };
    }

    function computeCardTargets(targeting) {
        const map = new Map();
        if (!targeting || !state.chaos || !state.chaos.enabled) return map;
        const base = state.game.state;
        const color = base.turn;
        const enemy = other(color);
        const board = base.board;

        if (targeting.type === 'teleport') {
            if (targeting.stage === 1) {
                for (let from = 0; from < 64; from++) {
                    const piece = board[from];
                    if (!piece || colorOf(piece) !== color || piece.toLowerCase() === 'k') continue;
                    let found = false;
                    for (let to = 0; to < 64 && !found; to++) {
                        if (!board[to] && applyBoardCard(base, 'teleport', { from: from, to: to }, color)) found = true;
                    }
                    if (found) map.set(from, 'pick');
                }
            } else if (targeting.stage === 2 && Number.isInteger(targeting.from)) {
                for (let to = 0; to < 64; to++) {
                    if (board[to]) continue;
                    if (applyBoardCard(base, 'teleport', { from: targeting.from, to: to }, color)) map.set(to, 'dot');
                }
            }
        } else if (targeting.type === 'swap') {
            if (targeting.stage === 1) {
                for (let from = 0; from < 64; from++) {
                    const piece = board[from];
                    if (!piece || colorOf(piece) !== color || !['n', 'b'].includes(piece.toLowerCase())) continue;
                    let found = false;
                    for (let to = 0; to < 64 && !found; to++) {
                        const otherPiece = board[to];
                        if (!otherPiece || colorOf(otherPiece) !== enemy || !['n', 'b'].includes(otherPiece.toLowerCase())) continue;
                        if (applyBoardCard(base, 'swap', { from: from, to: to }, color)) found = true;
                    }
                    if (found) map.set(from, 'pick');
                }
            } else if (targeting.stage === 2 && Number.isInteger(targeting.from)) {
                for (let to = 0; to < 64; to++) {
                    const piece = board[to];
                    if (!piece || colorOf(piece) !== enemy || !['n', 'b'].includes(piece.toLowerCase())) continue;
                    if (applyBoardCard(base, 'swap', { from: targeting.from, to: to }, color)) map.set(to, 'ring');
                }
            }
        } else if (targeting.type === 'dynamite') {
            for (let to = 0; to < 64; to++) {
                const piece = board[to];
                if (!piece || colorOf(piece) !== enemy) continue;
                const kind = piece.toLowerCase();
                if (kind !== 'p' && kind !== 'n') continue;
                if (applyBoardCard(base, 'dynamite', { to: to }, color)) map.set(to, 'ring');
            }
        } else if (targeting.type === 'defection') {
            for (let to = 0; to < 64; to++) {
                const piece = board[to];
                if (!piece || colorOf(piece) !== enemy || piece.toLowerCase() !== 'p') continue;
                if (applyBoardCard(base, 'defection', { to: to }, color)) map.set(to, 'ring');
            }
        } else if (targeting.type === 'airdrop') {
            for (let to = 0; to < 64; to++) {
                if (board[to]) continue;
                if (applyBoardCard(base, 'airdrop', { to: to }, color)) map.set(to, 'dot');
            }
        }
        return map;
    }

    function cardIdAt(color, cardId) {
        const hand = state.chaos && state.chaos.hands ? state.chaos.hands[color] : [];
        for (let i = 0; i < hand.length; i++) if (hand[i].id === cardId) return hand[i];
        return null;
    }

    function canPlayCardsFor(color) {
        if (!state.chaos || !state.chaos.enabled) return false;
        if (state.phase !== 'playing' || state.paused || isReviewing()) return false;
        if (state.chaos.playedThisTurn) return false;
        if (state.game.state.turn !== color) return false;
        if (state.mode === 'p2p') return color === state.myColor;
        if (state.mode === 'bot') return color === state.humanColor;
        return state.mode === 'local';
    }

    // Reaction images are served from our own Google Cloud Storage bucket.
    const STICKER_IDS = [];
    for (let stickerIndex = 1; stickerIndex <= 64; stickerIndex++) {
        STICKER_IDS.push('sticker-' + String(stickerIndex).padStart(2, '0'));
    }
    let pendingStickerColor = null;

    function stickerSrc(id) { return STICKER_BASE + id + '.webp'; }
    function isValidStickerId(id) {
        return typeof id === 'string' && /^sticker-(0[1-9]|[1-5][0-9]|6[0-4])$/.test(id);
    }

    function other(color) { return color === 'w' ? 'b' : 'w'; }
    function colorOf(piece) { return piece === piece.toUpperCase() ? 'w' : 'b'; }
    function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }

    function esc(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function cleanName(raw, fallback) {
        const cleaned = String(raw == null ? '' : raw)
            .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 24);
        return cleaned || fallback;
    }

    function readStore(key, fallback) {
        try {
            const value = window.localStorage.getItem(key);
            return value == null ? fallback : value;
        } catch (err) {
            return fallback;
        }
    }

    function writeStore(key, value) {
        try { window.localStorage.setItem(key, value); } catch (err) { /* private mode */ }
    }

    function formatClock(ms) {
        if (!isFinite(ms)) return '∞';
        ms = Math.max(0, ms);
        if (ms < 10000) {
            const tenths = Math.ceil(ms / 100);
            const m = Math.floor(tenths / 600);
            const s = Math.floor((tenths % 600) / 10);
            const t = tenths % 10;
            return m + ':' + String(s).padStart(2, '0') + '.' + t;
        }
        const total = Math.ceil(ms / 1000);
        const m = Math.floor(total / 60);
        const s = total % 60;
        return m + ':' + String(s).padStart(2, '0');
    }

    function normalizeConfig(raw) {
        raw = raw || {};
        let baseMs = Number(raw.baseMs);
        let incMs = Number(raw.incMs);
        if (!isFinite(baseMs)) baseMs = 0;
        if (!isFinite(incMs)) incMs = 0;
        baseMs = clamp(Math.round(baseMs), 0, 180 * 60000);
        incMs = clamp(Math.round(incMs), 0, 60 * 1000);
        const unlimited = baseMs <= 0 || !!raw.unlimited;
        if (unlimited) {
            return { baseMs: 0, incMs: 0, unlimited: true };
        }
        return { baseMs: baseMs, incMs: incMs, unlimited: false };
    }

    function formatTimeControl(config) {
        if (!config) return '—';
        if (config.unlimited) return 'Unlimited';
        return (config.baseMs / 60000) + ' + ' + (config.incMs / 1000);
    }

    function timeKind(config) {
        if (!config) return '';
        if (config.unlimited) return 'Unlimited';
        const minutes = config.baseMs / 60000;
        if (minutes <= 2) return 'Bullet';
        if (minutes < 10) return 'Blitz';
        if (minutes <= 25) return 'Rapid';
        return 'Classical';
    }

    function metaForConfig(config) {
        if (!config) return 'No game yet';
        if (config.unlimited) return 'Unlimited · No clock';
        return timeKind(config) + ' · ' + formatTimeControl(config);
    }

    function makeResult(reason, winner) {
        winner = winner === 'w' || winner === 'b' ? winner : null;
        return {
            reason: reason,
            winner: reason === 'agreement' ? null : winner,
            result: reason === 'agreement' || !winner ? '1/2-1/2' : winner === 'w' ? '1-0' : '0-1'
        };
    }

    function resultFromStatus(status) {
        return { reason: status.reason, winner: status.winner, result: status.result };
    }

    // ---------------------------------------------------------------------
    // State
    // ---------------------------------------------------------------------

    function defaultPlayers() {
        return { w: { name: 'White', tag: '' }, b: { name: 'Black', tag: '' } };
    }

    function freshRematch() {
        return { outgoing: false, incoming: false, acceptedPending: false };
    }

    const state = {
        mode: null,                 // 'local' | 'bot' | 'p2p'
        phase: 'idle',              // 'idle' | 'waiting' | 'playing' | 'over'
        game: new Engine.Game(),
        config: null,
        chaos: emptyChaos(),
        players: defaultPlayers(),
        orientation: 'w',
        myColor: null,
        humanColor: null,
        botColor: null,
        botLevel: 1,
        botThinking: false,
        isHost: false,
        roomCode: null,
        opponentOnline: true,
        onlineMeta: null,
        definition: null,
        clocks: { w: 0, b: 0 },
        clockActive: null,
        clockRunning: false,
        clockStartedAt: null,
        paused: false,
        reconnecting: false,
        result: null,
        drawOffer: null,            // null | 'outgoing' | 'incoming'
        rematch: freshRematch(),
        viewPly: null,              // null = live, number = reviewing that ply
        selected: null,
        legalForSelected: [],
        pendingPromotion: null,
        pendingHost: null,
        lastAnimated: null,
        autoPlaying: false,
        replayTimer: null,
        botTimer: null,
        botToken: 0,
        resultTimer: null,
        joinLoading: false,
        dragPointer: null,
        flagGraceColor: null,
        flagGraceSince: 0
    };

    const P2P = {
        epoch: 0,
        role: null,                 // 'host' | 'guest'
        peer: null,
        conn: null,
        code: null,
        guestName: '',
        hostName: '',
        hostGraceTimer: null,
        hostGraceDeadline: 0,
        reconnectToken: 0,
        reconnectDeadline: 0
    };

    let currentSetupMode = 'online';
    let confirmAction = null;
    let suppressBoardClick = false;
    const PREFS_NAME_KEY = 'gambit-name';
    const PREFS_SOUND_KEY = 'gambit-sound';

    function playerFor(color) {
        return state.players[color] || { name: color === 'w' ? 'White' : 'Black', tag: '' };
    }

    // ---------------------------------------------------------------------
    // Sound (tiny synthesized effects, no audio files)
    // ---------------------------------------------------------------------

    const Sound = {
        enabled: true,
        ctx: null,
        ensure: function () {
            if (!this.enabled) return null;
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            if (!this.ctx) {
                try { this.ctx = new AC(); } catch (err) { return null; }
            }
            if (this.ctx.state === 'suspended') {
                this.ctx.resume().catch(function () {});
            }
            return this.ctx;
        },
        tone: function (freq, duration, opts) {
            const ctx = this.ensure();
            if (!ctx) return;
            opts = opts || {};
            const t0 = ctx.currentTime + (opts.delay || 0);
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = opts.type || 'sine';
            osc.frequency.setValueAtTime(freq, t0);
            if (opts.endFreq) {
                osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), t0 + duration);
            }
            const peak = opts.gain == null ? 0.06 : opts.gain;
            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t0);
            osc.stop(t0 + duration + 0.04);
        },
        move: function () {
            this.tone(540, 0.055, { endFreq: 220, type: 'triangle', gain: 0.11 });
            this.tone(1250, 0.022, { type: 'sine', gain: 0.025, delay: 0.004 });
        },
        capture: function () {
            this.tone(380, 0.075, { endFreq: 110, type: 'triangle', gain: 0.15 });
            this.tone(820, 0.03, { type: 'square', gain: 0.022, delay: 0.004 });
            this.tone(1500, 0.025, { type: 'sine', gain: 0.022, delay: 0.01 });
        },
        castle: function () {
            this.move();
            this.tone(520, 0.05, { endFreq: 210, type: 'triangle', gain: 0.10, delay: 0.09 });
        },
        check: function () {
            this.tone(880, 0.12, { type: 'sine', gain: 0.07 });
            this.tone(1175, 0.16, { type: 'sine', gain: 0.06, delay: 0.09 });
        },
        notify: function () {
            this.tone(660, 0.10, { type: 'sine', gain: 0.055 });
            this.tone(880, 0.14, { type: 'sine', gain: 0.055, delay: 0.10 });
        },
        joined: function () {
            this.tone(523, 0.10, { type: 'sine', gain: 0.055 });
            this.tone(659, 0.10, { type: 'sine', gain: 0.055, delay: 0.09 });
            this.tone(784, 0.18, { type: 'sine', gain: 0.06, delay: 0.18 });
        },
        card: function () {
            this.tone(660, 0.07, { type: 'triangle', gain: 0.07 });
            this.tone(990, 0.09, { type: 'triangle', gain: 0.055, delay: 0.06 });
            this.tone(1320, 0.12, { type: 'sine', gain: 0.04, delay: 0.12 });
        },
        sticker: function () {
            this.tone(740, 0.045, { type: 'triangle', gain: 0.045 });
            this.tone(1100, 0.07, { type: 'triangle', gain: 0.04, delay: 0.04 });
        },
        explosion: function () {
            this.tone(130, 0.36, { endFreq: 36, type: 'triangle', gain: 0.22 });
            this.tone(76, 0.5, { endFreq: 30, type: 'sine', gain: 0.2, delay: 0.02 });
            this.tone(420, 0.08, { endFreq: 90, type: 'square', gain: 0.04 });
            this.tone(900, 0.16, { endFreq: 240, type: 'sine', gain: 0.035, delay: 0.05 });
        },
        teleport: function () {
            this.tone(320, 0.22, { endFreq: 1500, type: 'sine', gain: 0.055 });
            this.tone(1600, 0.2, { endFreq: 520, type: 'triangle', gain: 0.04, delay: 0.14 });
            this.tone(2100, 0.1, { type: 'sine', gain: 0.025, delay: 0.28 });
        },
        airdrop: function () {
            this.tone(1100, 0.55, { endFreq: 430, type: 'sine', gain: 0.045 });
            this.tone(130, 0.13, { endFreq: 70, type: 'triangle', gain: 0.13, delay: 0.82 });
            this.tone(90, 0.16, { endFreq: 50, type: 'sine', gain: 0.09, delay: 0.84 });
        },
        defect: function () {
            [620, 830, 1040, 1310].forEach(function (freq, i) {
                Sound.tone(freq, 0.11, { type: 'triangle', gain: 0.045, delay: i * 0.055 });
            });
        },
        swap: function () {
            this.tone(480, 0.28, { endFreq: 920, type: 'sine', gain: 0.05 });
            this.tone(920, 0.28, { endFreq: 480, type: 'sine', gain: 0.05, delay: 0.05 });
        },
        heist: function (timed) {
            if (timed) {
                [1320, 1760, 1320, 2090].forEach(function (freq, i) {
                    Sound.tone(freq, 0.08, { type: 'triangle', gain: 0.045, delay: i * 0.07 });
                });
                Sound.tone(220, 0.22, { endFreq: 130, type: 'sawtooth', gain: 0.035, delay: 0.05 });
            } else {
                this.tone(700, 0.06, { type: 'triangle', gain: 0.04 });
                this.tone(980, 0.07, { type: 'triangle', gain: 0.04, delay: 0.07 });
            }
        },
        end: function (won) {
            const notes = won ? [392, 523, 659, 784] : [440, 392, 330, 262];
            notes.forEach(function (freq, i) {
                Sound.tone(freq, 0.24, { type: 'sine', gain: 0.06, delay: i * 0.13 });
            });
        }
    };

    function updateSoundButton() {
        const btn = $('soundBtn');
        btn.setAttribute('aria-pressed', Sound.enabled ? 'true' : 'false');
        btn.setAttribute('aria-label', Sound.enabled ? 'Mute sound' : 'Enable sound');
        btn.title = Sound.enabled ? 'Sound on' : 'Sound off';
    }

    function playMoveSound(record, status, finished) {
        const flags = record.move.flags;
        if (flags.includes('k') || flags.includes('q')) Sound.castle();
        else if (flags.includes('c') || flags.includes('e')) Sound.capture();
        else Sound.move();
        if (finished || status.over) {
            window.setTimeout(function () { Sound.end(status.winner !== null); }, 120);
        } else if (record.san.includes('+')) {
            window.setTimeout(function () { Sound.check(); }, 80);
        }
    }

    // ---------------------------------------------------------------------
    // Layers, modals, toasts, focus
    // ---------------------------------------------------------------------

    const LAYERS = ['confirmLayer', 'promoLayer', 'stickerLayer', 'resultLayer', 'inviteLayer', 'waitingLayer', 'setupLayer'];

    function showLayer(id) {
        const el = $(id);
        if (!el) return;
        el.hidden = false;
        updateBodyModalState();
    }

    function hideLayer(id) {
        const el = $(id);
        if (!el) return;
        el.hidden = true;
        updateBodyModalState();
    }

    function anyLayerOpen() {
        return LAYERS.some(function (id) { return !$(id).hidden; });
    }

    function updateBodyModalState() {
        document.body.classList.toggle('modal-open', anyLayerOpen());
    }

    function topLayer() {
        for (let i = 0; i < LAYERS.length; i++) {
            const el = $(LAYERS[i]);
            if (!el.hidden) return el;
        }
        return null;
    }

    function focusLayer(el) {
        if (!el) return;
        window.setTimeout(function () {
            if (el.hidden) return;
            const target = el.querySelector('[data-autofocus]') ||
                el.querySelector('input:not([type="hidden"]):not([disabled]), button:not([disabled]), [tabindex="-1"]');
            if (target) {
                try { target.focus({ preventScroll: true }); } catch (err) { target.focus(); }
            }
        }, 40);
    }

    function closeAllModals() {
        LAYERS.forEach(function (id) { $(id).hidden = true; });
        confirmAction = null;
        updateBodyModalState();
    }

    // ---------------------------------------------------------------------
    // React picker and reaction bursts
    // ---------------------------------------------------------------------

    function initStickerGrid() {
        const grid = $('stickerGrid');
        if (!grid) return;
        grid.innerHTML = STICKER_IDS.map(function (id) {
            return '<button type="button" class="sticker-choice" data-sticker-id="' + id +
                '" aria-label="React with meme ' + Number(id.slice(-2)) + '">' +
                '<img src="' + stickerSrc(id) + '" alt="" loading="lazy" draggable="false"></button>';
        }).join('');
    }

    function stickerSenderColor() {
        if (state.mode === 'p2p') return state.myColor || 'w';
        if (state.mode === 'bot') return state.humanColor || 'w';
        if (state.mode === 'local') {
            if (state.phase === 'over' && state.result && state.result.winner) return state.result.winner;
            return state.game.state.turn || 'w';
        }
        return 'w';
    }

    function openStickerPicker(color) {
        if (state.phase !== 'playing' && state.phase !== 'over') {
            showToast('Start a game to react.');
            return;
        }
        if (state.phase === 'playing' && state.paused) {
            showToast('Reactions are paused while the connection is restored.');
            return;
        }
        pendingStickerColor = (color === 'w' || color === 'b') ? color : null;
        showLayer('stickerLayer');
        window.setTimeout(function () {
            if ($('stickerLayer').hidden) return;
            fitStickerGrid();
            window.requestAnimationFrame(function () {
                if (!$('stickerLayer').hidden) fitStickerGrid();
            });
            window.setTimeout(function () {
                if (!$('stickerLayer').hidden) fitStickerGrid();
            }, 180);
            const first = $('stickerGrid').querySelector('.sticker-choice');
            if (first) {
                try { first.focus({ preventScroll: true }); } catch (err) { first.focus(); }
            }
        }, 40);
    }

    // Size the picker to a whole number of sticker rows so previews are never
    // sliced in half at the bottom of the scroll area.
    function fitStickerGrid() {
        const grid = $('stickerGrid');
        if (!grid || $('stickerLayer').hidden) return;
        grid.style.height = 'auto';
        grid.style.maxHeight = 'none';
        const first = grid.querySelector('.sticker-choice');
        if (!first) return;
        const style = getComputedStyle(grid);
        const gap = parseFloat(style.rowGap) || 0;
        const padTop = parseFloat(style.paddingTop) || 0;
        const padBottom = parseFloat(style.paddingBottom) || 0;
        const cellHeight = first.getBoundingClientRect().height;
        if (!cellHeight) return;
        const columns = style.gridTemplateColumns.split(' ').filter(Boolean).length || 5;
        const cells = grid.querySelectorAll('.sticker-choice');
        const maxHeight = window.innerWidth <= 760
            ? Math.min(window.innerHeight * 0.55, 430)
            : Math.min(window.innerHeight * 0.55, 540);
        const rows = Math.max(1, Math.floor((maxHeight - padTop - padBottom + gap) / (cellHeight + gap)));
        let height = Math.floor(rows * cellHeight + (rows - 1) * gap + padTop + padBottom + 2);
        grid.style.height = height + 'px';
        // Re-measure the real last visible cell (sub-pixel rounding and classic
        // scrollbars can change the final row height slightly).
        const lastIndex = rows * columns - 1;
        if (lastIndex >= 0 && cells[lastIndex]) {
            const gridRect = grid.getBoundingClientRect();
            const lastRect = cells[lastIndex].getBoundingClientRect();
            const needed = Math.ceil(lastRect.bottom - gridRect.top + padBottom + 2);
            if (needed > height) {
                height = Math.min(Math.ceil(maxHeight), needed);
                grid.style.height = height + 'px';
            }
        }
        grid.scrollTop = 0;
    }

    function closeStickerPicker() {
        pendingStickerColor = null;
        hideLayer('stickerLayer');
    }

    function showStickerBurst(id, color, name) {
        if (!isValidStickerId(id)) return;
        const layer = $('stickerBursts');
        if (!layer) return;
        const bottom = color === state.orientation;
        const side = bottom ? 'bottom' : 'top';
        $$('.sticker-burst[data-side="' + side + '"]', layer).forEach(function (el) { el.remove(); });

        const rect = $('boardFrame').getBoundingClientRect();
        const half = window.innerWidth <= 760 ? 56 : 76;
        let x = window.innerWidth / 2;
        let y = window.innerHeight / 2;
        if (rect.width > 0) {
            x = rect.left + rect.width * (bottom ? 0.23 : 0.77);
            y = rect.top + rect.height * (bottom ? 0.72 : 0.28);
        }
        const padX = half + 4;
        x = clamp(x, padX, Math.max(padX, window.innerWidth - padX));
        y = clamp(y, half + 24, Math.max(half + 24, window.innerHeight - half - 4));

        const burst = document.createElement('div');
        burst.className = 'sticker-burst';
        burst.dataset.side = side;
        burst.style.left = Math.round(x) + 'px';
        burst.style.top = Math.round(y) + 'px';
        burst.style.setProperty('--tilt', bottom ? '-4deg' : '4deg');
        const img = document.createElement('img');
        img.src = stickerSrc(id);
        img.alt = '';
        img.draggable = false;
        const label = document.createElement('span');
        label.className = 'sticker-burst-name';
        label.textContent = name || '';
        burst.appendChild(img);
        burst.appendChild(label);
        layer.appendChild(burst);
        window.setTimeout(function () {
            if (burst.parentNode) burst.parentNode.removeChild(burst);
        }, 3100);
    }

    function sendSticker(id) {
        if (!isValidStickerId(id)) return;
        if (state.phase !== 'playing' && state.phase !== 'over') return;
        if (state.phase === 'playing' && state.paused) {
            closeStickerPicker();
            showToast('Reactions are paused while the connection is restored.');
            return;
        }
        const color = pendingStickerColor || stickerSenderColor();
        pendingStickerColor = null;
        hideLayer('stickerLayer');
        showStickerBurst(id, color, playerFor(color).name);
        Sound.sticker();
        if (state.mode === 'p2p') sendMsg({ t: 'sticker', id: id });
    }

    function receiveOnlineSticker(msg) {
        if (!msg || typeof msg !== 'object' || !isValidStickerId(msg.id)) return;
        if (state.mode !== 'p2p' || state.paused) return;
        if (state.phase !== 'playing' && state.phase !== 'over') return;
        const sender = other(state.myColor);
        showStickerBurst(msg.id, sender, playerFor(sender).name);
        Sound.sticker();
    }

    // ---------------------------------------------------------------------
    // Chaos card visual effects (board overlays, particles, clock flourishes)
    // ---------------------------------------------------------------------

    function fxRand(min, max) { return min + Math.random() * (max - min); }

    function fxElement(tag, className, vars, text) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (vars) {
            Object.keys(vars).forEach(function (key) { el.style.setProperty(key, String(vars[key])); });
        }
        if (text != null) el.textContent = text;
        return el;
    }

    function fxCenterPct(index, orientation) {
        const d = displayCoord(index, orientation);
        return { x: (d.col + 0.5) * 12.5, y: (d.row + 0.5) * 12.5 };
    }

    function fxPlaceEl(el, pct) {
        el.style.left = pct.x + '%';
        el.style.top = pct.y + '%';
    }

    function fxPieceUrl(piece) {
        return PIECE_BASE + colorOf(piece) + piece.toUpperCase() + '.svg';
    }

    function fxRemoveLater(node, delay) {
        window.setTimeout(function () {
            if (node.parentNode) node.parentNode.removeChild(node);
        }, delay);
    }

    function clearBoardFx() {
        const layer = $('boardFx');
        if (layer) layer.innerHTML = '';
        const frame = $('boardFrame');
        if (frame) frame.classList.remove('fx-shake');
        $$('.fx-clock-tag').forEach(function (el) { el.remove(); });
        $$('.clock, .chaos-panel').forEach(function (el) {
            el.classList.remove('fx-time-gain', 'fx-time-drain', 'fx-draw-pulse', 'fx-card-flash');
        });
    }

    function fxDynamite(layer, ctx, orientation) {
        const to = ctx.targets.to;
        if (!Number.isInteger(to)) return;
        const center = fxCenterPct(to, orientation);
        const piece = ctx.before.board[to];
        const pieceColor = piece ? colorOf(piece) : 'b';
        const rect = layer.getBoundingClientRect();
        const cell = (rect.width || 400) / 8;
        const frame = $('boardFrame');
        if (frame) {
            frame.classList.remove('fx-shake');
            void frame.offsetWidth;
            frame.classList.add('fx-shake');
            window.setTimeout(function () { frame.classList.remove('fx-shake'); }, 580);
        }

        const group = fxElement('div', 'fx-group');
        layer.appendChild(group);
        function add(tag, cls, vars) {
            const el = fxElement(tag, cls, vars);
            fxPlaceEl(el, center);
            group.appendChild(el);
            return el;
        }
        add('span', 'fx-blast-core');
        add('span', 'fx-blast-ring');
        add('span', 'fx-blast-ring fx-blast-ring-2');
        add('span', 'fx-blast-flash');
        for (let i = 0; i < 8; i++) {
            add('span', 'fx-smoke', {
                '--dx': fxRand(-cell * 2.2, cell * 2.2).toFixed(1) + 'px',
                '--dy': fxRand(-cell * 2.2, cell * 0.8).toFixed(1) + 'px',
                '--delay': (i * 0.025).toFixed(2) + 's',
                '--scale': fxRand(1.5, 2.7).toFixed(2)
            });
        }
        for (let i = 0; i < 22; i++) {
            const red = i % 3 === 0;
            const shard = fxElement('span', 'fx-shard' + (red ? ' fx-shard-red' : ''), {
                '--dx': fxRand(-cell * 2.4, cell * 2.4).toFixed(1) + 'px',
                '--dy': fxRand(-cell * 2.5, cell * 0.9).toFixed(1) + 'px',
                '--rot': fxRand(-620, 620).toFixed(0) + 'deg',
                '--dur': fxRand(0.55, 0.98).toFixed(2) + 's',
                '--size': fxRand(4, 9.5).toFixed(1) + 'px'
            });
            if (red) {
                shard.style.background = i % 2 ? '#a84835' : '#c45845';
                shard.style.borderColor = '#74271e';
            } else {
                shard.style.background = pieceColor === 'w' ? '#f7f3e8' : '#2b3a47';
                shard.style.borderColor = pieceColor === 'w' ? '#8a8f95' : '#16212b';
            }
            fxPlaceEl(shard, center);
            group.appendChild(shard);
        }
        fxRemoveLater(group, 1400);

        // Persistent-ish blood smear and droplets left on the board.
        const splat = fxElement('div', 'fx-splatter');
        splat.style.left = center.x + '%';
        splat.style.top = center.y + '%';
        splat.appendChild(fxElement('span', 'fx-blood'));
        splat.appendChild(fxElement('span', 'fx-blood fx-blood-2'));
        for (let i = 0; i < 9; i++) {
            splat.appendChild(fxElement('span', 'fx-blood-drop', {
                '--dx': fxRand(-cell * 1.45, cell * 1.45).toFixed(1) + 'px',
                '--dy': fxRand(-cell * 1.45, cell * 1.45).toFixed(1) + 'px',
                '--size': fxRand(3, 8.5).toFixed(1) + 'px',
                '--delay': fxRand(0.02, 0.22).toFixed(2) + 's'
            }));
        }
        layer.appendChild(splat);
        fxRemoveLater(splat, 7600);
        Sound.explosion();
    }

    function fxTeleport(layer, ctx, orientation) {
        const from = ctx.targets.from;
        const to = ctx.targets.to;
        if (!Number.isInteger(from) || !Number.isInteger(to) || from === to) return;
        const moved = ctx.before.board[from];
        if (!moved) return;
        const a = fxCenterPct(from, orientation);
        const b = fxCenterPct(to, orientation);
        const rect = layer.getBoundingClientRect();
        const cell = (rect.width || 400) / 8;
        const url = fxPieceUrl(moved);
        const root = fxElement('div', 'fx-group fx-teleport-layer');
        layer.appendChild(root);

        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 100 100');
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.setAttribute('class', 'fx-beam');
        ['fx-beam-glow', 'fx-beam-core'].forEach(function (cls) {
            const line = document.createElementNS(ns, 'line');
            line.setAttribute('x1', a.x);
            line.setAttribute('y1', a.y);
            line.setAttribute('x2', b.x);
            line.setAttribute('y2', b.y);
            line.setAttribute('class', cls);
            svg.appendChild(line);
        });
        root.appendChild(svg);

        function portal(pct, delay) {
            const p = fxElement('span', 'fx-portal');
            fxPlaceEl(p, pct);
            root.appendChild(p);
            for (let i = 0; i < 3; i++) {
                p.appendChild(fxElement('span', 'fx-portal-ring', { '--delay': (delay + i * 0.13).toFixed(2) + 's' }));
            }
            p.appendChild(fxElement('span', 'fx-portal-core', { '--delay': delay.toFixed(2) + 's' }));
            for (let i = 0; i < 8; i++) {
                const ang = Math.random() * Math.PI * 2;
                const dist = fxRand(cell * 0.55, cell * 1.65);
                p.appendChild(fxElement('span', 'fx-spark', {
                    '--dx': (Math.cos(ang) * dist).toFixed(1) + 'px',
                    '--dy': (Math.sin(ang) * dist).toFixed(1) + 'px',
                    '--delay': (delay + fxRand(0, 0.16)).toFixed(2) + 's'
                }));
            }
        }
        portal(a, 0.02);
        portal(b, 0.14);

        const ghostOut = document.createElement('img');
        ghostOut.className = 'fx-ghost-piece fx-tele-ghost-out';
        ghostOut.src = url;
        ghostOut.alt = '';
        fxPlaceEl(ghostOut, a);
        root.appendChild(ghostOut);
        const ghostIn = document.createElement('img');
        ghostIn.className = 'fx-ghost-piece fx-tele-ghost-in';
        ghostIn.src = url;
        ghostIn.alt = '';
        fxPlaceEl(ghostIn, b);
        root.appendChild(ghostIn);

        fxRemoveLater(root, 1200);
        Sound.teleport();
    }

    function fxAirdrop(layer, ctx, orientation) {
        const to = ctx.targets.to;
        if (!Number.isInteger(to)) return;
        const pct = fxCenterPct(to, orientation);
        const rect = layer.getBoundingClientRect();
        const boardW = rect.width || 400;
        const boardH = rect.height || boardW;
        const cell = boardW / 8;
        const size = Math.max(44, cell * 1.38);

        const wrap = fxElement('div', 'fx-airdrop');
        wrap.style.left = pct.x + '%';
        wrap.style.top = pct.y + '%';
        wrap.style.width = size + 'px';
        wrap.style.transform = 'translate(-50%, -50%)';
        wrap.innerHTML = '<svg class="fx-canopy" viewBox="0 0 100 78" aria-hidden="true">' +
            '<path d="M4 37 C7 7 93 7 96 37 Z" fill="#6c8bad"/>' +
            '<path d="M20 15 C25 25 29 33 29 37 M40 11 C43 22 45 32 44 37 M60 11 C57 22 55 32 56 37 M80 15 C75 25 71 33 71 37" fill="none" stroke="#f7f8fa" stroke-width="9" opacity=".9"/>' +
            '<path d="M4 37 C7 7 93 7 96 37 Z" fill="none" stroke="#3e5f84" stroke-width="2.5"/>' +
            '<path d="M10 37 L43 74 M90 37 L57 74 M29 37 L47 74 M71 37 L53 74" fill="none" stroke="#2b3a47" stroke-width="1.6"/>' +
            '</svg><img class="fx-chute-piece" src="' + fxPieceUrl(ctx.color === 'w' ? 'N' : 'n') + '" alt="">';
        layer.appendChild(wrap);

        const wrapRect = wrap.getBoundingClientRect();
        const img = wrap.querySelector('img');
        const imgRect = img.getBoundingClientRect();
        const deltaY = imgRect.height ? ((imgRect.top + imgRect.height / 2) - (wrapRect.top + wrapRect.height / 2)) : size * 0.34;
        const targetYpx = (pct.y / 100) * boardH;
        const sx = (Math.random() < 0.5 ? -1 : 1) * cell * 1.5;
        const sy = -targetYpx + cell * 1.35;
        wrap.animate([
            { transform: 'translate(-50%, -50%) translate(' + sx.toFixed(1) + 'px, ' + (sy - deltaY).toFixed(1) + 'px) rotate(-8deg) scale(.78)', opacity: 0, offset: 0 },
            { opacity: 1, offset: 0.14 },
            { transform: 'translate(-50%, -50%) translate(' + (sx * 0.25).toFixed(1) + 'px, ' + (sy * 0.42 - deltaY).toFixed(1) + 'px) rotate(5deg) scale(.93)', offset: 0.56 },
            { transform: 'translate(-50%, -50%) translate(0px, ' + (-deltaY).toFixed(1) + 'px) rotate(0deg) scale(1)', opacity: 1, offset: 0.9 },
            { transform: 'translate(-50%, -50%) translate(0px, ' + (-deltaY - 3).toFixed(1) + 'px) rotate(0deg) scale(.97)', opacity: 1, offset: 1 }
        ], { duration: 980, easing: 'ease-in-out', fill: 'forwards' });
        fxRemoveLater(wrap, 1350);

        const dust = fxElement('div', 'fx-group');
        layer.appendChild(dust);
        for (let i = 0; i < 8; i++) {
            const d = fxElement('span', 'fx-dust', {
                '--dx': fxRand(-cell * 1.25, cell * 1.25).toFixed(1) + 'px',
                '--dy': fxRand(-cell * 1.0, cell * 0.2).toFixed(1) + 'px',
                '--delay': (0.76 + i * 0.02).toFixed(2) + 's'
            });
            fxPlaceEl(d, pct);
            dust.appendChild(d);
        }
        const ring = fxElement('span', 'fx-land-ring', { '--delay': '0.8s' });
        fxPlaceEl(ring, pct);
        dust.appendChild(ring);
        fxRemoveLater(dust, 2000);
        Sound.airdrop();
    }

    function fxDefection(layer, ctx, orientation) {
        const to = ctx.targets.to;
        if (!Number.isInteger(to)) return;
        const center = fxCenterPct(to, orientation);
        const rect = layer.getBoundingClientRect();
        const cell = (rect.width || 400) / 8;
        const oldPiece = ctx.before.board[to] || (ctx.color === 'w' ? 'p' : 'P');
        const newPiece = ctx.color === 'w' ? 'P' : 'p';
        const root = fxElement('div', 'fx-group');
        layer.appendChild(root);
        function add(tag, cls, vars, at) {
            const el = fxElement(tag, cls, vars);
            fxPlaceEl(el, at || center);
            root.appendChild(el);
            return el;
        }
        add('span', 'fx-defect-wave');
        add('span', 'fx-defect-wave fx-defect-wave-2');
        add('span', 'fx-defect-ring');
        add('span', 'fx-defect-glow');

        const oldImg = document.createElement('img');
        oldImg.className = 'fx-ghost-piece fx-defect-old';
        oldImg.src = fxPieceUrl(oldPiece);
        oldImg.alt = '';
        fxPlaceEl(oldImg, center);
        root.appendChild(oldImg);
        const newImg = document.createElement('img');
        newImg.className = 'fx-ghost-piece fx-defect-new';
        newImg.src = fxPieceUrl(newPiece);
        newImg.alt = '';
        fxPlaceEl(newImg, center);
        root.appendChild(newImg);

        for (let i = 0; i < 10; i++) {
            const ang = (Math.PI * 2 / 10) * i + fxRand(-0.25, 0.25);
            const dist = fxRand(cell * 0.55, cell * 1.6);
            add('span', 'fx-star-spark', {
                '--dx': (Math.cos(ang) * dist).toFixed(1) + 'px',
                '--dy': (Math.sin(ang) * dist).toFixed(1) + 'px',
                '--delay': (0.08 + i * 0.025).toFixed(2) + 's',
                '--rot': fxRand(0, 180).toFixed(0) + 'deg'
            });
        }
        fxRemoveLater(root, 1350);
        Sound.defect();
    }

    function fxSwap(layer, ctx, orientation) {
        const from = ctx.targets.from;
        const to = ctx.targets.to;
        if (!Number.isInteger(from) || !Number.isInteger(to) || from === to) return;
        const own = ctx.before.board[from];
        const theirs = ctx.before.board[to];
        if (!own || !theirs) return;
        const a = fxCenterPct(from, orientation);
        const b = fxCenterPct(to, orientation);
        const rect = layer.getBoundingClientRect();
        const w = rect.width || 400;
        const h = rect.height || w;
        const dx = (b.x - a.x) / 100 * w;
        const dy = (b.y - a.y) / 100 * h;
        const perpX = -dy;
        const perpY = dx;
        const arc = fxRand(0.15, 0.21);
        const root = fxElement('div', 'fx-group');
        layer.appendChild(root);

        [a, b].forEach(function (pct) {
            const ring = fxElement('span', 'fx-swap-ring');
            fxPlaceEl(ring, pct);
            root.appendChild(ring);
        });
        const flash = fxElement('span', 'fx-swap-flash');
        fxPlaceEl(flash, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        root.appendChild(flash);

        function ghost(piece, at, keys) {
            const img = document.createElement('img');
            img.className = 'fx-ghost-piece fx-swap-ghost';
            img.src = fxPieceUrl(piece);
            img.alt = '';
            fxPlaceEl(img, at);
            root.appendChild(img);
            img.animate(keys, { duration: 760, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' });
        }
        const start = 'translate(-50%, -50%) translate(0px, 0px) rotate(0deg) scale(1)';
        ghost(own, a, [
            { transform: start, offset: 0 },
            { transform: 'translate(-50%, -50%) translate(' + (dx * 0.5 + perpX * arc).toFixed(1) + 'px, ' + (dy * 0.5 + perpY * arc).toFixed(1) + 'px) rotate(180deg) scale(1.1)', offset: 0.5 },
            { transform: 'translate(-50%, -50%) translate(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px) rotate(360deg) scale(.94)', offset: 1 }
        ]);
        ghost(theirs, b, [
            { transform: start, offset: 0 },
            { transform: 'translate(-50%, -50%) translate(' + (-dx * 0.5 - perpX * arc).toFixed(1) + 'px, ' + (-dy * 0.5 - perpY * arc).toFixed(1) + 'px) rotate(-180deg) scale(1.1)', offset: 0.5 },
            { transform: 'translate(-50%, -50%) translate(' + (-dx).toFixed(1) + 'px, ' + (-dy).toFixed(1) + 'px) rotate(-360deg) scale(.94)', offset: 1 }
        ]);
        fxRemoveLater(root, 1080);
        Sound.swap();
    }

    function fxClockTag(parent, cls, text) {
        if (!parent) return;
        const tag = fxElement('span', 'fx-clock-tag ' + cls, null, text);
        parent.appendChild(tag);
        fxRemoveLater(tag, 2300);
    }

    function fxHeist(ctx) {
        const minePrefix = ctx.color === state.orientation ? 'bottom' : 'top';
        const oppPrefix = minePrefix === 'bottom' ? 'top' : 'bottom';
        const panel = $('chaosPanel');
        if (ctx.timed) {
            const myStrip = $(minePrefix + 'Player');
            const oppStrip = $(oppPrefix + 'Player');
            const myClock = $(minePrefix + 'Clock');
            const oppClock = $(oppPrefix + 'Clock');
            fxClockTag(myStrip, 'fx-clock-gain', '+30s');
            fxClockTag(oppStrip, 'fx-clock-drain', '−15s');
            [myClock, oppClock].forEach(function (el) {
                if (!el) return;
                el.classList.remove('fx-time-gain', 'fx-time-drain');
                void el.offsetWidth;
            });
            if (myClock) myClock.classList.add('fx-time-gain');
            if (oppClock) oppClock.classList.add('fx-time-drain');
            window.setTimeout(function () {
                if (myClock) myClock.classList.remove('fx-time-gain');
                if (oppClock) oppClock.classList.remove('fx-time-drain');
            }, 1250);
            Sound.heist(true);
        } else {
            if (panel) {
                panel.classList.remove('fx-draw-pulse');
                void panel.offsetWidth;
                panel.classList.add('fx-draw-pulse');
                fxClockTag(panel, 'fx-draw-tag', '+2 cards');
                window.setTimeout(function () { panel.classList.remove('fx-draw-pulse'); }, 1250);
            }
            Sound.heist(false);
        }
    }

    function playCardVisualEffect(type, ctx) {
        if (!state.chaos || !state.chaos.enabled) return;
        const layer = $('boardFx');
        if (!layer) return;
        const orientation = state.orientation;
        if (type === 'dynamite') fxDynamite(layer, ctx, orientation);
        else if (type === 'teleport') fxTeleport(layer, ctx, orientation);
        else if (type === 'airdrop') fxAirdrop(layer, ctx, orientation);
        else if (type === 'defection') fxDefection(layer, ctx, orientation);
        else if (type === 'swap') fxSwap(layer, ctx, orientation);
        else if (type === 'heist') fxHeist(ctx);
        const panel = $('chaosPanel');
        if (panel) {
            panel.classList.remove('fx-card-flash');
            void panel.offsetWidth;
            panel.classList.add('fx-card-flash');
            window.setTimeout(function () { panel.classList.remove('fx-card-flash'); }, 700);
        }
    }

    function showToast(message, duration) {
        const region = $('toastRegion');
        if (!region) return;
        while (region.children.length >= 3) region.removeChild(region.firstChild);
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.innerHTML = ICON.check;
        const span = document.createElement('span');
        span.textContent = message;
        toast.appendChild(span);
        region.appendChild(toast);
        window.setTimeout(function () {
            toast.classList.add('out');
            window.setTimeout(function () {
                if (toast.parentNode) toast.parentNode.removeChild(toast);
            }, 220);
        }, duration || 2800);
    }

    function openConfirm(opts) {
        $('confirmTitle').textContent = opts.title || 'Are you sure?';
        $('confirmText').textContent = opts.text || '';
        $('confirmOkBtn').textContent = opts.okLabel || 'Confirm';
        $('confirmOkBtn').className = 'btn ' + (opts.danger === false ? 'btn-primary' : 'btn-danger');
        confirmAction = typeof opts.onOk === 'function' ? opts.onOk : null;
        showLayer('confirmLayer');
        window.setTimeout(function () {
            if (!$('confirmLayer').hidden) $('confirmCancelBtn').focus();
        }, 30);
    }

    function closeConfirm() {
        hideLayer('confirmLayer');
        confirmAction = null;
    }

    async function copyText(text, okMessage) {
        let ok = false;
        try {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(text);
                ok = true;
            }
        } catch (err) { ok = false; }
        if (!ok) {
            try {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.setAttribute('readonly', '');
                ta.style.position = 'fixed';
                ta.style.top = '-1000px';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                ok = document.execCommand('copy');
                document.body.removeChild(ta);
            } catch (err) { ok = false; }
        }
        showToast(ok ? okMessage : 'Could not copy automatically — select the text and copy it.');
        return ok;
    }

    // ---------------------------------------------------------------------
    // Setup modal: presets, inputs, names
    // ---------------------------------------------------------------------

    function configFromInputs(group) {
        const minEl = $(group + 'Min');
        const incEl = $(group + 'Inc');
        let minutes = Number(minEl.value);
        let increment = Number(incEl.value);
        if (!isFinite(minutes) || String(minEl.value).trim() === '') minutes = 0;
        if (!isFinite(increment) || String(incEl.value).trim() === '') increment = 0;
        minutes = clamp(Math.round(minutes), 0, 180);
        increment = clamp(Math.round(increment), 0, 60);
        return normalizeConfig({ baseMs: minutes * 60000, incMs: increment * 1000, unlimited: minutes === 0 });
    }

    function setPresetActive(group, config) {
        const cards = $$('.tc-card', document.querySelector('[data-tc-group="' + group + '"]'));
        let matched = false;
        cards.forEach(function (card) {
            const base = Number(card.dataset.base) * 60000;
            const inc = Number(card.dataset.inc) * 1000;
            const unlimited = card.dataset.unlimited === '1';
            const active = unlimited ? config.unlimited : (!config.unlimited && config.baseMs === base && config.incMs === inc);
            card.classList.toggle('active', active);
            card.setAttribute('aria-pressed', active ? 'true' : 'false');
            if (active) matched = true;
        });
        return matched;
    }

    function syncCardWithInputs(group) {
        setPresetActive(group, configFromInputs(group));
    }

    function buildPresets(group) {
        const container = document.querySelector('[data-tc-group="' + group + '"]');
        if (!container) return;
        container.innerHTML = TC_PRESETS.map(function (p) {
            return '<button type="button" class="tc-card" data-base="' + p.base + '" data-inc="' + p.inc + '"' +
                ' data-unlimited="' + (p.unlimited ? '1' : '0') + '" aria-pressed="false">' +
                '<span class="tc-main">' + esc(p.label) + '</span>' +
                '<span class="tc-kind">' + esc(p.kind) + '</span></button>';
        }).join('');
        container.addEventListener('click', function (e) {
            const card = e.target.closest('.tc-card');
            if (!card) return;
            $(group + 'Min').value = card.dataset.base;
            $(group + 'Inc').value = card.dataset.inc;
            syncCardWithInputs(group);
        });
        ['Min', 'Inc'].forEach(function (suffix) {
            const input = $(group + suffix);
            input.addEventListener('input', function () { syncCardWithInputs(group); });
            input.addEventListener('change', function () {
                let value = Number(input.value);
                if (!isFinite(value) || String(input.value).trim() === '') value = 0;
                value = clamp(Math.round(value), 0, suffix === 'Min' ? 180 : 60);
                input.value = value;
                syncCardWithInputs(group);
            });
        });
        syncCardWithInputs(group);
    }

    function initSegmented(id) {
        const group = $(id);
        if (!group) return;
        group.addEventListener('click', function (e) {
            const btn = e.target.closest('button[data-color], button[data-level], button[data-style]');
            if (!btn) return;
            $$('button', group).forEach(function (b) {
                const active = b === btn;
                b.classList.toggle('active', active);
                b.setAttribute('aria-pressed', active ? 'true' : 'false');
            });
            if (id === 'gameStyle') updateStyleHint();
        });
    }

    function getSegmentValue(id) {
        const active = document.querySelector('#' + id + ' button.active');
        return active ? (active.dataset.color || active.dataset.level || active.dataset.style) : null;
    }

    function getSelectedStyle() {
        return getSegmentValue('gameStyle') === 'chaos' ? 'chaos' : 'classic';
    }

    function updateStyleHint() {
        const hint = $('styleHint');
        if (!hint) return;
        if (getSelectedStyle() === 'chaos') {
            hint.textContent = 'Chaos cards are on: each player starts with 2 ability cards and draws 1 after every move. Play one card before your move — teleport, blow things up, swap pieces, drop a knight or steal time.';
        } else {
            hint.textContent = 'Standard chess. No surprises.';
        }
    }

    function setSetupMode(mode) {
        if (state.joinLoading) return;
        if (!['online', 'local', 'bot', 'join'].includes(mode)) mode = 'online';
        currentSetupMode = mode;
        $$('.mode-tab', $('setupLayer')).forEach(function (tab) {
            const active = tab.dataset.mode === mode;
            tab.classList.toggle('active', active);
            tab.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        $$('.mode-panel', $('setupLayer')).forEach(function (panel) {
            panel.hidden = panel.dataset.panel !== mode;
        });
        $('stylePicker').hidden = mode === 'join';
        $('joinError').hidden = true;
    }

    function openSetup(mode) {
        setSetupMode(mode || currentSetupMode || 'online');
        $('joinError').hidden = true;
        $('inviteError').hidden = true;
        showLayer('setupLayer');
        focusLayer($('setupLayer'));
    }

    function closeSetup() {
        if (state.joinLoading) cancelPendingGuestConnect();
        hideLayer('setupLayer');
    }

    function saveName(value) {
        const name = String(value == null ? '' : value).trim().slice(0, 24);
        writeStore(PREFS_NAME_KEY, name);
        state.savedName = name;
    }

    // ---------------------------------------------------------------------
    // Rendering: clocks, players, board, panel
    // ---------------------------------------------------------------------

    function currentPly() {
        const live = state.game.records.length;
        return state.viewPly === null ? live : Math.min(state.viewPly, live);
    }

    function isReviewing() {
        return state.viewPly !== null && state.game.records.length > 0;
    }

    function remainingFor(color, now) {
        if (!state.config) return null;
        if (state.config.unlimited) return Infinity;
        if (state.phase === 'playing' && state.clockActive === color && state.clockRunning && state.clockStartedAt != null) {
            return Math.max(0, state.clocks[color] - (now - state.clockStartedAt));
        }
        return state.clocks[color];
    }

    function displayClockText(color, now) {
        if (state.phase === 'idle' || !state.config) return '--:--';
        if (state.config.unlimited) return '∞';
        if (state.phase === 'waiting') return formatClock(state.config.baseMs);
        return formatClock(remainingFor(color, now));
    }

    function updateClockDisplays(now) {
        now = now || Date.now();
        const topColor = other(state.orientation);
        const bottomColor = state.orientation;
        const pairs = [['top', topColor], ['bottom', bottomColor]];
        const paused = state.paused;
        pairs.forEach(function (pair) {
            const prefix = pair[0];
            const color = pair[1];
            const clock = $(prefix + 'Clock');
            const strip = $(prefix + 'Player');
            const remaining = remainingFor(color, now);
            const active = state.phase === 'playing' && !paused && state.clockActive === color;
            const low = state.config && !state.config.unlimited && state.phase === 'playing' && remaining <= 20000;
            clock.textContent = displayClockText(color, now);
            clock.classList.toggle('active', active);
            clock.classList.toggle('low', low);
            clock.classList.toggle('unlimited', !!(state.config && state.config.unlimited));
            clock.setAttribute('aria-label', (color === 'w' ? 'White' : 'Black') + ' clock: ' +
                (state.config && state.config.unlimited ? 'unlimited' : displayClockText(color, now)));
            strip.classList.toggle('turn', active);
        });
    }

    function capturedByColor() {
        const by = { w: [], b: [] };
        state.game.records.forEach(function (rec) {
            if (!rec.move) return;
            const captured = rec.move.captured;
            if (captured) by[other(colorOf(captured))].push(captured);
        });
        return by;
    }

    function capturedValue(list) {
        return list.reduce(function (sum, piece) { return sum + (PIECE_VALUE[piece.toLowerCase()] || 0); }, 0);
    }

    function capturedHtml(list) {
        const sorted = list.slice().sort(function (a, b) {
            return (PIECE_VALUE[b.toLowerCase()] || 0) - (PIECE_VALUE[a.toLowerCase()] || 0);
        });
        return sorted.map(function (piece) {
            const color = colorOf(piece);
            return '<img src="' + PIECE_BASE + color + piece.toUpperCase() + '.svg" alt="" title="' +
                (color === 'w' ? 'White' : 'Black') + ' ' + PIECE_NAMES[piece.toLowerCase()] + '">';
        }).join('');
    }

    function renderPlayers() {
        const by = capturedByColor();
        const diff = capturedValue(by.w) - capturedValue(by.b);
        const topColor = other(state.orientation);
        const bottomColor = state.orientation;
        [['top', topColor], ['bottom', bottomColor]].forEach(function (pair) {
            const prefix = pair[0];
            const color = pair[1];
            const player = playerFor(color);
            const avatar = $(prefix + 'Avatar');
            const name = player.name || (color === 'w' ? 'White' : 'Black');
            avatar.textContent = (Array.from(name.trim())[0] || (color === 'w' ? 'W' : 'B')).toUpperCase();
            avatar.className = 'avatar ' + color + (player.bot ? ' bot' : '');
            $(prefix + 'Dot').className = 'side-dot ' + color;
            $(prefix + 'Name').textContent = name;
            $(prefix + 'Role').textContent = player.tag || '';
            $(prefix + 'Captured').innerHTML = capturedHtml(by[color]);
            const advantage = color === 'w' ? diff : -diff;
            $(prefix + 'Material').textContent = advantage > 0 ? '+' + advantage : '';
            const reactBtn = $(prefix + 'ReactBtn');
            if (reactBtn) {
                const reactAsMe = state.mode === 'p2p' ? state.myColor : state.mode === 'bot' ? state.humanColor : null;
                const showReact = (state.phase === 'playing' || state.phase === 'over') &&
                    (state.mode === 'local' || (reactAsMe !== null && color === reactAsMe));
                reactBtn.hidden = !showReact;
                reactBtn.dataset.color = color;
                reactBtn.disabled = state.phase === 'playing' && state.paused;
            }
        });
        updateClockDisplays();
    }

    function displayCoord(index, orientation) {
        let r = index >> 3;
        let c = index & 7;
        if (orientation === 'b') { r = 7 - r; c = 7 - c; }
        return { row: r, col: c };
    }

    function shownState() {
        if (state.phase === 'idle' || state.phase === 'waiting') return state.game.initial;
        return state.game.positionAt(currentPly());
    }

    function interactiveColor() {
        if (state.phase !== 'playing' || state.paused || isReviewing() || state.pendingPromotion) return null;
        if (state.chaos.enabled && state.chaos.targeting) return null;
        if (state.mode === 'p2p') return state.game.state.turn === state.myColor ? state.myColor : null;
        if (state.mode === 'bot') return state.game.state.turn === state.humanColor ? state.humanColor : null;
        if (state.mode === 'local') return state.game.state.turn;
        return null;
    }

    function renderBoard() {
        const boardEl = $('board');
        const shown = shownState();
        const live = state.game.records.length;
        const ply = currentPly();
        const orientation = state.orientation;
        const lastMove = (state.phase === 'idle' || state.phase === 'waiting') ? null : state.game.lastMoveAt(ply);
        const interactive = interactiveColor();
        const selected = (interactive !== null && !isReviewing()) ? state.selected : null;
        const targetInfo = new Map();
        if (selected !== null) {
            state.legalForSelected.forEach(function (move) {
                const capture = !!(move.captured || move.flags.includes('e'));
                targetInfo.set(move.to, targetInfo.get(move.to) || capture);
            });
        }
        let cardTargets = null;
        let cardPicked = -1;
        if (state.chaos.enabled && state.chaos.targeting && ply === live && !isReviewing() && !state.paused) {
            cardTargets = computeCardTargets(state.chaos.targeting);
            if (Number.isInteger(state.chaos.targeting.from)) cardPicked = state.chaos.targeting.from;
        }

        const check = Engine.inCheck(shown, shown.turn);
        let checkSquare = -1;
        if (check) {
            checkSquare = shown.board.indexOf(shown.turn === 'w' ? 'K' : 'k');
        }

        let animate = null;
        if (state.lastAnimated && ply === live) {
            animate = state.lastAnimated;
            state.lastAnimated = null;
        }

        let html = '';
        for (let dr = 0; dr < 8; dr++) {
            for (let dc = 0; dc < 8; dc++) {
                const r = orientation === 'w' ? dr : 7 - dr;
                const c = orientation === 'w' ? dc : 7 - dc;
                const idx = r * 8 + c;
                const name = Engine.squareName(idx);
                const piece = shown.board[idx];
                const classes = ['square', ((dr + dc) % 2 === 0) ? 'light' : 'dark'];
                if (lastMove && (idx === lastMove.from || idx === lastMove.to)) classes.push('last');
                if (selected === idx) classes.push('selected');
                if (idx === checkSquare) classes.push('check');
                if (targetInfo.has(idx)) {
                    classes.push('legal');
                    if (targetInfo.get(idx)) classes.push('capture');
                }
                if (cardTargets && cardTargets.has(idx)) {
                    classes.push('card-target');
                    const cardKind = cardTargets.get(idx);
                    if (cardKind === 'ring') classes.push('card-ring');
                    if (cardKind === 'pick') classes.push('card-ring', 'card-pickable');
                }
                if (cardPicked === idx) classes.push('card-picked');
                if (piece) {
                    const pieceColor = colorOf(piece);
                    if (interactive !== null && pieceColor === shown.turn) classes.push('movable');
                }

                let content = '';
                if (piece) {
                    const pieceColor = colorOf(piece);
                    const url = PIECE_BASE + pieceColor + piece.toUpperCase() + '.svg';
                    let extraClass = '';
                    let extraStyle = '';
                    if (animate && idx === animate.to) {
                        const fromDisp = displayCoord(animate.from, orientation);
                        const toDisp = displayCoord(animate.to, orientation);
                        const dx = (fromDisp.col - toDisp.col) * 100;
                        const dy = (fromDisp.row - toDisp.row) * 100;
                        extraClass = ' slide-in';
                        extraStyle = ' style="--dx:' + dx + '%;--dy:' + dy + '%"';
                    }
                    content += '<span class="piece-wrap' + extraClass + '"' + extraStyle + '>' +
                        '<img class="piece" src="' + url + '" alt="" draggable="false"></span>';
                }
                if (dc === 0) content += '<span class="coord rank" aria-hidden="true">' + (8 - r) + '</span>';
                if (dr === 7) content += '<span class="coord file" aria-hidden="true">' + FILES[c] + '</span>';

                let label;
                if (piece) {
                    const pieceColor = colorOf(piece);
                    label = name + ', ' + (pieceColor === 'w' ? 'White' : 'Black') + ' ' + PIECE_NAMES[piece.toLowerCase()];
                } else {
                    label = name + ', empty';
                }
                if (idx === checkSquare) label += ', check';
                html += '<button type="button" class="' + classes.join(' ') + '" data-square="' + name +
                    '" data-index="' + idx + '" role="gridcell" aria-label="' + label + '">' + content + '</button>';
            }
        }
        boardEl.innerHTML = html;
        boardEl.setAttribute('aria-label', 'Chess board, ' + (orientation === 'w' ? 'White' : 'Black') + ' at the bottom');
    }

    function statusAction(action, label, icon, opts) {
        opts = opts || {};
        const classes = 'status-btn' + (opts.primary ? ' primary' : '') + (opts.danger ? ' danger' : '') + (opts.wide ? ' wide' : '');
        return '<button type="button" class="' + classes + '" data-action="' + action + '"' +
            (opts.disabled ? ' disabled' : '') + '>' + (ICON[icon] || '') + '<span>' + esc(label) + '</span></button>';
    }

    function modeEyebrow() {
        if (state.mode === 'p2p') return state.isHost ? 'P2P · Host' : 'P2P · Guest';
        if (state.mode === 'local') return 'Pass & play';
        if (state.mode === 'bot') return 'Vs computer';
        return "Nick's Gambit";
    }

    function resultSummaryLine(res) {
        const loser = res.winner ? other(res.winner) : null;
        const loserName = res.winner === 'w' ? 'Black' : res.winner === 'b' ? 'White' : '';
        switch (res.reason) {
            case 'checkmate': return 'Checkmate — ' + loserName + ' has no escape.';
            case 'timeout': return loserName + ' ran out of time.';
            case 'resignation': return loserName + ' resigned the game.';
            case 'agreement': return 'Draw agreed by both players.';
            case 'abandoned': return loserName + ' left the game.';
            case 'stalemate': return 'Stalemate — no legal moves left.';
            case 'fifty-move': return 'Fifty moves without a pawn move or capture.';
            case 'threefold-repetition': return 'The same position appeared three times.';
            case 'insufficient-material': return 'Neither side has enough material to force mate.';
            default: return loser ? loserName + ' could not continue.' : 'The game is over.';
        }
    }

    function renderStatus() {
        let eyebrow = 'Ready to play';
        let title = 'Ready when you are.';
        let sub = 'Start a local game or invite a friend with one link.';
        let dot = 'idle';
        let actions = '';
        let cols = 0;

        if (isReviewing()) {
            const live = state.game.records.length;
            const ply = currentPly();
            eyebrow = 'Reviewing';
            dot = 'warn';
            title = ply === 0 ? 'Starting position' : (state.chaos.enabled ? 'Step ' : 'Move ') + ply + ' of ' + live;
            sub = state.autoPlaying
                ? 'Replaying the game. Press pause to stop.'
                : 'Step through the game with the arrows or the move list.';
            actions = statusAction('live', 'Return to live', 'play', { primary: true }) +
                statusAction('flip', 'Flip board', 'flip');
            cols = 2;
        } else if (state.phase === 'idle') {
            eyebrow = 'Ready to play';
            dot = 'idle';
            title = 'Ready when you are.';
            sub = 'Start a local game or invite a friend with one link. No account, no backend.';
            actions = statusAction('new', 'Set up a game', 'plus', { primary: true });
            cols = 1;
        } else if (state.phase === 'waiting') {
            eyebrow = 'Invite open';
            dot = 'warn';
            title = 'Waiting for a challenger';
            sub = 'Room ' + (state.roomCode || '—') + ' is live. Share the link and the game starts automatically.';
            actions = statusAction('copy-link', 'Copy link', 'copy', { primary: true }) +
                statusAction('cancel-waiting', 'Cancel', 'x');
            cols = 2;
        } else if (state.phase === 'playing') {
            const turn = state.game.state.turn;
            const turnName = turn === 'w' ? 'White' : 'Black';
            const check = Engine.inCheck(state.game.state, turn);
            eyebrow = modeEyebrow();
            dot = '';

            if (state.paused) {
                dot = 'bad';
                if (state.mode === 'p2p' && state.isHost) {
                    eyebrow = 'Opponent disconnected';
                    title = 'Connection lost';
                    sub = 'The clocks are paused. We will resume as soon as they reconnect — or claim the win whenever you like.';
                    actions = statusAction('claim-win', 'Claim win', 'flag', { primary: true }) +
                        statusAction('flip', 'Flip', 'flip');
                    cols = 2;
                } else {
                    eyebrow = 'Connection lost';
                    title = 'Reconnecting…';
                    sub = 'Holding your seat and pausing the clock. This usually takes just a moment.';
                    actions = statusAction('leave', 'Leave game', 'x');
                    cols = 1;
                }
            } else if (state.mode === 'local') {
                if (check) {
                    title = turnName + ' is in check';
                    sub = 'The king must be moved out of danger.';
                } else {
                    title = turnName + ' to move';
                    sub = 'Pass the device across the board when the turn changes.';
                }
                actions = statusAction('offer-draw', 'Agree draw', 'handshake') +
                    statusAction('resign', 'Resign', 'flag', { danger: true }) +
                    statusAction('flip', 'Flip', 'flip');
                cols = 3;
            } else if (state.mode === 'bot') {
                const myTurn = turn === state.humanColor;
                if (!myTurn) {
                    title = check ? 'Computer is in check' : 'Computer is thinking…';
                    sub = "Nick's Bot is looking for the best line.";
                } else if (check) {
                    title = 'You\'re in check';
                    sub = 'Move your king to safety.';
                } else {
                    title = 'Your move';
                    sub = 'Take your time — the clock is running.';
                }
                actions = statusAction('resign', 'Resign', 'flag', { danger: true }) +
                    statusAction('flip', 'Flip board', 'flip');
                cols = 2;
            } else {
                const myTurn = turn === state.myColor;
                const opponentName = playerFor(other(state.myColor)).name;
                if (state.drawOffer === 'incoming') {
                    dot = 'warn';
                    title = 'Draw offered';
                    sub = opponentName + ' offers a draw. Accept to split the point, or decline and play on.';
                    actions = statusAction('accept-draw', 'Accept draw', 'check', { primary: true }) +
                        statusAction('decline-draw', 'Decline', 'x') +
                        statusAction('flip', 'Flip', 'flip');
                    cols = 3;
                } else if (myTurn) {
                    if (check) {
                        dot = 'bad';
                        title = 'You\'re in check';
                        sub = 'Your king is under attack — make your move.';
                    } else {
                        title = 'Your move';
                        sub = state.drawOffer === 'outgoing'
                            ? 'Draw offered. Make a move to keep playing.'
                            : 'You are playing ' + (state.myColor === 'w' ? 'White' : 'Black') + '. Make your move.';
                    }
                    actions = statusAction('offer-draw', state.drawOffer === 'outgoing' ? 'Draw offered' : 'Offer draw', 'handshake',
                        { disabled: state.drawOffer === 'outgoing' }) +
                        statusAction('resign', 'Resign', 'flag', { danger: true }) +
                        statusAction('flip', 'Flip', 'flip');
                    cols = 3;
                } else {
                    if (check) {
                        dot = 'warn';
                        title = turnName + ' is in check';
                        sub = opponentName + ' must find a way out.';
                    } else {
                        title = 'Opponent\'s move';
                        sub = state.drawOffer === 'outgoing'
                            ? 'Draw offered. Waiting for a reply.'
                            : 'Waiting for ' + opponentName + '…';
                    }
                    actions = statusAction('offer-draw', state.drawOffer === 'outgoing' ? 'Draw offered' : 'Offer draw', 'handshake',
                        { disabled: state.drawOffer === 'outgoing' }) +
                        statusAction('resign', 'Resign', 'flag', { danger: true }) +
                        statusAction('flip', 'Flip', 'flip');
                    cols = 3;
                }
            }
        } else if (state.phase === 'over' && state.result) {
            const res = state.result;
            eyebrow = modeEyebrow();
            dot = 'idle';
            if (res.winner) {
                title = (res.winner === 'w' ? 'White' : 'Black') + ' wins';
            } else {
                title = 'Draw';
            }
            sub = resultSummaryLine(res);
            if (state.mode === 'p2p') {
                if (!state.opponentOnline) {
                    actions = statusAction('review', 'Review game', 'eye') + statusAction('flip', 'Flip', 'flip');
                    cols = 2;
                } else if (state.rematch.incoming) {
                    actions = statusAction('rematch', 'Accept rematch', 'refresh', { primary: true }) +
                        statusAction('review', 'Review', 'eye') + statusAction('flip', 'Flip', 'flip');
                    cols = 3;
                } else if (state.rematch.outgoing || state.rematch.acceptedPending) {
                    sub += ' Rematch offered.';
                    actions = statusAction('review', 'Review game', 'eye') + statusAction('flip', 'Flip', 'flip');
                    cols = 2;
                } else {
                    actions = statusAction('rematch', 'Rematch', 'refresh', { primary: true }) +
                        statusAction('review', 'Review', 'eye') + statusAction('flip', 'Flip', 'flip');
                    cols = 3;
                }
            } else {
                actions = statusAction('rematch', 'Play again', 'refresh', { primary: true }) +
                    statusAction('review', 'Review', 'eye') + statusAction('flip', 'Flip', 'flip');
                cols = 3;
            }
        }

        if (state.chaos.enabled && state.phase === 'playing' && !state.paused && !isReviewing()) {
            eyebrow += ' · Chaos';
            const activeIsHuman = state.mode === 'local' ||
                (state.mode === 'p2p' && state.game.state.turn === state.myColor) ||
                (state.mode === 'bot' && state.game.state.turn === state.humanColor);
            if (activeIsHuman && state.chaos.targeting) {
                sub = 'Choose a target for your card on the board, or cancel it.';
            } else if (activeIsHuman && state.chaos.playedThisTurn) {
                sub = 'Card played — now make your chess move.';
            }
        }
        $('statusEyebrow').textContent = eyebrow;
        $('statusTitle').textContent = title;
        $('statusSub').textContent = sub;
        $('statusDot').className = 'status-dot' + (dot ? ' ' + dot : '');
        const actionsEl = $('statusActions');
        actionsEl.className = 'status-actions' + (cols === 2 ? ' cols-2' : cols === 1 ? ' cols-1' : '');
        actionsEl.innerHTML = actions;
    }

    function renderHeaderStatus() {
        const el = $('headerStatus');
        const text = $('headerStatusText');
        if (state.mode === 'p2p' && (state.phase === 'playing' || state.phase === 'over')) {
            el.hidden = false;
            const online = state.opponentOnline && !state.paused;
            el.classList.toggle('offline', !online);
            text.textContent = online ? 'P2P live' : 'P2P reconnecting';
        } else {
            el.hidden = true;
        }
    }

    function describeCardPrompt(targeting) {
        const def = CHAOS_TYPES[targeting.type];
        if (!def) return '';
        if (targeting.stage === 2 && def.prompt2) return def.prompt2;
        return def.prompt || def.text;
    }

    function renderChaosPanel() {
        const panel = $('chaosPanel');
        if (!state.chaos || !state.chaos.enabled) {
            panel.hidden = true;
            return;
        }
        const chaos = state.chaos;
        panel.hidden = false;
        $('chaosDeckMeta').textContent = 'Deck ' + chaos.deck.length + ' · Discard ' + chaos.discard.length;
        const livePhase = state.phase === 'playing' && !state.paused && !isReviewing();
        let html = '';

        function addHand(color, hidden, label) {
            const cards = chaos.hands[color] || [];
            if (hidden) {
                html += '<div class="chaos-hand"><div class="chaos-hand-label"><span>' + esc(label) + '</span><span>' +
                    cards.length + (cards.length === 1 ? ' card' : ' cards') + '</span></div><div class="chaos-backs">';
                if (cards.length) {
                    for (let i = 0; i < cards.length; i++) html += '<span class="chaos-card-back" aria-hidden="true"></span>';
                } else {
                    html += '<span class="chaos-none">No cards</span>';
                }
                html += '</div></div>';
                return;
            }
            const canPlay = canPlayCardsFor(color);
            const handHint = canPlay ? 'Play one before your move' :
                (livePhase && state.game.state.turn === color && chaos.playedThisTurn ? 'Card played' : '');
            html += '<div class="chaos-hand"><div class="chaos-hand-label"><span>' + esc(label) + '</span><span>' +
                handHint + '</span></div><div class="chaos-cards">';
            cards.forEach(function (card) {
                const def = CHAOS_TYPES[card.type];
                if (!def) return;
                const selected = !!(chaos.targeting && chaos.targeting.cardId === card.id);
                const disabled = !canPlay;
                const title = def.name + ': ' + def.text;
                html += '<button type="button" class="chaos-card card-' + card.type +
                    (selected ? ' selected' : '') + (disabled ? ' is-disabled' : '') +
                    '" data-card-id="' + esc(card.id) + '" data-card-color="' + color +
                    '" aria-pressed="' + (selected ? 'true' : 'false') + '" aria-disabled="' + (disabled ? 'true' : 'false') +
                    '" title="' + esc(title) + '">' +
                    '<span class="chaos-card-strip"></span>' +
                    '<span class="chaos-card-icon">' + def.icon + '</span>' +
                    '<span class="chaos-card-name">' + esc(def.name) + '</span>' +
                    '<span class="chaos-card-text">' + esc(def.short) + '</span></button>';
            });
            if (!cards.length) html += '<span class="chaos-hand-empty">No cards in hand — you draw after your move.</span>';
            html += '</div></div>';
        }

        if (state.mode === 'local') {
            addHand('w', false, 'White' + (livePhase && state.game.state.turn === 'w' ? ' · to move' : ''));
            addHand('b', false, 'Black' + (livePhase && state.game.state.turn === 'b' ? ' · to move' : ''));
        } else {
            const me = state.mode === 'p2p' ? state.myColor : state.humanColor;
            if (me) {
                addHand(me, false, 'Your hand');
                addHand(other(me), true, playerFor(other(me)).name);
            }
        }
        $('chaosHands').innerHTML = html;

        if (chaos.targeting && livePhase) {
            $('chaosPromptText').textContent = describeCardPrompt(chaos.targeting);
            $('chaosPrompt').hidden = false;
        } else {
            $('chaosPrompt').hidden = true;
        }
    }

    function renderMoves() {
        const records = state.game.records;
        const live = records.length;
        const cur = currentPly();
        const listEl = $('moveList');
        const scrollEl = $('movesScroll');
        $('movesEmpty').hidden = live > 0;
        if (!live) {
            listEl.innerHTML = '';
            return;
        }
        let html = '';
        if (state.chaos.enabled) {
            for (let i = 0; i < live; i++) {
                const record = records[i];
                const ply = i + 1;
                const isCurrent = cur === ply;
                if (record.kind === 'card') {
                    const type = record.cardType || '';
                    html += '<div class="move-row card-event"><span class="move-no" aria-hidden="true">✦</span>' +
                        '<button type="button" class="move-cell card-cell card-' + esc(type) + (isCurrent ? ' current' : '') +
                        '" data-ply="' + ply + '">' + esc(record.san) + '</button></div>';
                } else {
                    const num = record.before && record.before.fullmove ? record.before.fullmove : 1;
                    const isWhite = record.move && record.move.color === 'w';
                    html += '<div class="move-row chaos-move"><span class="move-no">' + (isWhite ? num + '.' : num + '...') + '</span>';
                    if (isWhite) {
                        html += '<button type="button" class="move-cell' + (isCurrent ? ' current' : '') + '" data-ply="' + ply + '">' + esc(record.san) + '</button>' +
                            '<span class="move-cell empty" aria-hidden="true">&nbsp;</span>';
                    } else {
                        html += '<span class="move-cell empty" aria-hidden="true">&nbsp;</span>' +
                            '<button type="button" class="move-cell' + (isCurrent ? ' current' : '') + '" data-ply="' + ply + '">' + esc(record.san) + '</button>';
                    }
                    html += '</div>';
                }
            }
            listEl.innerHTML = html;
            if (state.viewPly === null) {
                scrollEl.scrollTop = scrollEl.scrollHeight;
            } else {
                const cell = listEl.querySelector('.move-cell.current');
                if (cell) {
                    const cr = cell.getBoundingClientRect();
                    const sr = scrollEl.getBoundingClientRect();
                    if (cr.top < sr.top) scrollEl.scrollTop -= (sr.top - cr.top + 8);
                    else if (cr.bottom > sr.bottom) scrollEl.scrollTop += (cr.bottom - sr.bottom + 8);
                } else {
                    scrollEl.scrollTop = 0;
                }
            }
            return;
        }
        for (let i = 0; i < live; i += 2) {
            const white = records[i];
            const black = records[i + 1];
            const wPly = i + 1;
            const bPly = i + 2;
            html += '<div class="move-row"><span class="move-no">' + (i / 2 + 1) + '.</span>';
            html += '<button type="button" class="move-cell' + (cur === wPly ? ' current' : '') + '" data-ply="' + wPly + '">' + esc(white.san) + '</button>';
            if (black) {
                html += '<button type="button" class="move-cell' + (cur === bPly ? ' current' : '') + '" data-ply="' + bPly + '">' + esc(black.san) + '</button>';
            } else {
                html += '<span class="move-cell empty" aria-hidden="true">&nbsp;</span>';
            }
            html += '</div>';
        }
        listEl.innerHTML = html;
        if (state.viewPly === null) {
            scrollEl.scrollTop = scrollEl.scrollHeight;
        } else {
            const cell = listEl.querySelector('.move-cell.current');
            if (cell) {
                const cr = cell.getBoundingClientRect();
                const sr = scrollEl.getBoundingClientRect();
                if (cr.top < sr.top) scrollEl.scrollTop -= (sr.top - cr.top + 8);
                else if (cr.bottom > sr.bottom) scrollEl.scrollTop += (cr.bottom - sr.bottom + 8);
            } else {
                scrollEl.scrollTop = 0;
            }
        }
    }

    function renderReviewUI() {
        const live = state.game.records.length;
        const cur = currentPly();
        const reviewing = state.viewPly !== null;
        const none = live === 0;
        $('firstBtn').disabled = none || cur <= 0;
        $('prevBtn').disabled = none || cur <= 0;
        $('nextBtn').disabled = none || cur >= live;
        $('lastBtn').disabled = none || cur >= live;
        $('replayBtn').disabled = none;
        $('replayBtn').classList.toggle('playing', state.autoPlaying);
        $('replayBtn').title = state.autoPlaying ? 'Pause replay' : 'Replay from start';
        $('replayBtn').setAttribute('aria-label', state.autoPlaying ? 'Pause replay' : 'Replay from start');
        $('reviewPos').textContent = none ? 'Live' : reviewing ? cur + ' / ' + live : 'Live';
        $('liveBtn').hidden = !reviewing;
    }

    function renderMeta() {
        const chip = $('metaChip');
        let text;
        if (!state.config) {
            text = 'No game yet';
        } else if (state.mode === 'p2p') {
            text = metaForConfig(state.config) + ' · P2P';
        } else if (state.mode === 'bot') {
            text = metaForConfig(state.config) + ' · ' + (state.botLevel >= 2 ? 'Club' : 'Casual');
        } else {
            text = metaForConfig(state.config);
        }
        if (state.chaos.enabled) text += ' · Chaos';
        chip.textContent = text;
    }

    function updatePgnButtons() {
        const disabled = state.game.records.length === 0;
        $('copyPgnBtn').disabled = disabled;
        $('downloadPgnBtn').disabled = disabled;
    }

    function renderAll() {
        renderPlayers();
        renderBoard();
        renderStatus();
        renderChaosPanel();
        renderMoves();
        renderReviewUI();
        renderMeta();
        renderHeaderStatus();
        updatePgnButtons();
    }

    // ---------------------------------------------------------------------
    // Review / replay
    // ---------------------------------------------------------------------

    function stopReplay(render) {
        if (state.replayTimer) {
            window.clearInterval(state.replayTimer);
            state.replayTimer = null;
        }
        const wasPlaying = state.autoPlaying;
        state.autoPlaying = false;
        if (render !== false && wasPlaying) {
            renderReviewUI();
        }
    }

    function setViewPly(ply, keepReplay) {
        const live = state.game.records.length;
        const next = clamp(ply, 0, live);
        state.viewPly = next >= live ? null : next;
        state.selected = null;
        state.legalForSelected = [];
        if (state.chaos && state.chaos.targeting) state.chaos.targeting = null;
        if (state.pendingPromotion) {
            state.pendingPromotion = null;
            hideLayer('promoLayer');
        }
        renderAll();
    }

    function goToPly(ply) {
        stopReplay();
        setViewPly(ply, false);
    }

    function returnToLive() {
        goToPly(state.game.records.length);
    }

    function startReplay() {
        if (state.autoPlaying) {
            stopReplay();
            renderStatus();
            return;
        }
        const live = state.game.records.length;
        if (!live) return;
        state.autoPlaying = true;
        setViewPly(0, true);
        state.replayTimer = window.setInterval(function () {
            if (!state.autoPlaying) return;
            const liveNow = state.game.records.length;
            const cur = currentPly();
            if (cur >= liveNow) {
                stopReplay();
                renderStatus();
                return;
            }
            setViewPly(cur + 1, true);
            if (cur + 1 >= liveNow) {
                stopReplay();
                renderStatus();
            }
        }, 850);
        renderReviewUI();
        renderStatus();
    }

    function enterReview() {
        if (!state.game.records.length) return;
        stopReplay();
        setViewPly(0, false);
    }

    // ---------------------------------------------------------------------
    // PGN
    // ---------------------------------------------------------------------

    function pgnName(name) {
        return String(name || '').replace(/["\r\n]/g, '').replace(/[\[\]]/g, '(').slice(0, 60);
    }

    function buildPgn() {
        const recs = state.game.records;
        const now = new Date();
        const dateStr = now.getFullYear() + '.' + String(now.getMonth() + 1).padStart(2, '0') + '.' +
            String(now.getDate()).padStart(2, '0');
        const result = state.result ? state.result.result : '*';
        const headers = [
            ['Event', 'Casual Game'],
            ['Site', "Nick's Gambit (nickshulhin.com)"],
            ['Date', dateStr],
            ['White', pgnName(playerFor('w').name)],
            ['Black', pgnName(playerFor('b').name)],
            ['Result', result]
        ];
        if (state.config) {
            headers.push(['TimeControl', state.config.unlimited ? '-' : (state.config.baseMs / 1000) + '+' + (state.config.incMs / 1000)]);
        }
        if (state.chaos.enabled) headers.push(['Variant', "Nick's Gambit Chaos"]);
        if (state.result) headers.push(['Termination', state.result.reason]);
        let out = headers.map(function (pair) { return '[' + pair[0] + ' "' + pair[1] + '"]'; }).join('\n') + '\n\n';
        const tokens = [];
        if (state.chaos.enabled) {
            let moveNo = 1;
            let needNumber = true;
            recs.forEach(function (record) {
                if (record.kind === 'card') {
                    tokens.push('{' + record.san + '}');
                    return;
                }
                if (!record.move) return;
                if (record.move.color === 'w') {
                    tokens.push(moveNo + '.');
                    tokens.push(record.san);
                    needNumber = false;
                } else {
                    if (needNumber) tokens.push(moveNo + '...');
                    tokens.push(record.san);
                    moveNo++;
                    needNumber = true;
                }
            });
        } else {
            for (let i = 0; i < recs.length; i += 2) {
                tokens.push((i / 2 + 1) + '.');
                tokens.push(recs[i].san);
                if (recs[i + 1]) tokens.push(recs[i + 1].san);
            }
        }
        tokens.push(result);
        const lines = [];
        let line = '';
        tokens.forEach(function (token) {
            if (line && (line + ' ' + token).length > 80) {
                lines.push(line);
                line = token;
            } else {
                line = line ? line + ' ' + token : token;
            }
        });
        if (line) lines.push(line);
        return out + lines.join('\n') + '\n';
    }

    function downloadPgn() {
        if (!state.game.records.length) return;
        const now = new Date();
        const stamp = now.getFullYear() + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0') +
            '-' + String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0');
        const blob = new Blob([buildPgn()], { type: 'application/x-chess-pgn;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'nicks-gambit-' + stamp + '.pgn';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        showToast('PGN downloaded.');
    }

    // ---------------------------------------------------------------------
    // Clocks and game lifecycle
    // ---------------------------------------------------------------------

    function settleActiveClock(now) {
        if (!state.config || state.config.unlimited) return;
        if (!state.clockRunning || state.clockStartedAt == null || !state.clockActive) return;
        const active = state.clockActive;
        state.clocks[active] = Math.max(0, state.clocks[active] - (now - state.clockStartedAt));
        state.clockStartedAt = null;
        state.clockRunning = false;
    }

    function pauseClocks() {
        settleActiveClock(Date.now());
        state.clockRunning = false;
        state.clockStartedAt = null;
    }

    function resumeClock(color) {
        state.clockActive = color;
        state.clockStartedAt = Date.now();
        state.clockRunning = true;
        state.flagGraceColor = null;
        state.flagGraceSince = 0;
    }

    function clearAllGameTimers() {
        if (state.resultTimer) {
            window.clearTimeout(state.resultTimer);
            state.resultTimer = null;
        }
        if (state.botTimer) {
            window.clearTimeout(state.botTimer);
            state.botTimer = null;
        }
        state.botToken++;
        if (state.replayTimer) {
            window.clearInterval(state.replayTimer);
            state.replayTimer = null;
        }
        state.autoPlaying = false;
    }

    function tickClocks(force) {
        if (state.phase !== 'playing' || state.paused || !state.config || state.config.unlimited) return false;
        if (!state.clockRunning || state.clockStartedAt == null || !state.clockActive) return false;
        const now = Date.now();
        const active = state.clockActive;
        const remaining = state.clocks[active] - (now - state.clockStartedAt);
        if (remaining <= 0) {
            // Online: give an opponent's move that is already in flight a
            // short grace window before flagging on our local clock.
            if (state.mode === 'p2p' && active !== state.myColor) {
                if (state.flagGraceColor !== active) {
                    state.flagGraceColor = active;
                    state.flagGraceSince = now;
                }
                if (now - state.flagGraceSince < 350) {
                    updateClockDisplays(now);
                    return false;
                }
            }
            state.clocks[active] = 0;
            state.clockRunning = false;
            state.clockStartedAt = null;
            updateClockDisplays(now);
            handleTimeout(active);
            return true;
        }
        state.flagGraceColor = null;
        state.flagGraceSince = 0;
        updateClockDisplays(now);
        return false;
    }

    function handleTimeout(loser) {
        if (state.phase !== 'playing') return;
        const winner = other(loser);
        endGame(makeResult('timeout', winner), { send: state.mode === 'p2p' });
    }

    function scheduleResultModal(delay) {
        if (state.resultTimer) window.clearTimeout(state.resultTimer);
        state.resultTimer = window.setTimeout(function () {
            state.resultTimer = null;
            if (state.phase === 'over' && state.result && !isReviewing()) showResultModal();
        }, delay == null ? 800 : delay);
    }

    function endGame(res, opts) {
        opts = opts || {};
        if (state.phase !== 'playing') return;
        const now = Date.now();
        if (state.config && !state.config.unlimited) settleActiveClock(now);
        state.clockRunning = false;
        state.clockStartedAt = null;
        state.clockActive = null;
        state.paused = false;
        state.reconnecting = false;
        state.botThinking = false;
        state.botToken++;
        if (state.botTimer) {
            window.clearTimeout(state.botTimer);
            state.botTimer = null;
        }
        stopReplay(true);
        if (state.pendingPromotion) {
            state.pendingPromotion = null;
            hideLayer('promoLayer');
        }
        state.selected = null;
        state.legalForSelected = [];
        state.drawOffer = null;
        if (state.chaos) state.chaos.targeting = null;
        state.phase = 'over';
        state.result = res;
        state.viewPly = null;
        if (state.mode === 'p2p') {
            state.rematch = freshRematch();
            if (opts.send) {
                sendMsg({ t: 'gameover', reason: res.reason, winner: res.winner, result: res.result });
            }
        }
        if (opts.sound !== false) Sound.end(res.winner !== null);
        renderAll();
        if (opts.modal !== false) scheduleResultModal(opts.delay == null ? 800 : opts.delay);
    }

    function startLocalGame(def) {
        clearAllGameTimers();
        clearBoardFx();
        closeAllModals();
        state.mode = def.mode;
        state.phase = 'playing';
        state.config = def.config;
        state.players = def.players;
        state.orientation = def.orientation || 'w';
        state.humanColor = def.humanColor || null;
        state.botColor = def.botColor || null;
        state.botLevel = def.botLevel || 1;
        state.botThinking = false;
        state.isHost = false;
        state.roomCode = null;
        state.opponentOnline = true;
        state.onlineMeta = null;
        state.myColor = null;
        const style = def.style === 'chaos' ? 'chaos' : 'classic';
        state.definition = {
            mode: def.mode, config: def.config, players: def.players, orientation: def.orientation || 'w',
            humanColor: def.humanColor || null, botColor: def.botColor || null, botLevel: def.botLevel || 1,
            style: style
        };
        state.chaos = style === 'chaos'
            ? createChaosState(isFinite(Number(def.chaosSeed)) ? Number(def.chaosSeed) >>> 0 : newChaosSeed())
            : emptyChaos();
        state.game.reset();
        state.clocks = { w: def.config.baseMs, b: def.config.baseMs };
        state.clockActive = 'w';
        state.clockRunning = true;
        state.clockStartedAt = Date.now();
        state.flagGraceColor = null;
        state.flagGraceSince = 0;
        state.paused = false;
        state.reconnecting = false;
        state.result = null;
        state.drawOffer = null;
        state.rematch = freshRematch();
        state.viewPly = null;
        state.selected = null;
        state.legalForSelected = [];
        state.pendingPromotion = null;
        state.lastAnimated = null;
        if (def.mode === 'bot' && def.botColor === 'w') {
            state.botThinking = true;
            scheduleBotMove(520);
        }
        renderAll();
    }

    function startFromDefinition() {
        if (!state.definition) return;
        if (state.mode !== 'local' && state.mode !== 'bot') return;
        const def = state.definition;
        startLocalGame({
            mode: def.mode, config: def.config, players: def.players, orientation: def.orientation,
            humanColor: def.humanColor, botColor: def.botColor, botLevel: def.botLevel, style: def.style
        });
    }

    function checkAndFinishMoveStatus(status, record) {
        if (status.over) {
            endGame(resultFromStatus(status), { send: false, sound: false });
            playMoveSound(record, status, true);
            return true;
        }
        return false;
    }

    function afterMoveChaos(mover, status) {
        if (!state.chaos.enabled) return;
        state.chaos.targeting = null;
        state.chaos.playedThisTurn = false;
        if (!status.over) drawChaosCards(state.chaos, mover, 1);
    }

    function performMove(from, to, promotion, opts) {
        opts = opts || {};
        const actorBot = opts.actor === 'bot';
        if (state.phase !== 'playing' || state.paused || state.viewPly !== null || state.pendingPromotion) return false;
        if (state.chaos.enabled && state.chaos.targeting) return false;
        const turn = state.game.state.turn;
        if (state.mode === 'p2p') {
            if (turn !== state.myColor) return false;
        } else if (state.mode === 'bot') {
            if (actorBot) { if (turn !== state.botColor) return false; }
            else if (turn !== state.humanColor) return false;
        } else if (state.mode === 'local') {
            if (actorBot) return false;
        } else {
            return false;
        }
        if (tickClocks(true)) return false;

        const mover = turn;
        const plyBefore = state.game.records.length;
        const record = state.game.move(from, to, promotion);
        if (!record) return false;

        const now = Date.now();
        if (!state.config.unlimited) {
            settleActiveClock(now);
            state.clocks[mover] += state.config.incMs;
        }
        state.clockRunning = false;
        state.clockStartedAt = null;
        state.clockActive = other(mover);

        state.lastAnimated = { from: record.move.from, to: record.move.to };
        state.selected = null;
        state.legalForSelected = [];
        state.pendingPromotion = null;
        state.viewPly = null;
        state.drawOffer = null;
        stopReplay(true);

        const status = state.game.status();
        if (state.chaos.enabled) afterMoveChaos(mover, status);
        if (state.mode === 'p2p') {
            sendMsg({
                t: 'move',
                from: Engine.squareName(record.move.from),
                to: Engine.squareName(record.move.to),
                promotion: record.move.promotion || undefined,
                ply: plyBefore,
                clock: state.config.unlimited ? undefined : Math.max(0, Math.round(state.clocks[mover]))
            });
        }

        if (checkAndFinishMoveStatus(status, record)) return true;

        resumeClock(state.clockActive);
        if (state.mode === 'bot' && state.clockActive === state.botColor) {
            state.botThinking = true;
            scheduleBotMove(actorBot ? 430 : 380);
        } else {
            state.botThinking = false;
        }
        playMoveSound(record, status, false);
        renderAll();
        return true;
    }

    function scheduleBotMove(delay) {
        if (state.botTimer) window.clearTimeout(state.botTimer);
        const token = ++state.botToken;
        state.botTimer = window.setTimeout(function () {
            state.botTimer = null;
            if (token !== state.botToken) return;
            if (state.mode !== 'bot' || state.phase !== 'playing' || state.paused) return;
            if (state.game.state.turn !== state.botColor) return;
            if (tickClocks(true)) return;
            if (state.chaos.enabled && !state.chaos.playedThisTurn) {
                const plan = botPlanCard();
                if (plan) {
                    state.botThinking = true;
                    if (executeCardPlay(state.botColor, plan.cardId, plan.targets, { bot: true })) {
                        scheduleBotMove(440);
                        return;
                    }
                    if (state.phase !== 'playing') return;
                }
            }
            let move = null;
            try {
                move = Engine.chooseBotMove(state.game.state, state.botLevel);
            } catch (err) {
                move = null;
            }
            state.botThinking = false;
            if (!move) {
                const status = state.game.status();
                if (status.over) endGame(resultFromStatus(status), { send: false });
                return;
            }
            performMove(move.from, move.to, move.promotion, { actor: 'bot' });
        }, delay);
    }

    function receiveOnlineMove(msg) {
        if (state.mode !== 'p2p' || state.phase !== 'playing' || state.paused) return;
        const expected = other(state.myColor);
        if (state.game.state.turn !== expected) return;
        if (typeof msg.from !== 'string' || typeof msg.to !== 'string') return;
        const plyBefore = state.game.records.length;
        if (typeof msg.ply === 'number' && msg.ply !== plyBefore) return;
        if (tickClocks(true)) return;

        const record = state.game.move(msg.from, msg.to, typeof msg.promotion === 'string' ? msg.promotion : undefined);
        if (!record) return;
        const mover = record.move.color;
        if (mover !== expected) return;

        state.clockRunning = false;
        state.clockStartedAt = null;
        state.clockActive = state.myColor;
        if (!state.config.unlimited) {
            if (typeof msg.clock === 'number' && isFinite(msg.clock)) {
                state.clocks[mover] = clamp(Math.round(msg.clock), 0, MAX_CLOCK_MS);
            }
        }
        state.lastAnimated = { from: record.move.from, to: record.move.to };
        state.selected = null;
        state.legalForSelected = [];
        state.pendingPromotion = null;
        state.viewPly = null;
        state.drawOffer = null;
        stopReplay(true);

        const status = state.game.status();
        if (state.chaos.enabled) afterMoveChaos(mover, status);
        if (checkAndFinishMoveStatus(status, record)) return;
        resumeClock(state.clockActive);
        playMoveSound(record, status, false);
        renderAll();
    }

    // ---------------------------------------------------------------------
    // Chaos card play: local, bot, online and remote paths
    // ---------------------------------------------------------------------

    function applyHeistClocks(color) {
        const opp = other(color);
        state.clocks[color] = Math.min(MAX_CLOCK_MS, state.clocks[color] + 30000);
        const before = state.clocks[opp];
        state.clocks[opp] = Math.min(before, Math.max(500, before - 15000));
    }

    function executeCardPlay(color, cardId, targets, opts) {
        opts = opts || {};
        if (!state.chaos.enabled || state.phase !== 'playing') return false;
        if (state.game.state.turn !== color) return false;
        if (state.chaos.playedThisTurn) return false;
        const hand = state.chaos.hands[color];
        let handIndex = -1;
        for (let i = 0; i < hand.length; i++) {
            if (hand[i].id === cardId) { handIndex = i; break; }
        }
        if (handIndex < 0) return false;
        const card = hand[handIndex];
        const def = CHAOS_TYPES[card.type];
        if (!def) return false;
        if (!opts.remote && tickClocks(true)) return false;

        const timed = !!(state.config && !state.config.unlimited);
        const beforeState = Engine.cloneState(state.game.state);
        const effectTargets = {
            from: targets && Number.isInteger(targets.from) ? targets.from : undefined,
            to: targets && Number.isInteger(targets.to) ? targets.to : undefined
        };
        let after = null;
        let san = '';
        let meta = null;
        if (card.type === 'heist') {
            after = Engine.cloneState(state.game.state);
            san = timed ? 'Time Heist +30s/−15s' : 'Time Heist +2 cards';
        } else {
            const result = applyBoardCard(state.game.state, card.type, targets || {}, color);
            if (!result) return false;
            after = result.after;
            san = result.san;
            meta = result.meta;
        }

        hand.splice(handIndex, 1);
        state.chaos.discard.push(card);

        let clockSnapshot = null;
        if (card.type === 'heist') {
            if (timed) {
                applyHeistClocks(color);
                const now = Date.now();
                clockSnapshot = {
                    w: Math.max(0, Math.round(remainingFor('w', now))),
                    b: Math.max(0, Math.round(remainingFor('b', now)))
                };
            } else {
                drawChaosCards(state.chaos, color, 2);
            }
        }

        state.game.recordEffect(after, { san: san, cardType: card.type, meta: meta });
        state.chaos.playedThisTurn = true;
        state.chaos.targeting = null;
        state.selected = null;
        state.legalForSelected = [];

        if (!opts.remote && state.mode === 'p2p') {
            sendMsg({
                t: 'card',
                cardId: card.id,
                cardType: card.type,
                from: targets && Number.isInteger(targets.from) ? Engine.squareName(targets.from) : undefined,
                to: targets && Number.isInteger(targets.to) ? Engine.squareName(targets.to) : undefined,
                clocks: clockSnapshot || undefined,
                activeColor: state.clockActive || color
            });
        }

        if (opts.clockSnapshot && card.type === 'heist' && timed) {
            const snap = opts.clockSnapshot;
            state.clocks = {
                w: clamp(Number(snap.w) || 0, 0, MAX_CLOCK_MS),
                b: clamp(Number(snap.b) || 0, 0, MAX_CLOCK_MS)
            };
            let active = opts.clockActive === 'b' ? 'b' : opts.clockActive === 'w' ? 'w' : color;
            if (active !== color) active = color;
            resumeClock(active);
        }

        Sound.card();
        renderAll();
        playCardVisualEffect(card.type, {
            color: color, targets: effectTargets, before: beforeState, timed: timed
        });
        return true;
    }

    function showCardDeniedToast(color) {
        if (!state.chaos.enabled || state.phase !== 'playing') return;
        if (isReviewing()) {
            showToast('Return to live to play a card.');
        } else if (state.paused) {
            showToast('Cards are paused while the connection is restored.');
        } else if (state.chaos.playedThisTurn) {
            showToast('Only one card per turn.');
        } else if (state.game.state.turn !== color) {
            if (state.mode === 'local') showToast('It is ' + (state.game.state.turn === 'w' ? 'White' : 'Black') + '\'s turn.');
            else showToast('Wait for your turn to play a card.');
        }
    }

    function beginCardPlay(color, cardId) {
        if (!canPlayCardsFor(color)) {
            showCardDeniedToast(color);
            return;
        }
        if (tickClocks(true)) return;
        const card = cardIdAt(color, cardId);
        if (!card) return;
        const def = CHAOS_TYPES[card.type];
        if (!def) return;
        if (state.chaos.targeting && state.chaos.targeting.cardId === cardId) {
            cancelCardTargeting();
            return;
        }
        if (def.stages === 0) {
            executeCardPlay(color, cardId, {});
            return;
        }
        const targeting = {
            cardId: cardId,
            type: card.type,
            stage: def.stages > 1 ? 1 : 0,
            from: null
        };
        const targets = computeCardTargets(targeting);
        if (!targets.size) {
            showToast(def.name + ' has no valid targets right now.');
            return;
        }
        state.chaos.targeting = targeting;
        state.selected = null;
        state.legalForSelected = [];
        renderAll();
    }

    function cancelCardTargeting() {
        if (!state.chaos || !state.chaos.targeting) return;
        state.chaos.targeting = null;
        renderAll();
    }

    function handleCardTargetClick(index) {
        if (!state.chaos.enabled || !state.chaos.targeting) return;
        if (!canPlayCardsFor(state.game.state.turn)) {
            cancelCardTargeting();
            return;
        }
        const targeting = state.chaos.targeting;
        const targets = computeCardTargets(targeting);
        if (!targets.has(index)) return;
        const color = state.game.state.turn;
        const kind = targets.get(index);
        if (kind === 'pick') {
            targeting.from = index;
            targeting.stage = 2;
            renderAll();
            return;
        }
        if (targeting.type === 'teleport' || targeting.type === 'swap') {
            if (!executeCardPlay(color, targeting.cardId, { from: targeting.from, to: index })) {
                renderAll();
            }
        } else if (!executeCardPlay(color, targeting.cardId, { to: index })) {
            renderAll();
        }
    }

    function receiveOnlineCard(msg) {
        if (state.mode !== 'p2p' || state.phase !== 'playing' || state.paused || !state.chaos.enabled) return;
        const activeColor = other(state.myColor);
        if (state.game.state.turn !== activeColor) return;
        if (typeof msg.cardId !== 'string' || typeof msg.cardType !== 'string') return;
        const card = cardIdAt(activeColor, msg.cardId);
        if (!card || card.type !== msg.cardType) return;
        if (state.chaos.playedThisTurn) return;
        const targets = {};
        if (msg.from !== undefined) {
            const from = Engine.squareToIndex(msg.from);
            if (from < 0) return;
            targets.from = from;
        }
        if (msg.to !== undefined) {
            const to = Engine.squareToIndex(msg.to);
            if (to < 0) return;
            targets.to = to;
        }
        stopReplay(true);
        state.viewPly = null;
        const played = executeCardPlay(activeColor, msg.cardId, targets, {
            remote: true,
            clockSnapshot: msg.clocks,
            clockActive: msg.activeColor
        });
        if (played) {
            renderAll();
        }
    }

    // ----- Bot card heuristics -----

    function cardValue(piece) {
        return PIECE_VALUE[piece.toLowerCase()] || 0;
    }

    function botPlanCard() {
        if (!state.chaos.enabled || state.chaos.playedThisTurn || state.paused) return null;
        const color = state.botColor;
        const enemy = other(color);
        if (state.game.state.turn !== color) return null;
        const hand = state.chaos.hands[color];
        if (!hand.length) return null;
        const chance = state.botLevel >= 2 ? 0.9 : 0.7;
        if (Math.random() > chance) return null;
        const base = state.game.state;
        const board = base.board;
        const enemyKing = board.indexOf(enemy === 'w' ? 'K' : 'k');
        const priority = ['heist', 'dynamite', 'airdrop', 'defection', 'teleport', 'swap'];

        for (let p = 0; p < priority.length; p++) {
            const type = priority[p];
            const card = hand.find(function (c) { return c.type === type; });
            if (!card) continue;
            const targets = {};
            if (type === 'heist') {
                return { cardId: card.id, targets: {} };
            }
            if (type === 'dynamite') {
                let best = null;
                let bestScore = -1;
                for (let sq = 0; sq < 64; sq++) {
                    const piece = board[sq];
                    if (!piece || colorOf(piece) !== enemy) continue;
                    const kind = piece.toLowerCase();
                    if (kind !== 'p' && kind !== 'n') continue;
                    if (!applyBoardCard(base, 'dynamite', { to: sq }, color)) continue;
                    const score = kind === 'n' ? 3 : 1 + (7 - (sq >> 3)) * 0.05;
                    if (score > bestScore) { bestScore = score; best = sq; }
                }
                if (best !== null) { targets.to = best; return { cardId: card.id, targets: targets }; }
            } else if (type === 'airdrop') {
                let best = null;
                let bestScore = Infinity;
                for (let sq = 0; sq < 64; sq++) {
                    if (board[sq]) continue;
                    if (!applyBoardCard(base, 'airdrop', { to: sq }, color)) continue;
                    const r = sq >> 3;
                    const c = sq & 7;
                    const center = Math.abs(r - 3.5) + Math.abs(c - 3.5);
                    const kingDist = enemyKing >= 0 ? Math.abs(r - (enemyKing >> 3)) + Math.abs(c - (enemyKing & 7)) : 7;
                    const score = center * 0.8 + kingDist * 0.35;
                    if (score < bestScore) { bestScore = score; best = sq; }
                }
                if (best !== null) { targets.to = best; return { cardId: card.id, targets: targets }; }
            } else if (type === 'defection') {
                let best = null;
                let bestScore = -1;
                for (let sq = 0; sq < 64; sq++) {
                    const piece = board[sq];
                    if (!piece || colorOf(piece) !== enemy || piece.toLowerCase() !== 'p') continue;
                    if (!applyBoardCard(base, 'defection', { to: sq }, color)) continue;
                    const danger = color === 'w' ? (sq >> 3) : (7 - (sq >> 3));
                    if (danger > bestScore) { bestScore = danger; best = sq; }
                }
                if (best !== null) { targets.to = best; return { cardId: card.id, targets: targets }; }
            } else if (type === 'teleport') {
                const pickTargets = computeCardTargets({ type: 'teleport', stage: 1, from: null });
                let bestFrom = null;
                let bestTo = null;
                let bestScore = Infinity;
                const order = Array.from(pickTargets.keys());
                order.sort(function (a, b) { return cardValue(board[b]) - cardValue(board[a]); });
                for (let i = 0; i < order.length; i++) {
                    const from = order[i];
                    const piece = board[from];
                    if (!piece || piece.toLowerCase() === 'k') continue;
                    const dests = computeCardTargets({ type: 'teleport', stage: 2, from: from });
                    for (let sq = 0; sq < 64; sq++) {
                        if (!dests.has(sq)) continue;
                        const r = sq >> 3;
                        const c = sq & 7;
                        const center = Math.abs(r - 3.5) + Math.abs(c - 3.5);
                        const kingDist = enemyKing >= 0 ? Math.abs(r - (enemyKing >> 3)) + Math.abs(c - (enemyKing & 7)) : 7;
                        const score = center * 0.5 + kingDist * 0.7 - cardValue(piece) * 0.2;
                        if (score < bestScore) { bestScore = score; bestFrom = from; bestTo = sq; }
                    }
                }
                if (bestFrom !== null && bestTo !== null) return { cardId: card.id, targets: { from: bestFrom, to: bestTo } };
            } else if (type === 'swap') {
                const pickTargets = computeCardTargets({ type: 'swap', stage: 1, from: null });
                let bestFrom = null;
                let bestTo = null;
                let bestGain = 0;
                Array.from(pickTargets.keys()).forEach(function (from) {
                    const own = board[from];
                    const dests = computeCardTargets({ type: 'swap', stage: 2, from: from });
                    dests.forEach(function (kind, to) {
                        const theirs = board[to];
                        const gain = cardValue(theirs) - cardValue(own);
                        if (gain > bestGain) { bestGain = gain; bestFrom = from; bestTo = to; }
                    });
                });
                if (bestFrom !== null && bestTo !== null) return { cardId: card.id, targets: { from: bestFrom, to: bestTo } };
            }
        }
        return null;
    }

    // ---------------------------------------------------------------------
    // Result modal
    // ---------------------------------------------------------------------

    function resultModalInfo(res) {
        const winnerName = res.winner === 'w' ? 'White' : res.winner === 'b' ? 'Black' : null;
        const map = {
            checkmate: { eyebrow: 'Checkmate', lead: 'by checkmate' },
            timeout: { eyebrow: 'Time trouble', lead: 'on time' },
            resignation: { eyebrow: 'Resignation', lead: 'by resignation' },
            agreement: { eyebrow: 'Draw agreed', lead: 'by agreement' },
            abandoned: { eyebrow: 'Game abandoned', lead: 'by abandonment' },
            stalemate: { eyebrow: 'Stalemate', lead: 'by stalemate' },
            'fifty-move': { eyebrow: 'Draw', lead: 'by the fifty-move rule' },
            'threefold-repetition': { eyebrow: 'Draw', lead: 'by threefold repetition' },
            'insufficient-material': { eyebrow: 'Draw', lead: 'by insufficient material' }
        };
        const info = map[res.reason] || { eyebrow: 'Game over', lead: '' };
        return {
            eyebrow: info.eyebrow,
            title: winnerName ? winnerName + ' wins' : 'Draw',
            lead: info.lead,
            draw: !winnerName
        };
    }

    function updateResultModal() {
        if (!state.result) return;
        const res = state.result;
        const info = resultModalInfo(res);
        $('resultEyebrow').textContent = info.eyebrow;
        $('resultTitle').textContent = info.title;
        $('resultLead').textContent = info.lead;
        $('resultCrest').classList.toggle('draw', info.draw);

        const moves = state.game.records.filter(function (record) { return record.kind !== 'card' && record.move; }).length;
        const summary = [
            moves + (moves === 1 ? ' move' : ' moves'),
            state.config ? metaForConfig(state.config).replace(' · ', ' ') : '',
            state.mode === 'p2p' || state.mode === 'bot'
                ? 'You were ' + (state.myColor === 'w' || state.humanColor === 'w' ? 'White' : 'Black')
                : 'Pass & play',
            state.chaos.enabled ? 'Chaos cards' : ''
        ].filter(Boolean);
        $('resultSummary').innerHTML = summary.map(esc).join('<span class="dot">·</span>');

        const btn = $('rematchBtn');
        btn.disabled = false;
        if (state.mode === 'p2p') {
            const connected = state.opponentOnline && P2P.conn && P2P.conn.open;
            if (state.rematch.incoming) {
                btn.textContent = 'Accept rematch';
                btn.disabled = !connected;
            } else if (state.rematch.acceptedPending) {
                btn.textContent = 'Starting rematch…';
                btn.disabled = true;
            } else if (state.rematch.outgoing) {
                btn.textContent = 'Rematch offered…';
                btn.disabled = true;
            } else if (!connected) {
                btn.textContent = 'Opponent offline';
                btn.disabled = true;
            } else {
                btn.textContent = 'Offer rematch';
            }
        } else {
            btn.textContent = state.mode === 'bot' ? 'Rematch' : 'Play again';
        }
    }

    function showResultModal() {
        if (!state.result) return;
        updateResultModal();
        showLayer('resultLayer');
        if ($('stickerLayer').hidden) focusLayer($('resultLayer'));
    }

    function hideResultModal() {
        hideLayer('resultLayer');
    }

    // ---------------------------------------------------------------------
    // Draw / resign
    // ---------------------------------------------------------------------

    function offerOrAgreeDraw() {
        if (state.phase !== 'playing' || state.paused || isReviewing()) return;
        if (state.mode === 'local') {
            openConfirm({
                title: 'Agree to a draw?',
                text: 'Both players agree to split the point.',
                okLabel: 'Agree to draw',
                danger: false,
                onOk: function () {
                    if (state.phase === 'playing') endGame(makeResult('agreement', null), { send: false });
                }
            });
        } else if (state.mode === 'p2p') {
            if (state.drawOffer === 'incoming') {
                acceptDrawOffer();
                return;
            }
            if (state.drawOffer === 'outgoing') return;
            state.drawOffer = 'outgoing';
            sendMsg({ t: 'draw-offer' });
            showToast('Draw offered to your opponent.');
            renderAll();
        }
    }

    function acceptDrawOffer() {
        if (state.mode !== 'p2p' || state.phase !== 'playing') return;
        endGame(makeResult('agreement', null), { send: true });
    }

    function declineDrawOffer() {
        if (state.mode !== 'p2p' || state.drawOffer !== 'incoming') return;
        state.drawOffer = null;
        sendMsg({ t: 'draw-decline' });
        showToast('Draw declined. Let\'s play on.');
        renderAll();
    }

    function finishResign(resigningColor) {
        if (state.phase !== 'playing') return;
        const winner = other(resigningColor);
        endGame(makeResult('resignation', winner), { send: state.mode === 'p2p' });
    }

    function requestResign() {
        if (state.phase !== 'playing' || isReviewing()) return;
        if (state.mode === 'local') {
            const resigning = state.game.state.turn;
            const label = resigning === 'w' ? 'White' : 'Black';
            openConfirm({
                title: 'Resign for ' + label + '?',
                text: playerFor(resigning).name + ' will resign this game.',
                okLabel: 'Resign',
                danger: true,
                onOk: function () { finishResign(resigning); }
            });
        } else if (state.mode === 'bot') {
            openConfirm({
                title: 'Resign this game?',
                text: 'The computer will be awarded the win.',
                okLabel: 'Resign',
                danger: true,
                onOk: function () { finishResign(state.humanColor); }
            });
        } else {
            openConfirm({
                title: 'Resign this game?',
                text: 'Your opponent will be awarded the win.',
                okLabel: 'Resign',
                danger: true,
                onOk: function () { finishResign(state.myColor); }
            });
        }
    }

    // ---------------------------------------------------------------------
    // Board input: click-to-move, drag-and-drop, promotion
    // ---------------------------------------------------------------------

    function clearSelection() {
        state.selected = null;
        state.legalForSelected = [];
    }

    function handleSquareClick(index) {
        if (state.chaos.enabled && state.chaos.targeting) {
            handleCardTargetClick(index);
            return;
        }
        if (state.pendingPromotion) return;
        if (!interactiveColor()) {
            if (isReviewing()) showToast('Return to live to play a move.');
            return;
        }
        if (state.selected !== null && state.selected !== index) {
            const targets = state.legalForSelected.filter(function (m) { return m.to === index; });
            if (targets.length) {
                promptOrMove(state.selected, index);
                return;
            }
        }
        const live = state.game.state;
        const piece = live.board[index];
        if (piece && colorOf(piece) === live.turn) {
            if (state.selected === index) {
                clearSelection();
            } else {
                state.selected = index;
                state.legalForSelected = state.game.legalMoves().filter(function (m) { return m.from === index; });
            }
            renderBoard();
        } else if (state.selected !== null) {
            clearSelection();
            renderBoard();
        }
    }

    function promptOrMove(from, to) {
        if (!interactiveColor()) return;
        const moves = state.game.legalMoves().filter(function (m) { return m.from === from && m.to === to; });
        if (!moves.length) return;
        if (moves.some(function (m) { return m.promotion; })) {
            openPromotion(from, to);
            return;
        }
        performMove(from, to, null, {});
    }

    function openPromotion(from, to) {
        const color = state.game.state.turn;
        state.pendingPromotion = { from: from, to: to, color: color };
        const labels = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' };
        $('promoOptions').innerHTML = ['q', 'r', 'b', 'n'].map(function (type) {
            return '<button type="button" class="promo-btn" data-promotion="' + type + '">' +
                '<img src="' + PIECE_BASE + color + type.toUpperCase() + '.svg" alt="">' +
                '<span>' + labels[type] + '</span></button>';
        }).join('');
        showLayer('promoLayer');
        window.setTimeout(function () {
            const first = $('promoOptions').querySelector('.promo-btn');
            if (first) first.focus();
        }, 30);
    }

    function cancelPromotion() {
        if (!state.pendingPromotion) {
            hideLayer('promoLayer');
            return;
        }
        state.pendingPromotion = null;
        hideLayer('promoLayer');
        renderBoard();
    }

    function choosePromotion(type) {
        const pending = state.pendingPromotion;
        if (!pending) return;
        if (!['q', 'r', 'b', 'n'].includes(type)) return;
        state.pendingPromotion = null;
        hideLayer('promoLayer');
        performMove(pending.from, pending.to, type, {});
    }

    function squareIndexAtPoint(x, y) {
        const el = document.elementFromPoint(x, y);
        const squareEl = el && el.closest ? el.closest('.square') : null;
        if (!squareEl || !$('board').contains(squareEl)) return null;
        const index = Number(squareEl.dataset.index);
        return isFinite(index) ? index : null;
    }

    function cleanupDrag() {
        if (!state.dragPointer) return;
        const drag = state.dragPointer;
        state.dragPointer = null;
        if (drag.ghost && drag.ghost.parentNode) drag.ghost.parentNode.removeChild(drag.ghost);
        $$('.square.focus-drop', $('board')).forEach(function (el) { el.classList.remove('focus-drop'); });
    }

    function initBoardInput() {
        const boardEl = $('board');

        boardEl.addEventListener('pointerdown', function (e) {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            if (state.pendingPromotion || (state.chaos.enabled && state.chaos.targeting) || !interactiveColor()) return;
            const squareEl = e.target.closest('.square');
            if (!squareEl) return;
            const index = Number(squareEl.dataset.index);
            const piece = state.game.state.board[index];
            if (!piece || colorOf(piece) !== state.game.state.turn) return;
            state.dragPointer = {
                pointerId: e.pointerId, from: index, startX: e.clientX, startY: e.clientY,
                active: false, ghost: null, hover: null, squareEl: squareEl
            };
        });

        boardEl.addEventListener('pointermove', function (e) {
            const drag = state.dragPointer;
            if (!drag || drag.pointerId !== e.pointerId) return;
            if (!drag.active) {
                if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 6) return;
                if (!interactiveColor()) {
                    cleanupDrag();
                    return;
                }
                drag.active = true;
                state.selected = drag.from;
                state.legalForSelected = state.game.legalMoves().filter(function (m) { return m.from === drag.from; });
                try { boardEl.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
                renderBoard();
                const source = boardEl.querySelector('.square[data-index="' + drag.from + '"]');
                if (source) source.classList.add('dragging');
                const piece = state.game.state.board[drag.from];
                const pieceColor = colorOf(piece);
                const ghost = document.createElement('img');
                ghost.className = 'drag-piece';
                ghost.alt = '';
                ghost.draggable = false;
                ghost.src = PIECE_BASE + pieceColor + piece.toUpperCase() + '.svg';
                const sample = boardEl.querySelector('.square');
                if (sample) ghost.style.setProperty('--drag-size', sample.getBoundingClientRect().width + 'px');
                document.body.appendChild(ghost);
                drag.ghost = ghost;
            }
            e.preventDefault();
            if (drag.ghost) {
                drag.ghost.style.left = e.clientX + 'px';
                drag.ghost.style.top = e.clientY + 'px';
            }
            const over = squareIndexAtPoint(e.clientX, e.clientY);
            if (over !== drag.hover) {
                $$('.square.focus-drop', boardEl).forEach(function (el) { el.classList.remove('focus-drop'); });
                drag.hover = over;
                if (over !== null && state.legalForSelected.some(function (m) { return m.to === over; })) {
                    const el = boardEl.querySelector('.square[data-index="' + over + '"]');
                    if (el) el.classList.add('focus-drop');
                }
            }
        });

        function finishDrag(e, cancelled) {
            const drag = state.dragPointer;
            if (!drag) return;
            if (e && e.pointerId !== undefined && e.pointerId !== drag.pointerId) return;
            const wasActive = drag.active;
            const from = drag.from;
            const to = (!cancelled && e) ? squareIndexAtPoint(e.clientX, e.clientY) : null;
            cleanupDrag();
            try { boardEl.releasePointerCapture(drag.pointerId); } catch (err) { /* ignore */ }
            if (!wasActive) return;
            suppressBoardClick = true;
            window.setTimeout(function () { suppressBoardClick = false; }, 0);
            if (!cancelled && to !== null && to !== from &&
                state.legalForSelected.some(function (m) { return m.to === to; })) {
                promptOrMove(from, to);
            } else {
                renderBoard();
            }
        }

        boardEl.addEventListener('pointerup', function (e) { finishDrag(e, false); });
        boardEl.addEventListener('pointercancel', function (e) { finishDrag(e, true); });
        boardEl.addEventListener('lostpointercapture', function (e) {
            if (state.dragPointer && state.dragPointer.active) finishDrag(e, true);
            else cleanupDrag();
        });
        boardEl.addEventListener('click', function (e) {
            if (suppressBoardClick) {
                suppressBoardClick = false;
                return;
            }
            const squareEl = e.target.closest('.square');
            if (!squareEl) return;
            handleSquareClick(Number(squareEl.dataset.index));
        });
    }

    // ---------------------------------------------------------------------
    // P2P networking (PeerJS broker for signaling, WebRTC data channel for play)
    // ---------------------------------------------------------------------

    function randomCode() {
        const bytes = new Uint8Array(6);
        if (window.crypto && window.crypto.getRandomValues) {
            window.crypto.getRandomValues(bytes);
        } else {
            for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
        }
        let code = '';
        for (let i = 0; i < 6; i++) code += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
        return code;
    }

    function normalizeRoomCode(raw) {
        return String(raw == null ? '' : raw).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    }

    function isValidRoomCode(code) {
        return /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/.test(code || '');
    }

    function peerIdFor(code) {
        return 'gambit-chess-v1-' + code;
    }

    function roomCodeFromUrl() {
        try {
            const value = new URLSearchParams(window.location.search).get('room');
            const code = normalizeRoomCode(value);
            return isValidRoomCode(code) ? code : null;
        } catch (err) {
            return null;
        }
    }

    function buildShareLink(code) {
        const url = new URL(window.location.href);
        url.search = '';
        url.hash = '';
        url.searchParams.set('room', code);
        return url.toString();
    }

    function clearRoomParam() {
        try {
            const url = new URL(window.location.href);
            if (!url.searchParams.has('room')) return;
            url.searchParams.delete('room');
            const search = url.searchParams.toString();
            window.history.replaceState(null, '', url.pathname + (search ? '?' + search : '') + url.hash);
        } catch (err) { /* ignore */ }
    }

    function friendlyPeerError(err, context) {
        const type = err && err.type;
        if (type === 'peer-unavailable') {
            return 'Game not found. The host may have cancelled, or the room code is wrong.';
        }
        if (type === 'unavailable-id') {
            return 'That room code is already in use. Please try again.';
        }
        if (type === 'browser-incompatible') {
            return 'This browser does not support WebRTC peer-to-peer connections.';
        }
        if (type === 'webrtc') {
            return 'A direct connection could not be established. Some strict networks block peer-to-peer traffic.';
        }
        if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed' || type === 'ssl-unavailable') {
            return 'Could not reach the signaling broker. Check your internet connection and try again.';
        }
        if (context === 'join') return 'Could not join that game. Check the room code and try again.';
        return 'The connection could not be established. Please try again.';
    }

    function sendTo(connection, message) {
        if (!connection || !connection.open) return false;
        try {
            connection.send(message);
            return true;
        } catch (err) {
            return false;
        }
    }

    function sendMsg(message) {
        return sendTo(P2P.conn, message);
    }

    function clearHostGrace() {
        if (P2P.hostGraceTimer) {
            window.clearTimeout(P2P.hostGraceTimer);
            P2P.hostGraceTimer = null;
        }
        P2P.hostGraceDeadline = 0;
    }

    function destroyPeerOnly() {
        const peer = P2P.peer;
        P2P.peer = null;
        P2P.conn = null;
        if (peer) {
            try { peer.destroy(); } catch (err) { /* ignore */ }
        }
    }

    function resetNetworking() {
        P2P.epoch++;
        P2P.reconnectToken++;
        clearHostGrace();
        P2P.role = null;
        P2P.code = null;
        P2P.guestName = '';
        P2P.hostName = '';
        destroyPeerOnly();
    }

    function leaveNetworking(forfeit) {
        const conn = P2P.conn;
        const oldPeer = P2P.peer;
        if (conn && conn.open) {
            try {
                conn.send({ t: 'leave', duringGame: state.phase === 'playing', forfeit: !!forfeit });
            } catch (err) { /* ignore */ }
        }
        P2P.epoch++;
        P2P.reconnectToken++;
        clearHostGrace();
        P2P.role = null;
        P2P.code = null;
        P2P.guestName = '';
        P2P.hostName = '';
        P2P.peer = null;
        P2P.conn = null;
        if (oldPeer) {
            window.setTimeout(function () {
                try { oldPeer.destroy(); } catch (err) { /* ignore */ }
            }, 180);
        }
        clearRoomParam();
    }

    // ----- Host side -----

    function setWaitingStatus(kind, text) {
        const wrap = $('waitingStatus');
        const spinner = $('waitingSpinner');
        const label = $('waitingStatusText');
        const retry = $('waitingRetryBtn');
        wrap.classList.toggle('error', kind === 'error');
        spinner.hidden = kind === 'error';
        retry.hidden = kind !== 'error';
        if (text) {
            label.textContent = text;
        } else if (kind === 'connecting') {
            label.textContent = 'Setting up your room…';
        } else if (kind === 'ready') {
            label.textContent = 'Room is live — waiting for your opponent…';
        } else {
            label.textContent = 'Something went wrong.';
        }
    }

    function updateWaitingUI() {
        const code = state.roomCode || '------';
        $('roomCode').textContent = code;
        $('shareLink').value = state.roomCode ? buildShareLink(state.roomCode) : '';
        const shareBtn = $('shareBtn');
        if (navigator.share) shareBtn.hidden = false;
        const pending = state.pendingHost;
        if (pending) {
            const colorLabel = pending.colorPref === 'w' ? 'You play White' :
                pending.colorPref === 'b' ? 'You play Black' : 'Random color';
            $('waitingDetails').innerHTML =
                '<span class="detail-chip">' + esc(metaForConfig(pending.config)) + '</span>' +
                '<span class="detail-chip">' + esc(colorLabel) + '</span>' +
                '<span class="detail-chip">' + (pending.style === 'chaos' ? 'Chaos cards' : 'Classic chess') + '</span>';
        }
    }

    function openWaitingModal() {
        updateWaitingUI();
        showLayer('waitingLayer');
        focusLayer($('waitingLayer'));
    }

    function hostCreateRoom(code, attempt) {
        attempt = attempt || 0;
        resetNetworking();
        P2P.role = 'host';
        P2P.code = code;
        state.mode = 'p2p';
        state.phase = 'waiting';
        state.isHost = true;
        state.roomCode = code;
        updateWaitingUI();
        setWaitingStatus('connecting');
        if (!window.Peer) {
            setWaitingStatus('error', 'The connection library did not load. Check your connection and reload the page.');
            return;
        }
        const epoch = P2P.epoch;
        let peer;
        try {
            peer = new window.Peer(peerIdFor(code), PEER_OPTIONS);
        } catch (err) {
            setWaitingStatus('error', friendlyPeerError(err, 'host'));
            return;
        }
        P2P.peer = peer;

        peer.on('open', function () {
            if (epoch !== P2P.epoch) return;
            if (state.phase === 'waiting') setWaitingStatus('ready');
        });
        peer.on('connection', function (incoming) {
            if (epoch !== P2P.epoch) return;
            hostHandleIncoming(incoming, epoch);
        });
        peer.on('error', function (err) {
            if (epoch !== P2P.epoch) return;
            if (state.phase !== 'waiting') return;
            if (err && err.type === 'unavailable-id') {
                if (attempt < 4) {
                    hostCreateRoom(randomCode(), attempt + 1);
                } else {
                    setWaitingStatus('error', 'Could not reserve a room code. Please try again.');
                }
                return;
            }
            setWaitingStatus('error', friendlyPeerError(err, 'host'));
        });
        peer.on('disconnected', function () {
            if (epoch !== P2P.epoch) return;
            if (!peer.destroyed) {
                try { peer.reconnect(); } catch (err) { /* ignore */ }
            }
            if (state.phase === 'waiting') setWaitingStatus('connecting', 'Reconnecting to the signaling broker…');
        });
    }

    function hostHandleIncoming(incoming, epoch) {
        if (P2P.conn) {
            incoming.on('open', function () {
                try { incoming.send({ t: 'room-full' }); } catch (err) { /* ignore */ }
                window.setTimeout(function () {
                    try { incoming.close(); } catch (err) { /* ignore */ }
                }, 140);
            });
            return;
        }
        P2P.conn = incoming;
        incoming.on('data', function (msg) {
            if (epoch !== P2P.epoch) return;
            if (P2P.conn !== incoming) return;
            hostHandleData(msg);
        });
        incoming.on('close', function () {
            if (epoch !== P2P.epoch) return;
            onConnClosed(incoming, epoch);
        });
        incoming.on('error', function () {
            if (epoch !== P2P.epoch) return;
            // A close event follows; the game state is paused there.
        });
    }

    function hostHandleData(msg) {
        if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
        if (msg.t === 'hello') {
            if (state.phase !== 'waiting') {
                sendMsg({ t: 'room-full' });
                return;
            }
            hostStartWithGuest(msg.name);
        } else if (msg.t === 'resume') {
            if (state.mode === 'p2p' && (state.phase === 'playing' || state.phase === 'over')) hostResumeGuest();
        } else if (msg.t === 'leave') {
            handleRemoteLeave(msg);
        } else {
            handleGameMessage(msg);
        }
    }

    function hostStartWithGuest(rawGuestName) {
        if (state.phase !== 'waiting' || !state.pendingHost) return;
        const pending = state.pendingHost;
        const config = normalizeConfig(pending.config);
        const hostColor = pending.colorPref === 'w' || pending.colorPref === 'b'
            ? pending.colorPref : (Math.random() < 0.5 ? 'w' : 'b');
        const hostName = cleanName(pending.name, hostColor === 'w' ? 'White' : 'Black');
        const guestName = cleanName(rawGuestName, other(hostColor) === 'w' ? 'White' : 'Black');
        const style = pending.style === 'chaos' ? 'chaos' : 'classic';
        const payload = {
            t: 'start', v: 1, config: config, hostColor: hostColor,
            hostName: hostName, guestName: guestName, style: style
        };
        if (style === 'chaos') payload.chaos = { seed: newChaosSeed() };
        if (!sendMsg(payload)) {
            setWaitingStatus('error', 'The connection dropped before the game could start.');
            return;
        }
        saveName(pending.name);
        state.pendingHost = null;
        beginOnlineFromPayload(payload, true, { rematch: false });
    }

    function hostHandleGuestDisconnect(epoch) {
        pauseClocks();
        state.paused = true;
        state.reconnecting = false;
        state.opponentOnline = false;
        state.drawOffer = null;
        state.selected = null;
        state.legalForSelected = [];
        if (state.chaos) state.chaos.targeting = null;
        state.viewPly = null;
        stopReplay(true);
        clearHostGrace();
        P2P.hostGraceDeadline = Date.now() + HOST_GRACE_MS;
        P2P.hostGraceTimer = window.setTimeout(function () {
            P2P.hostGraceTimer = null;
            if (epoch !== P2P.epoch) return;
            if (state.mode === 'p2p' && state.phase === 'playing' && state.paused) {
                finishHostClaim();
            }
        }, HOST_GRACE_MS);
        renderAll();
        showToast('Opponent disconnected. The clock is paused.');
    }

    function finishHostClaim() {
        clearHostGrace();
        if (state.phase !== 'playing') return;
        endGame(makeResult('abandoned', state.myColor), { send: false });
        showToast('Victory awarded — your opponent left the game.');
    }

    function buildSyncPayload() {
        const payload = {
            t: 'sync',
            v: 1,
            config: state.config,
            hostColor: state.onlineMeta.hostColor,
            hostName: state.onlineMeta.hostName,
            guestName: state.onlineMeta.guestName,
            clocks: { w: state.clocks.w, b: state.clocks.b },
            clockActive: state.clockActive,
            result: state.result ? { reason: state.result.reason, winner: state.result.winner, result: state.result.result } : null
        };
        if (state.chaos.enabled) {
            payload.style = 'chaos';
            payload.events = exportTimelineEvents();
            payload.chaos = exportChaosSync();
        } else {
            payload.moves = state.game.uciMoves();
        }
        return payload;
    }

    function hostResumeGuest() {
        if (state.mode !== 'p2p' || !state.isHost) return;
        if (state.phase !== 'playing' && state.phase !== 'over') return;
        clearHostGrace();
        state.opponentOnline = true;
        if (state.phase === 'playing') {
            state.paused = false;
            state.reconnecting = false;
            resumeClock(state.clockActive || state.game.state.turn);
        }
        sendMsg(buildSyncPayload());
        renderAll();
        if (!$('resultLayer').hidden) updateResultModal();
        showToast(state.phase === 'playing' ? 'Opponent reconnected. Game on.' : 'Opponent reconnected.');
        Sound.notify();
    }

    // ----- Guest side -----

    function setJoinLoading(loading) {
        state.joinLoading = loading;
        const pairs = [['joinSubmit', 'Join game'], ['inviteJoinBtn', 'Join game']];
        pairs.forEach(function (pair) {
            const btn = $(pair[0]);
            if (!btn) return;
            btn.disabled = loading;
            const span = btn.querySelector('span');
            if (span) span.textContent = loading ? 'Connecting…' : pair[1];
        });
        $$('.mode-tab', $('setupLayer')).forEach(function (tab) { tab.disabled = loading; });
        const joinWrap = document.querySelector('.join-wrap');
        if (joinWrap) joinWrap.setAttribute('aria-busy', loading ? 'true' : 'false');
    }

    function clearJoinErrors() {
        $('joinError').hidden = true;
        $('joinError').textContent = '';
        $('inviteError').hidden = true;
        $('inviteError').textContent = '';
    }

    function showJoinError(message) {
        const target = !$('inviteLayer').hidden ? $('inviteError') : $('joinError');
        target.textContent = message;
        target.hidden = false;
        if (!$('inviteLayer').hidden) focusLayer($('inviteLayer'));
    }

    function cancelPendingGuestConnect() {
        resetNetworking();
        setJoinLoading(false);
        clearJoinErrors();
        clearRoomParam();
    }

    function openInviteForRoom(code) {
        state.pendingJoin = { code: code };
        $('inviteCode').textContent = code;
        $('inviteName').value = state.savedName || '';
        clearJoinErrors();
        setJoinLoading(false);
        showLayer('inviteLayer');
        focusLayer($('inviteLayer'));
    }

    function cancelGuestFlow(openSetupAfter) {
        cancelPendingGuestConnect();
        hideLayer('inviteLayer');
        if (openSetupAfter !== false) openSetup('online');
    }

    function connectAsGuest(rawCode, rawName) {
        const code = normalizeRoomCode(rawCode);
        const name = cleanName(rawName, 'Guest');
        state.pendingJoin = { code: code, name: rawName };
        resetNetworking();
        P2P.role = 'guest';
        P2P.code = code;
        P2P.guestName = name;
        const epoch = P2P.epoch;
        let started = false;
        let finished = false;
        setJoinLoading(true);
        clearJoinErrors();

        if (!window.Peer) {
            setJoinLoading(false);
            showJoinError('The connection library did not load. Check your connection and reload the page.');
            return;
        }

        let timer = null;
        function fail(message) {
            if (finished || epoch !== P2P.epoch) return;
            finished = true;
            if (timer) window.clearTimeout(timer);
            const peer = P2P.peer;
            P2P.epoch++;
            P2P.peer = null;
            P2P.conn = null;
            P2P.role = null;
            P2P.code = null;
            if (peer) {
                window.setTimeout(function () { try { peer.destroy(); } catch (err) { /* ignore */ } }, 30);
            }
            setJoinLoading(false);
            showJoinError(message);
        }

        timer = window.setTimeout(function () {
            fail('Could not reach the host in time. Check the room code and try again.');
        }, 15000);

        let peer;
        try {
            peer = new window.Peer(undefined, PEER_OPTIONS);
        } catch (err) {
            fail(friendlyPeerError(err, 'join'));
            return;
        }
        P2P.peer = peer;

        peer.on('open', function () {
            if (epoch !== P2P.epoch || finished) return;
            let connection;
            try {
                connection = peer.connect(peerIdFor(code), { reliable: true, serialization: 'json' });
            } catch (err) {
                fail(friendlyPeerError(err, 'join'));
                return;
            }
            P2P.conn = connection;

            connection.on('open', function () {
                if (epoch !== P2P.epoch || finished) return;
                try { connection.send({ t: 'hello', v: 1, name: P2P.guestName }); } catch (err) { /* ignore */ }
            });

            connection.on('data', function (msg) {
                if (epoch !== P2P.epoch) return;
                if (!started) {
                    if (!msg || typeof msg !== 'object') return;
                    if (msg.t === 'room-full') {
                        fail('That game already has two players.');
                    } else if (msg.t === 'start') {
                        if (beginOnlineFromPayload(msg, false, { rematch: false })) {
                            started = true;
                            finished = true;
                            if (timer) window.clearTimeout(timer);
                            setJoinLoading(false);
                            clearJoinErrors();
                            saveName(rawName);
                            state.pendingJoin = null;
                        } else {
                            fail('The host sent an invalid game setup. Please ask them to try again.');
                        }
                    }
                    return;
                }
                if (P2P.conn !== connection) return;
                handleGuestData(msg, connection, epoch);
            });

            connection.on('close', function () {
                if (epoch !== P2P.epoch) return;
                if (!started) {
                    fail('The host could not be reached. They may have cancelled the invite.');
                    return;
                }
                if (P2P.conn !== connection) return;
                onConnClosed(connection, epoch);
            });

            connection.on('error', function () {
                if (epoch !== P2P.epoch) return;
                if (!started) {
                    fail('The room could not be reached. Check the code and try again.');
                }
            });
        });

        peer.on('error', function (err) {
            if (epoch !== P2P.epoch || finished || started) return;
            fail(friendlyPeerError(err, 'join'));
        });

        peer.on('disconnected', function () {
            if (epoch !== P2P.epoch || finished || started) return;
            if (!peer.destroyed) {
                try { peer.reconnect(); } catch (err) { /* ignore */ }
            }
        });
    }

    function handleGuestData(msg, connection, epoch) {
        if (epoch !== P2P.epoch || !msg || typeof msg !== 'object') return;
        if (P2P.conn !== connection) return;
        if (msg.t === 'sync') {
            applySync(msg);
        } else if (msg.t === 'start') {
            if (!beginOnlineFromPayload(msg, false, { rematch: true })) {
                showToast('Could not start the rematch.');
            }
        } else if (msg.t === 'room-full') {
            showToast('That game already has two players.');
        } else {
            handleGameMessage(msg);
        }
    }

    function handleGuestConnectionLost(epoch) {
        pauseClocks();
        state.paused = true;
        state.reconnecting = true;
        state.opponentOnline = false;
        state.drawOffer = null;
        state.selected = null;
        state.legalForSelected = [];
        if (state.chaos) state.chaos.targeting = null;
        state.viewPly = null;
        stopReplay(true);
        renderAll();
        showToast('Connection lost. Reconnecting…');
        startGuestReconnect();
    }

    function startGuestReconnect() {
        if (state.mode !== 'p2p' || state.isHost || state.phase !== 'playing') return;
        const token = ++P2P.reconnectToken;
        const code = P2P.code;
        if (!code) return;
        const name = P2P.guestName || 'Guest';
        const deadline = Date.now() + GUEST_RECONNECT_MS;
        P2P.reconnectDeadline = deadline;

        function finishFail() {
            if (token !== P2P.reconnectToken) return;
            P2P.reconnectToken++;
            if (state.mode === 'p2p' && state.phase === 'playing' && state.reconnecting) {
                state.reconnecting = false;
                state.paused = false;
                endGame(makeResult('abandoned', other(state.myColor)), { send: false });
                showToast('Connection lost. The game could not be resumed.');
            }
        }

        function attempt() {
            if (token !== P2P.reconnectToken) return;
            if (state.mode !== 'p2p' || state.phase !== 'playing' || !state.paused) return;
            if (Date.now() > deadline) {
                finishFail();
                return;
            }
            const epoch = ++P2P.epoch;
            if (P2P.peer) {
                const oldPeer = P2P.peer;
                P2P.peer = null;
                try { oldPeer.destroy(); } catch (err) { /* ignore */ }
            }
            P2P.conn = null;
            let peer;
            try {
                peer = new window.Peer(undefined, PEER_OPTIONS);
            } catch (err) {
                window.setTimeout(attempt, 1000);
                return;
            }
            P2P.peer = peer;
            let succeeded = false;
            let retryScheduled = false;

            function retry(delay) {
                if (token !== P2P.reconnectToken || succeeded || retryScheduled) return;
                retryScheduled = true;
                const p = P2P.peer;
                P2P.peer = null;
                P2P.conn = null;
                if (p === peer) {
                    try { peer.destroy(); } catch (err) { /* ignore */ }
                }
                window.setTimeout(attempt, delay == null ? 1000 : delay);
            }

            const attemptTimer = window.setTimeout(function () { retry(0); }, 7000);

            peer.on('open', function () {
                if (epoch !== P2P.epoch || token !== P2P.reconnectToken) return;
                let connection;
                try {
                    connection = peer.connect(peerIdFor(code), { reliable: true, serialization: 'json' });
                } catch (err) {
                    window.clearTimeout(attemptTimer);
                    retry(900);
                    return;
                }
                P2P.conn = connection;

                connection.on('open', function () {
                    if (epoch !== P2P.epoch || token !== P2P.reconnectToken) return;
                    try {
                        connection.send({ t: 'resume', v: 1, name: name });
                    } catch (err) {
                        window.clearTimeout(attemptTimer);
                        retry(800);
                    }
                });

                connection.on('data', function (msg) {
                    if (epoch !== P2P.epoch) return;
                    if (!succeeded) {
                        if (token !== P2P.reconnectToken) return;
                        if (msg && msg.t === 'sync') {
                            succeeded = true;
                            window.clearTimeout(attemptTimer);
                            applySync(msg);
                        } else if (msg && msg.t !== 'room-full') {
                            handleGameMessage(msg);
                        }
                        return;
                    }
                    // Once resumed, this is the live connection again. applySync()
                    // has already invalidated retry tokens, so do not check them here.
                    if (msg && msg.t === 'sync') return;
                    if (msg && msg.t !== 'room-full') handleGameMessage(msg);
                });

                connection.on('close', function () {
                    if (epoch !== P2P.epoch) return;
                    if (!succeeded) {
                        if (token !== P2P.reconnectToken) return;
                        window.clearTimeout(attemptTimer);
                        retry(700);
                        return;
                    }
                    if (P2P.conn !== connection) return;
                    onConnClosed(connection, epoch);
                });

                connection.on('error', function () {
                    if (epoch !== P2P.epoch) return;
                    if (!succeeded) {
                        if (token !== P2P.reconnectToken) return;
                        window.clearTimeout(attemptTimer);
                        retry(800);
                    }
                });
            });

            peer.on('error', function () {
                if (epoch !== P2P.epoch || token !== P2P.reconnectToken) return;
                if (!succeeded) {
                    window.clearTimeout(attemptTimer);
                    retry(900);
                }
            });
        }

        attempt();
    }

    function applySync(msg) {
        if (state.mode !== 'p2p' || state.isHost) return;
        if (!P2P.conn) return;
        const hostColor = msg.hostColor === 'b' ? 'b' : 'w';
        const config = normalizeConfig(msg.config);
        const meta = {
            hostColor: hostColor,
            hostName: cleanName(msg.hostName, hostColor === 'w' ? 'White' : 'Black'),
            guestName: cleanName(msg.guestName, hostColor === 'w' ? 'Black' : 'White')
        };
        let game = null;
        let chaosState = emptyChaos();
        if (msg.style === 'chaos' && msg.chaos) {
            chaosState = sanitizeChaosSnapshot(msg.chaos);
            game = chaosState ? rebuildGameFromEvents(msg.events) : null;
            if (!chaosState || !game) {
                showToast('Could not restore the chaos game after reconnecting.');
                return;
            }
        } else {
            game = new Engine.Game();
            const moves = Array.isArray(msg.moves) ? msg.moves : [];
            for (let i = 0; i < moves.length; i++) {
                const m = moves[i];
                if (!m || typeof m.from !== 'string' || typeof m.to !== 'string') { game = null; break; }
                const rec = game.move(m.from, m.to, typeof m.promotion === 'string' ? m.promotion : undefined);
                if (!rec) { game = null; break; }
            }
            if (!game) {
                showToast('Could not restore the game after reconnecting.');
                return;
            }
        }

        // This reconnect attempt succeeded: invalidate any remaining retry timers.
        P2P.reconnectToken++;
        const myColor = other(hostColor);
        state.config = config;
        state.chaos = chaosState;
        state.onlineMeta = meta;
        state.myColor = myColor;
        state.roomCode = P2P.code;
        state.orientation = myColor;
        P2P.guestName = meta.guestName;
        P2P.hostName = meta.hostName;
        state.players = {};
        state.players[hostColor] = { name: meta.hostName, tag: 'Opponent' };
        state.players[myColor] = { name: meta.guestName, tag: 'You' };
        state.game = game;

        const clocks = msg.clocks || {};
        state.clocks = {
            w: config.unlimited ? 0 : clamp(Number(clocks.w) || 0, 0, MAX_CLOCK_MS),
            b: config.unlimited ? 0 : clamp(Number(clocks.b) || 0, 0, MAX_CLOCK_MS)
        };
        if (config.unlimited) state.clocks = { w: 0, b: 0 };

        let result = null;
        if (msg.result && typeof msg.result === 'object') {
            const reason = ['checkmate', 'timeout', 'resignation', 'agreement', 'abandoned', 'stalemate',
                'fifty-move', 'threefold-repetition', 'insufficient-material'].includes(msg.result.reason)
                ? msg.result.reason : null;
            if (reason) {
                const winner = msg.result.winner === 'w' || msg.result.winner === 'b' ? msg.result.winner : null;
                result = makeResult(reason, winner);
            }
        }

        clearAllGameTimers();
        clearBoardFx();
        state.phase = result ? 'over' : 'playing';
        state.result = result;
        state.viewPly = null;
        state.selected = null;
        state.legalForSelected = [];
        state.pendingPromotion = null;
        state.paused = false;
        state.reconnecting = false;
        state.opponentOnline = true;
        state.drawOffer = null;
        state.rematch = freshRematch();
        state.lastAnimated = null;
        state.botThinking = false;
        state.clockRunning = false;
        state.clockStartedAt = null;
        if (state.phase === 'playing') {
            let active = msg.clockActive === 'b' ? 'b' : 'w';
            if (active !== game.state.turn) active = game.state.turn;
            resumeClock(active);
        } else {
            state.clockActive = null;
        }
        closeAllModals();
        renderAll();
        if (state.phase === 'over') {
            showResultModal();
        } else {
            showToast('Reconnected — game on.');
            Sound.joined();
        }
    }

    function onConnClosed(connection, epoch) {
        if (epoch !== P2P.epoch) return;
        if (P2P.conn !== connection) return;
        P2P.conn = null;

        if (P2P.role === 'host') {
            if (state.phase === 'waiting') {
                setWaitingStatus('ready', 'Room is live — waiting for your opponent…');
                return;
            }
            if (state.mode !== 'p2p') return;
            if (state.phase === 'playing') {
                hostHandleGuestDisconnect(epoch);
            } else if (state.phase === 'over') {
                state.opponentOnline = false;
                showToast('Opponent disconnected.');
                renderAll();
                if (!$('resultLayer').hidden) updateResultModal();
            }
        } else if (P2P.role === 'guest') {
            if (state.mode !== 'p2p') return;
            if (state.phase === 'playing') {
                handleGuestConnectionLost(epoch);
            } else if (state.phase === 'over') {
                state.opponentOnline = false;
                showToast('Opponent disconnected.');
                renderAll();
                if (!$('resultLayer').hidden) updateResultModal();
            }
        }
    }

    function handleRemoteGameOver(msg) {
        if (state.phase !== 'playing') return;
        if (msg.reason === 'agreement' || msg.reason === 'draw') {
            endGame(makeResult('agreement', null), { send: false });
            return;
        }
        if (msg.reason === 'timeout' || msg.reason === 'resignation' || msg.reason === 'abandoned') {
            if (msg.winner !== 'w' && msg.winner !== 'b') return;
            endGame(makeResult(msg.reason, msg.winner), { send: false });
        }
    }

    function handleRemoteLeave(msg) {
        if (state.phase === 'waiting') {
            const conn = P2P.conn;
            P2P.conn = null;
            if (conn) {
                try { conn.close(); } catch (err) { /* ignore */ }
            }
            if (state.roomCode) {
                setWaitingStatus('ready', 'Your guest left. The room is open again.');
            }
            return;
        }
        if (state.phase === 'playing') {
            state.opponentOnline = false;
            showToast('Opponent left the game.');
            endGame(makeResult('abandoned', state.myColor), { send: false, delay: 450 });
        } else if (state.phase === 'over') {
            state.opponentOnline = false;
            showToast('Opponent left the table.');
            renderAll();
            if (!$('resultLayer').hidden) updateResultModal();
        }
    }

    function handleGameMessage(msg) {
        if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
        if (state.mode !== 'p2p') return;
        switch (msg.t) {
            case 'move':
                if (state.phase !== 'playing' || state.paused) return;
                receiveOnlineMove(msg);
                break;
            case 'card':
                if (state.phase !== 'playing' || state.paused) return;
                receiveOnlineCard(msg);
                break;
            case 'sticker':
                if (state.paused) return;
                receiveOnlineSticker(msg);
                break;
            case 'draw-offer':
                if (state.phase !== 'playing' || state.paused) return;
                if (state.drawOffer === 'outgoing') {
                    endGame(makeResult('agreement', null), { send: true });
                } else if (state.drawOffer !== 'incoming') {
                    state.drawOffer = 'incoming';
                    if (isReviewing()) {
                        stopReplay(true);
                        state.viewPly = null;
                    }
                    Sound.notify();
                    showToast('Your opponent offers a draw.');
                    renderAll();
                }
                break;
            case 'draw-decline':
                if (state.drawOffer === 'outgoing') {
                    state.drawOffer = null;
                    showToast('Draw offer declined.');
                    renderAll();
                }
                break;
            case 'gameover':
                handleRemoteGameOver(msg);
                break;
            case 'rematch-offer':
                if (state.phase === 'over') handleRematchOfferReceived();
                break;
            case 'rematch-accept':
                if (state.phase === 'over' && state.isHost) hostStartRematch();
                break;
            case 'leave':
                handleRemoteLeave(msg);
                break;
            default:
                break;
        }
    }

    // ----- Shared online game flow -----

    function beginOnlineFromPayload(payload, isHost, opts) {
        opts = opts || {};
        try {
            const config = normalizeConfig(payload.config);
            const hostColor = (payload.hostColor === 'b' || payload.hostColor === 'w') ? payload.hostColor : 'w';
            const meta = {
                hostColor: hostColor,
                hostName: cleanName(payload.hostName, hostColor === 'w' ? 'White' : 'Black'),
                guestName: cleanName(payload.guestName, hostColor === 'w' ? 'Black' : 'White')
            };
            const myColor = isHost ? hostColor : other(hostColor);
            const players = {};
            players[hostColor] = { name: meta.hostName, tag: isHost ? 'You' : 'Opponent' };
            players[other(hostColor)] = { name: meta.guestName, tag: isHost ? 'Opponent' : 'You' };

            clearAllGameTimers();
            clearHostGrace();
            clearBoardFx();
            closeAllModals();
            state.mode = 'p2p';
            state.phase = 'playing';
            state.config = config;
            state.players = players;
            state.orientation = myColor;
            state.myColor = myColor;
            state.isHost = isHost;
            state.roomCode = P2P.code;
            state.opponentOnline = true;
            state.onlineMeta = meta;
            state.definition = null;
            state.humanColor = null;
            state.botColor = null;
            state.botThinking = false;
            const style = payload.style === 'chaos' ? 'chaos' : 'classic';
            const seed = payload.chaos && isFinite(Number(payload.chaos.seed)) ? Number(payload.chaos.seed) >>> 0 : newChaosSeed();
            state.chaos = style === 'chaos' ? createChaosState(seed) : emptyChaos();
            P2P.guestName = meta.guestName;
            P2P.hostName = meta.hostName;
            state.game.reset();
            state.clocks = { w: config.baseMs, b: config.baseMs };
            state.clockActive = 'w';
            state.clockRunning = true;
            state.clockStartedAt = Date.now();
            state.flagGraceColor = null;
            state.flagGraceSince = 0;
            state.paused = false;
            state.reconnecting = false;
            state.result = null;
            state.drawOffer = null;
            state.rematch = freshRematch();
            state.viewPly = null;
            state.selected = null;
            state.legalForSelected = [];
            state.pendingPromotion = null;
            state.pendingHost = null;
            state.lastAnimated = null;
            state.pendingJoin = null;
            clearRoomParam();
            renderAll();
            Sound.joined();
            if (opts.rematch) showToast('Rematch! Colors have been swapped.');
            return true;
        } catch (err) {
            return false;
        }
    }

    function updateRematchUI() {
        if (!$('resultLayer').hidden) updateResultModal();
        renderAll();
    }

    function hostStartRematch() {
        if (state.mode !== 'p2p' || !state.isHost || state.phase !== 'over' || !state.onlineMeta) return;
        if (!P2P.conn || !P2P.conn.open) {
            showToast('Opponent is offline.');
            return;
        }
        const payload = {
            t: 'start',
            v: 1,
            rematch: true,
            config: state.config,
            hostColor: other(state.onlineMeta.hostColor),
            hostName: state.onlineMeta.hostName,
            guestName: state.onlineMeta.guestName,
            style: state.chaos.enabled ? 'chaos' : 'classic'
        };
        if (state.chaos.enabled) payload.chaos = { seed: newChaosSeed() };
        if (!sendMsg(payload)) {
            showToast('Opponent is offline.');
            return;
        }
        clearHostGrace();
        state.rematch = freshRematch();
        beginOnlineFromPayload(payload, true, { rematch: true });
    }

    function handleRematchOfferReceived() {
        if (state.phase !== 'over' || state.mode !== 'p2p') return;
        state.rematch.incoming = true;
        if (state.rematch.outgoing) {
            // Both players pressed rematch at the same time.
            state.rematch.outgoing = false;
            if (state.isHost) {
                hostStartRematch();
            } else if (sendMsg({ t: 'rematch-accept' })) {
                state.rematch.incoming = false;
                state.rematch.acceptedPending = true;
                updateRematchUI();
            }
            return;
        }
        Sound.notify();
        showToast('Opponent would like a rematch.');
        if ($('resultLayer').hidden) showResultModal();
        else updateResultModal();
        renderAll();
    }

    function requestRematch() {
        if (state.phase !== 'over') return;
        if (state.mode !== 'p2p') {
            hideResultModal();
            startFromDefinition();
            return;
        }
        if (!P2P.conn || !P2P.conn.open) {
            showToast('Opponent is offline.');
            updateRematchUI();
            return;
        }
        if (state.rematch.acceptedPending || state.rematch.outgoing) return;
        if (state.rematch.incoming) {
            if (state.isHost) {
                hostStartRematch();
            } else if (sendMsg({ t: 'rematch-accept' })) {
                state.rematch.incoming = false;
                state.rematch.acceptedPending = true;
                updateRematchUI();
            }
            return;
        }
        if (sendMsg({ t: 'rematch-offer' })) {
            state.rematch.outgoing = true;
            updateRematchUI();
        } else {
            showToast('Opponent is offline.');
        }
    }

    // ---------------------------------------------------------------------
    // Reset / new game flows
    // ---------------------------------------------------------------------

    function resetToIdle() {
        clearAllGameTimers();
        clearHostGrace();
        clearBoardFx();
        state.mode = null;
        state.phase = 'idle';
        state.config = null;
        state.players = defaultPlayers();
        state.orientation = 'w';
        state.myColor = null;
        state.humanColor = null;
        state.botColor = null;
        state.botLevel = 1;
        state.botThinking = false;
        state.isHost = false;
        state.roomCode = null;
        state.opponentOnline = true;
        state.onlineMeta = null;
        state.definition = null;
        state.game.reset();
        state.chaos = emptyChaos();
        state.clocks = { w: 0, b: 0 };
        state.clockActive = null;
        state.clockRunning = false;
        state.clockStartedAt = null;
        state.paused = false;
        state.reconnecting = false;
        state.result = null;
        state.drawOffer = null;
        state.rematch = freshRematch();
        state.viewPly = null;
        state.selected = null;
        state.legalForSelected = [];
        state.pendingPromotion = null;
        state.pendingHost = null;
        state.pendingJoin = null;
        state.lastAnimated = null;
        setJoinLoading(false);
        clearJoinErrors();
        closeAllModals();
        clearRoomParam();
        renderAll();
    }

    function cancelWaitingInvite() {
        leaveNetworking(false);
        resetToIdle();
        openSetup('online');
    }

    function abandonCurrentAndSetup() {
        if (state.mode === 'p2p') leaveNetworking(true);
        resetToIdle();
        openSetup(currentSetupMode || 'online');
    }

    function leaveAfterGame() {
        if (state.mode === 'p2p') leaveNetworking(false);
        resetToIdle();
    }

    function onNewGameClick() {
        if (state.phase === 'idle') {
            if ($('setupLayer').hidden) openSetup('online');
            else closeSetup();
            return;
        }
        if (state.phase === 'waiting') {
            if (!$('waitingLayer').hidden) cancelWaitingInvite();
            else openSetup('online');
            return;
        }
        if (state.phase === 'playing') {
            if (isReviewing()) {
                // A game is still live underneath the review; heading to setup ends it.
            }
            const online = state.mode === 'p2p';
            const local = state.mode === 'local';
            if (online && state.paused) {
                openConfirm({
                    title: 'Close this game?',
                    text: 'Your opponent is disconnected. Leaving now closes the table.',
                    okLabel: 'Close game',
                    danger: true,
                    onOk: abandonCurrentAndSetup
                });
            } else {
                openConfirm({
                    title: online ? 'Leave this game?' : local ? 'End this game?' : 'Leave this game?',
                    text: online
                        ? 'Your opponent will be awarded the win. This cannot be undone.'
                        : 'The current game will be discarded.',
                    okLabel: online ? 'Leave & forfeit' : local ? 'End game' : 'Leave game',
                    danger: true,
                    onOk: abandonCurrentAndSetup
                });
            }
            return;
        }
        // Game over: leave the table cleanly and open setup.
        leaveAfterGame();
        openSetup('online');
    }

    function handleResultNewGame() {
        leaveAfterGame();
        openSetup('online');
    }

    // ---------------------------------------------------------------------
    // Submit handlers
    // ---------------------------------------------------------------------

    function submitOnline() {
        const config = configFromInputs('online');
        const colorPref = getSegmentValue('onlineColor') || 'random';
        const rawName = $('onlineName').value;
        const name = cleanName(rawName, '');
        saveName(rawName);
        state.pendingHost = {
            config: config, colorPref: colorPref, name: name, guestName: null,
            style: getSelectedStyle()
        };
        hideLayer('setupLayer');
        openWaitingModal();
        hostCreateRoom(randomCode(), 0);
    }

    function submitLocal() {
        const config = configFromInputs('local');
        const whiteRaw = $('localWhiteName').value;
        const blackRaw = $('localBlackName').value;
        const whiteName = cleanName(whiteRaw, 'White');
        const blackName = cleanName(blackRaw, 'Black');
        if (whiteRaw.trim()) saveName(whiteRaw);
        startLocalGame({
            mode: 'local', config: config,
            players: { w: { name: whiteName, tag: '' }, b: { name: blackName, tag: '' } },
            orientation: 'w', style: getSelectedStyle()
        });
    }

    function submitBot() {
        const config = configFromInputs('bot');
        const rawColor = getSegmentValue('botColor') || 'w';
        const humanColor = rawColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : rawColor;
        const botColor = other(humanColor);
        const level = Number(getSegmentValue('botLevel') || 1) >= 2 ? 2 : 1;
        const rawName = $('botName').value;
        const humanName = cleanName(rawName, humanColor === 'w' ? 'White' : 'Black');
        saveName(rawName);
        const players = {};
        players[humanColor] = { name: humanName, tag: 'You' };
        players[botColor] = { name: "Nick's Bot", tag: level >= 2 ? 'Club bot' : 'Casual bot', bot: true };
        startLocalGame({
            mode: 'bot', config: config, players: players, orientation: humanColor,
            humanColor: humanColor, botColor: botColor, botLevel: level, style: getSelectedStyle()
        });
    }

    function submitJoin() {
        if (state.joinLoading) return;
        const code = normalizeRoomCode($('joinCode').value);
        if (!isValidRoomCode(code)) {
            showJoinError('Enter the 6-character room code from the host.');
            $('joinCode').focus();
            return;
        }
        $('joinCode').value = code;
        connectAsGuest(code, $('joinName').value);
    }

    function handleSetupSubmit(e) {
        e.preventDefault();
        if (state.joinLoading) return;
        if (currentSetupMode === 'online') submitOnline();
        else if (currentSetupMode === 'local') submitLocal();
        else if (currentSetupMode === 'bot') submitBot();
        else if (currentSetupMode === 'join') submitJoin();
    }

    function handleInviteSubmit(e) {
        e.preventDefault();
        if (state.joinLoading) return;
        const code = state.pendingJoin && state.pendingJoin.code;
        if (!isValidRoomCode(code)) {
            $('inviteError').textContent = 'This invite link is not valid.';
            $('inviteError').hidden = false;
            return;
        }
        connectAsGuest(code, $('inviteName').value);
    }

    // ---------------------------------------------------------------------
    // Status action dispatcher
    // ---------------------------------------------------------------------

    function handleStatusAction(action) {
        switch (action) {
            case 'new':
                openSetup('online');
                break;
            case 'copy-link':
                if (state.roomCode) copyText(buildShareLink(state.roomCode), 'Invite link copied.');
                break;
            case 'cancel-waiting':
                cancelWaitingInvite();
                break;
            case 'flip':
                flipBoard();
                break;
            case 'live':
                returnToLive();
                break;
            case 'offer-draw':
                offerOrAgreeDraw();
                break;
            case 'accept-draw':
                acceptDrawOffer();
                break;
            case 'decline-draw':
                declineDrawOffer();
                break;
            case 'resign':
                requestResign();
                break;
            case 'claim-win':
                finishHostClaim();
                break;
            case 'leave':
                openConfirm({
                    title: 'Leave this game?',
                    text: 'You will forfeit the game. This cannot be undone.',
                    okLabel: 'Leave game',
                    danger: true,
                    onOk: abandonCurrentAndSetup
                });
                break;
            case 'review':
                enterReview();
                break;
            case 'rematch':
                requestRematch();
                break;
            default:
                break;
        }
    }

    // ---------------------------------------------------------------------
    // Event wiring
    // ---------------------------------------------------------------------

    function initEvents() {
        initBoardInput();

        // Unlock audio on the first gesture.
        const unlock = function () { Sound.ensure(); };
        document.addEventListener('pointerdown', unlock, { once: true, capture: true });
        document.addEventListener('keydown', unlock, { once: true, capture: true });

        // Header
        $('newGameBtn').addEventListener('click', onNewGameClick);
        $('topReactBtn').addEventListener('click', function () { openStickerPicker(this.dataset.color); });
        $('bottomReactBtn').addEventListener('click', function () { openStickerPicker(this.dataset.color); });
        $('resultStickerBtn').addEventListener('click', function () { openStickerPicker(); });
        $('stickerGrid').addEventListener('click', function (e) {
            const btn = e.target.closest('.sticker-choice[data-sticker-id]');
            if (!btn) return;
            sendSticker(btn.dataset.stickerId);
        });
        $('stickerGrid').addEventListener('keydown', function (e) {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
            const current = e.target.closest('.sticker-choice');
            if (!current) return;
            const choices = $$('.sticker-choice', this);
            const index = choices.indexOf(current);
            if (index < 0) return;
            const columns = getComputedStyle(this).gridTemplateColumns.split(' ').filter(Boolean).length || 5;
            let next = index;
            if (e.key === 'ArrowLeft') next = Math.max(0, index - 1);
            else if (e.key === 'ArrowRight') next = Math.min(choices.length - 1, index + 1);
            else if (e.key === 'ArrowUp') next = Math.max(0, index - columns);
            else if (e.key === 'ArrowDown') next = Math.min(choices.length - 1, index + columns);
            else if (e.key === 'Home') next = 0;
            else if (e.key === 'End') next = choices.length - 1;
            if (next !== index) {
                e.preventDefault();
                choices[next].focus({ preventScroll: true });
                choices[next].scrollIntoView({ block: 'nearest' });
            }
        });
        $('soundBtn').addEventListener('click', function () {
            Sound.enabled = !Sound.enabled;
            writeStore(PREFS_SOUND_KEY, Sound.enabled ? 'on' : 'off');
            updateSoundButton();
            if (Sound.enabled) {
                Sound.ensure();
                Sound.notify();
            }
        });

        // Setup tabs
        $$('.mode-tab', $('setupLayer')).forEach(function (tab) {
            tab.addEventListener('click', function () { setSetupMode(tab.dataset.mode); });
        });
        $('setupForm').addEventListener('submit', handleSetupSubmit);
        $('inviteForm').addEventListener('submit', handleInviteSubmit);

        // Join code formatting
        $('joinCode').addEventListener('input', function () {
            this.value = this.value.toUpperCase().replace(/[^ABCDEFGHJKLMNPQRSTUVWXYZ23456789]/g, '').slice(0, 6);
            $('joinError').hidden = true;
        });

        // Chaos cards
        $('chaosHands').addEventListener('click', function (e) {
            const btn = e.target.closest('.chaos-card[data-card-id]');
            if (!btn) return;
            beginCardPlay(btn.dataset.cardColor, btn.dataset.cardId);
        });
        $('cancelCardBtn').addEventListener('click', cancelCardTargeting);

        // Layer backdrop / close buttons
        $$('[data-close]').forEach(function (el) {
            el.addEventListener('click', function () {
                const which = el.dataset.close;
                if (which === 'setup') closeSetup();
                else if (which === 'invite') {
                    if (state.joinLoading) {
                        cancelGuestFlow(true);
                    } else {
                        cancelGuestFlow(true);
                    }
                } else if (which === 'result') hideResultModal();
                else if (which === 'sticker') closeStickerPicker();
                else if (which === 'promo') cancelPromotion();
                else if (which === 'confirm') closeConfirm();
            });
        });

        // Confirm
        $('confirmCancelBtn').addEventListener('click', closeConfirm);
        $('confirmOkBtn').addEventListener('click', function () {
            const fn = confirmAction;
            closeConfirm();
            if (fn) fn();
        });

        // Waiting modal
        $('copyLinkBtn').addEventListener('click', function () {
            const link = $('shareLink').value;
            if (link) copyText(link, 'Invite link copied.');
        });
        $('copyCodeBtn').addEventListener('click', function () {
            if (state.roomCode) copyText(state.roomCode, 'Room code copied.');
        });
        $('shareBtn').addEventListener('click', function () {
            if (!navigator.share || !state.roomCode) return;
            navigator.share({
                title: "Nick's Gambit",
                text: "Join my chess game on Nick's Gambit. Room code: " + state.roomCode,
                url: buildShareLink(state.roomCode)
            }).catch(function () {});
        });
        $('cancelWaitingBtn').addEventListener('click', cancelWaitingInvite);
        $('waitingRetryBtn').addEventListener('click', function () {
            if (!state.pendingHost) return;
            hostCreateRoom(randomCode(), 0);
        });

        // Invite modal
        $('inviteCancelBtn').addEventListener('click', function () {
            cancelGuestFlow(true);
        });

        // Status card actions
        $('statusActions').addEventListener('click', function (e) {
            const btn = e.target.closest('[data-action]');
            if (!btn || btn.disabled) return;
            handleStatusAction(btn.dataset.action);
        });

        // Replay controls
        $('firstBtn').addEventListener('click', function () { goToPly(0); });
        $('prevBtn').addEventListener('click', function () { goToPly(currentPly() - 1); });
        $('nextBtn').addEventListener('click', function () { goToPly(currentPly() + 1); });
        $('lastBtn').addEventListener('click', function () { returnToLive(); });
        $('replayBtn').addEventListener('click', startReplay);
        $('liveBtn').addEventListener('click', returnToLive);

        // Move list
        $('moveList').addEventListener('click', function (e) {
            const cell = e.target.closest('.move-cell[data-ply]');
            if (!cell) return;
            goToPly(Number(cell.dataset.ply));
        });

        // PGN
        $('copyPgnBtn').addEventListener('click', function () {
            if (!state.game.records.length) return;
            copyText(buildPgn(), 'PGN copied to clipboard.');
        });
        $('downloadPgnBtn').addEventListener('click', downloadPgn);

        // Result modal
        $('rematchBtn').addEventListener('click', requestRematch);
        $('reviewBtn').addEventListener('click', function () {
            hideResultModal();
            enterReview();
        });
        $('resultNewBtn').addEventListener('click', handleResultNewGame);

        // Promotion modal
        $('promoOptions').addEventListener('click', function (e) {
            const btn = e.target.closest('.promo-btn[data-promotion]');
            if (!btn) return;
            choosePromotion(btn.dataset.promotion);
        });
        $('promoCancelBtn').addEventListener('click', cancelPromotion);

        // Keyboard: Escape, focus trap, review shortcuts
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') {
                if (!$('confirmLayer').hidden) { closeConfirm(); return; }
                if (!$('promoLayer').hidden) { cancelPromotion(); return; }
                if (!$('stickerLayer').hidden) { closeStickerPicker(); return; }
                if (!$('resultLayer').hidden) { hideResultModal(); return; }
                if (!$('setupLayer').hidden) { closeSetup(); return; }
                if (!$('inviteLayer').hidden) { cancelGuestFlow(true); return; }
                if (!$('waitingLayer').hidden && state.phase === 'waiting') { cancelWaitingInvite(); return; }
                if (anyLayerOpen()) return;
                if (state.chaos.enabled && state.chaos.targeting) { cancelCardTargeting(); return; }
                if (isReviewing()) { returnToLive(); return; }
            }

            if (e.key === 'Tab') {
                const layer = topLayer();
                if (!layer) return;
                const focusables = $$('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), [tabindex]:not([tabindex="-1"])', layer)
                    .filter(function (el) { return el.offsetParent !== null; });
                if (!focusables.length) return;
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                const active = document.activeElement;
                if (e.shiftKey && (active === first || !layer.contains(active))) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && (active === last || !layer.contains(active))) {
                    e.preventDefault();
                    first.focus();
                }
                return;
            }

            if (anyLayerOpen()) return;
            const tag = (e.target && e.target.tagName || '').toLowerCase();
            if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.key === 'ArrowLeft') { e.preventDefault(); goToPly(currentPly() - 1); }
            else if (e.key === 'ArrowRight') { e.preventDefault(); goToPly(currentPly() + 1); }
            else if (e.key === 'Home') { e.preventDefault(); goToPly(0); }
            else if (e.key === 'End') { e.preventDefault(); returnToLive(); }
            else if (e.key === 'f' || e.key === 'F') { flipBoard(); }
        });

        // Clock tick
        window.setInterval(function () { tickClocks(false); }, 100);
        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) tickClocks(true);
        });

        window.addEventListener('resize', function () {
            if (!$('stickerLayer').hidden) fitStickerGrid();
        });

        window.addEventListener('beforeunload', function () {
            if (state.mode === 'p2p' && state.phase === 'playing' && P2P.conn && P2P.conn.open) {
                try { P2P.conn.send({ t: 'leave', duringGame: true, forfeit: true }); } catch (err) { /* ignore */ }
            }
        });
    }

    function flipBoard() {
        clearBoardFx();
        state.orientation = other(state.orientation);
        cleanupDrag();
        renderBoard();
        renderPlayers();
    }

    // ---------------------------------------------------------------------
    // Boot
    // ---------------------------------------------------------------------

    function init() {
        // Preferences
        state.savedName = readStore(PREFS_NAME_KEY, '');
        Sound.enabled = readStore(PREFS_SOUND_KEY, 'on') !== 'off';
        updateSoundButton();

        // Presets
        ['online', 'local', 'bot'].forEach(buildPresets);
        ['onlineColor', 'botColor', 'botLevel', 'gameStyle'].forEach(initSegmented);
        updateStyleHint();

        // Saved name into fields
        const saved = state.savedName;
        $('onlineName').value = saved;
        $('botName').value = saved;
        $('joinName').value = saved;
        $('inviteName').value = saved;
        $('localWhiteName').value = saved;

        // Read an invite code before resetToIdle() tidies the URL.
        const code = roomCodeFromUrl();
        initStickerGrid();
        initEvents();
        resetToIdle();

        // A room code in the URL opens the guest invite directly.
        if (code) {
            hideLayer('setupLayer');
            openInviteForRoom(code);
        } else {
            openSetup('online');
        }
        if (state.mode === 'idle' && saved) {
            // resetToIdle() rebuilt default names; fields were already populated.
            $('onlineName').value = saved;
            $('botName').value = saved;
            $('joinName').value = saved;
            $('inviteName').value = saved;
            $('localWhiteName').value = saved;
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
