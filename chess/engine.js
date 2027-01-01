/*
 * Gambit chess engine
 * A dependency-free chess rules implementation: legal move generation, SAN,
 * castling, en passant, promotion, draw detection and a small alpha-beta bot.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.ChessEngine = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const FILES = 'abcdefgh';
    const PROMOTIONS = ['q', 'r', 'b', 'n'];
    const KNIGHT_OFFSETS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
    const KING_OFFSETS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
    const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

    function other(color) { return color === 'w' ? 'b' : 'w'; }
    function isWhite(piece) { return piece >= 'A' && piece <= 'Z'; }
    function colorOf(piece) { return isWhite(piece) ? 'w' : 'b'; }
    function typeOf(piece) { return piece.toLowerCase(); }
    function onBoard(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
    function sq(r, c) { return r * 8 + c; }
    function squareName(index) { return FILES[index & 7] + (8 - (index >> 3)); }
    function squareToIndex(name) {
        if (typeof name === 'number') return name;
        if (!/^[a-h][1-8]$/.test(name || '')) return -1;
        return (8 - Number(name[1])) * 8 + (name.charCodeAt(0) - 97);
    }
    function idxToSquare(index) { return squareName(index); }

    function fenToState(fen) {
        const parts = String(fen || START_FEN).trim().split(/\s+/);
        const board = new Array(64).fill(null);
        let index = 0;
        for (const ch of parts[0]) {
            if (ch === '/') continue;
            if (/[1-8]/.test(ch)) {
                index += Number(ch);
            } else {
                board[index++] = ch;
            }
        }
        return {
            board: board,
            turn: parts[1] === 'b' ? 'b' : 'w',
            castling: parts[2] && parts[2] !== '-' ? parts[2] : '',
            ep: parts[3] && parts[3] !== '-' ? squareToIndex(parts[3]) : -1,
            halfmove: parts[4] ? Number(parts[4]) : 0,
            fullmove: parts[5] ? Number(parts[5]) : 1
        };
    }

    function initialState() { return fenToState(START_FEN); }
    function cloneState(state) {
        return {
            board: state.board.slice(),
            turn: state.turn,
            castling: state.castling,
            ep: state.ep,
            halfmove: state.halfmove,
            fullmove: state.fullmove
        };
    }

    function toFen(state) {
        let rows = [];
        for (let r = 0; r < 8; r++) {
            let row = '';
            let empty = 0;
            for (let c = 0; c < 8; c++) {
                const piece = state.board[sq(r, c)];
                if (!piece) {
                    empty++;
                } else {
                    if (empty) { row += empty; empty = 0; }
                    row += piece;
                }
            }
            if (empty) row += empty;
            rows.push(row);
        }
        return rows.join('/') + ' ' + state.turn + ' ' + (state.castling || '-') + ' ' +
            (state.ep >= 0 ? squareName(state.ep) : '-') + ' ' + state.halfmove + ' ' + state.fullmove;
    }

    function findKing(state, color) {
        const king = color === 'w' ? 'K' : 'k';
        for (let i = 0; i < 64; i++) {
            if (state.board[i] === king) return i;
        }
        return -1;
    }

    function isSquareAttacked(state, target, by) {
        if (target < 0) return false;
        const board = state.board;
        const r = target >> 3;
        const c = target & 7;

        // Pawns
        const pawnRow = by === 'w' ? r + 1 : r - 1;
        const pawn = by === 'w' ? 'P' : 'p';
        if (pawnRow >= 0 && pawnRow < 8) {
            if (c > 0 && board[sq(pawnRow, c - 1)] === pawn) return true;
            if (c < 7 && board[sq(pawnRow, c + 1)] === pawn) return true;
        }

        // Knights
        const knight = by === 'w' ? 'N' : 'n';
        for (const [dr, dc] of KNIGHT_OFFSETS) {
            const nr = r + dr;
            const nc = c + dc;
            if (onBoard(nr, nc) && board[sq(nr, nc)] === knight) return true;
        }

        // King
        const king = by === 'w' ? 'K' : 'k';
        for (const [dr, dc] of KING_OFFSETS) {
            const nr = r + dr;
            const nc = c + dc;
            if (onBoard(nr, nc) && board[sq(nr, nc)] === king) return true;
        }

        // Sliding pieces
        const rook = by === 'w' ? 'R' : 'r';
        const bishop = by === 'w' ? 'B' : 'b';
        const queen = by === 'w' ? 'Q' : 'q';
        for (const [dr, dc] of ROOK_DIRS) {
            let nr = r + dr;
            let nc = c + dc;
            while (onBoard(nr, nc)) {
                const piece = board[sq(nr, nc)];
                if (piece) {
                    if (piece === rook || piece === queen) return true;
                    break;
                }
                nr += dr;
                nc += dc;
            }
        }
        for (const [dr, dc] of BISHOP_DIRS) {
            let nr = r + dr;
            let nc = c + dc;
            while (onBoard(nr, nc)) {
                const piece = board[sq(nr, nc)];
                if (piece) {
                    if (piece === bishop || piece === queen) return true;
                    break;
                }
                nr += dr;
                nc += dc;
            }
        }
        return false;
    }

    function inCheck(state, color) {
        return isSquareAttacked(state, findKing(state, color), other(color));
    }

    function makeMove(from, to, piece, captured, flags, promotion) {
        return {
            from: from,
            to: to,
            piece: piece,
            color: colorOf(piece),
            type: typeOf(piece),
            captured: captured || null,
            flags: flags,
            promotion: promotion || null
        };
    }

    function generatePseudoMoves(state, onlyColor) {
        const board = state.board;
        const color = onlyColor || state.turn;
        const enemy = other(color);
        const moves = [];

        function addPawnMove(from, to, captured, flags) {
            const row = to >> 3;
            if (row === 0 || row === 7) {
                for (const promo of PROMOTIONS) {
                    moves.push(makeMove(from, to, board[from], captured, flags + 'p', promo));
                }
            } else {
                moves.push(makeMove(from, to, board[from], captured, flags, null));
            }
        }

        for (let from = 0; from < 64; from++) {
            const piece = board[from];
            if (!piece || colorOf(piece) !== color) continue;
            const type = typeOf(piece);
            const r = from >> 3;
            const c = from & 7;

            if (type === 'p') {
                const dir = color === 'w' ? -1 : 1;
                const startRow = color === 'w' ? 6 : 1;
                const oneRow = r + dir;
                if (oneRow >= 0 && oneRow < 8) {
                    const one = sq(oneRow, c);
                    if (!board[one]) {
                        addPawnMove(from, one, null, 'n');
                        const twoRow = r + dir * 2;
                        if (r === startRow) {
                            const two = sq(twoRow, c);
                            if (!board[two]) addPawnMove(from, two, null, 'b');
                        }
                    }
                    for (const dc of [-1, 1]) {
                        const nc = c + dc;
                        if (nc < 0 || nc > 7) continue;
                        const to = sq(oneRow, nc);
                        const target = board[to];
                        if (target && colorOf(target) === enemy && typeOf(target) !== 'k') {
                            addPawnMove(from, to, target, 'c');
                        } else if (to === state.ep && !target) {
                            const capturedSq = sq(r, nc);
                            const captured = board[capturedSq];
                            if (captured && typeOf(captured) === 'p' && colorOf(captured) === enemy) {
                                moves.push(makeMove(from, to, piece, captured, 'e', null));
                            }
                        }
                    }
                }
            } else if (type === 'n' || type === 'k') {
                const offsets = type === 'n' ? KNIGHT_OFFSETS : KING_OFFSETS;
                for (const [dr, dc] of offsets) {
                    const nr = r + dr;
                    const nc = c + dc;
                    if (!onBoard(nr, nc)) continue;
                    const to = sq(nr, nc);
                    const target = board[to];
                    if (!target) {
                        moves.push(makeMove(from, to, piece, null, 'n', null));
                    } else if (colorOf(target) === enemy && typeOf(target) !== 'k') {
                        moves.push(makeMove(from, to, piece, target, 'c', null));
                    }
                }
            } else {
                const dirs = type === 'b' ? BISHOP_DIRS : type === 'r' ? ROOK_DIRS : BISHOP_DIRS.concat(ROOK_DIRS);
                for (const [dr, dc] of dirs) {
                    let nr = r + dr;
                    let nc = c + dc;
                    while (onBoard(nr, nc)) {
                        const to = sq(nr, nc);
                        const target = board[to];
                        if (!target) {
                            moves.push(makeMove(from, to, piece, null, 'n', null));
                        } else {
                            if (colorOf(target) === enemy && typeOf(target) !== 'k') {
                                moves.push(makeMove(from, to, piece, target, 'c', null));
                            }
                            break;
                        }
                        nr += dr;
                        nc += dc;
                    }
                }
            }
        }

        // Castling. The king and rook must be on their original squares and the
        // king may not start, pass through, or finish on an attacked square.
        if (color === 'w') {
            if (board[60] === 'K') {
                if (state.castling.includes('K') && board[63] === 'R' && !board[61] && !board[62] &&
                    !isSquareAttacked(state, 60, 'b') && !isSquareAttacked(state, 61, 'b') && !isSquareAttacked(state, 62, 'b')) {
                    moves.push(makeMove(60, 62, 'K', null, 'k', null));
                }
                if (state.castling.includes('Q') && board[56] === 'R' && !board[57] && !board[58] && !board[59] &&
                    !isSquareAttacked(state, 60, 'b') && !isSquareAttacked(state, 59, 'b') && !isSquareAttacked(state, 58, 'b')) {
                    moves.push(makeMove(60, 58, 'K', null, 'q', null));
                }
            }
        } else if (board[4] === 'k') {
            if (state.castling.includes('k') && board[7] === 'r' && !board[5] && !board[6] &&
                !isSquareAttacked(state, 4, 'w') && !isSquareAttacked(state, 5, 'w') && !isSquareAttacked(state, 6, 'w')) {
                moves.push(makeMove(4, 6, 'k', null, 'k', null));
            }
            if (state.castling.includes('q') && board[0] === 'r' && !board[1] && !board[2] && !board[3] &&
                !isSquareAttacked(state, 4, 'w') && !isSquareAttacked(state, 3, 'w') && !isSquareAttacked(state, 2, 'w')) {
                moves.push(makeMove(4, 2, 'k', null, 'q', null));
            }
        }

        return moves;
    }

    function applyMove(state, move) {
        const next = cloneState(state);
        const board = next.board;
        const piece = board[move.from];
        const color = move.color || colorOf(piece);
        const type = move.type || typeOf(piece);
        const flags = move.flags || '';

        board[move.from] = null;

        if (flags.includes('e')) {
            // En passant: the captured pawn sits beside the destination square.
            const capturedSq = move.to + (color === 'w' ? 8 : -8);
            board[capturedSq] = null;
            board[move.to] = piece;
        } else if (move.promotion) {
            board[move.to] = color === 'w' ? move.promotion.toUpperCase() : move.promotion.toLowerCase();
        } else {
            board[move.to] = piece;
        }

        if (flags.includes('k')) {
            if (color === 'w') { board[63] = null; board[61] = 'R'; }
            else { board[7] = null; board[5] = 'r'; }
        } else if (flags.includes('q') && type === 'k') {
            if (color === 'w') { board[56] = null; board[59] = 'R'; }
            else { board[0] = null; board[3] = 'r'; }
        }

        let castling = next.castling;
        const drop = ch => { castling = castling.replace(ch, ''); };
        if (type === 'k') {
            if (color === 'w') { drop('K'); drop('Q'); }
            else { drop('k'); drop('q'); }
        }
        if (move.from === 63 || move.to === 63) drop('K');
        if (move.from === 56 || move.to === 56) drop('Q');
        if (move.from === 7 || move.to === 7) drop('k');
        if (move.from === 0 || move.to === 0) drop('q');
        next.castling = castling;

        next.ep = -1;
        if (flags.includes('b')) {
            // Only record an en-passant target when an enemy pawn can actually
            // use it. This keeps repetition detection faithful to the rules.
            const enemyPawn = color === 'w' ? 'p' : 'P';
            const toCol = move.to & 7;
            const toRow = move.to >> 3;
            if ((toCol > 0 && board[toRow * 8 + toCol - 1] === enemyPawn) ||
                (toCol < 7 && board[toRow * 8 + toCol + 1] === enemyPawn)) {
                next.ep = move.to + (color === 'w' ? 8 : -8);
            }
        }
        next.turn = other(state.turn);
        next.halfmove = (type === 'p' || flags.includes('c') || flags.includes('e')) ? 0 : state.halfmove + 1;
        next.fullmove = state.fullmove + (state.turn === 'b' ? 1 : 0);
        return next;
    }

    function generateLegalMoves(state) {
        const color = state.turn;
        const pseudo = generatePseudoMoves(state, color);
        const legal = [];
        for (const move of pseudo) {
            const next = applyMove(state, move);
            const king = findKing(next, color);
            if (king < 0 || !isSquareAttacked(next, king, other(color))) {
                legal.push(move);
            }
        }
        return legal;
    }

    function moveToSan(state, move, legalMoves) {
        const flags = move.flags || '';
        let san;
        if (flags.includes('k')) {
            san = 'O-O';
        } else if (flags.includes('q') && move.type === 'k') {
            san = 'O-O-O';
        } else if (move.type === 'p') {
            san = '';
            if (flags.includes('c') || flags.includes('e')) {
                san += FILES[move.from & 7] + 'x';
            }
            san += squareName(move.to);
            if (move.promotion) san += '=' + move.promotion.toUpperCase();
        } else {
            san = move.type.toUpperCase();
            const rivals = (legalMoves || []).filter(m =>
                m !== move && m.type === move.type && m.to === move.to && m.from !== move.from
            );
            if (rivals.length) {
                const sameFile = rivals.some(m => (m.from & 7) === (move.from & 7));
                const sameRank = rivals.some(m => (m.from >> 3) === (move.from >> 3));
                if (!sameFile) san += FILES[move.from & 7];
                else if (!sameRank) san += String(8 - (move.from >> 3));
                else san += squareName(move.from);
            }
            if (flags.includes('c')) san += 'x';
            san += squareName(move.to);
        }

        const next = applyMove(state, move);
        if (inCheck(next, next.turn)) {
            san += generateLegalMoves(next).length ? '+' : '#';
        }
        return san;
    }

    function insufficientMaterial(state) {
        const board = state.board;
        let knights = 0;
        let bishops = 0;
        const bishopColors = [];
        for (let i = 0; i < 64; i++) {
            const piece = board[i];
            if (!piece) continue;
            const type = typeOf(piece);
            if (type === 'p' || type === 'r' || type === 'q') return false;
            if (type === 'n') knights++;
            if (type === 'b') {
                bishops++;
                bishopColors.push(((i >> 3) + (i & 7)) & 1);
            }
        }
        const minors = knights + bishops;
        if (minors <= 1) return true;
        if (knights === 0 && bishops > 0) {
            return bishopColors.every(color => color === bishopColors[0]);
        }
        return false;
    }

    function positionKey(state) {
        let key = '';
        for (let i = 0; i < 64; i++) key += state.board[i] || '.';
        return key + ' ' + state.turn + ' ' + state.castling + ' ' + state.ep;
    }

    function getStatus(state, repetitionCount) {
        const legalMoves = generateLegalMoves(state);
        const check = inCheck(state, state.turn);
        if (!legalMoves.length) {
            if (check) {
                return {
                    over: true, result: state.turn === 'w' ? '0-1' : '1-0', winner: other(state.turn),
                    reason: 'checkmate', inCheck: true, legalMoves: legalMoves
                };
            }
            return {
                over: true, result: '1/2-1/2', winner: null, reason: 'stalemate',
                inCheck: false, legalMoves: legalMoves
            };
        }
        if (state.halfmove >= 100) {
            return {
                over: true, result: '1/2-1/2', winner: null, reason: 'fifty-move',
                inCheck: check, legalMoves: legalMoves
            };
        }
        if (insufficientMaterial(state)) {
            return {
                over: true, result: '1/2-1/2', winner: null, reason: 'insufficient-material',
                inCheck: check, legalMoves: legalMoves
            };
        }
        if ((repetitionCount || 1) >= 3) {
            return {
                over: true, result: '1/2-1/2', winner: null, reason: 'threefold-repetition',
                inCheck: check, legalMoves: legalMoves
            };
        }
        return {
            over: false, result: null, winner: null, reason: null,
            inCheck: check, legalMoves: legalMoves
        };
    }

    function Game() {
        this.reset();
    }

    Game.prototype.reset = function () {
        this.initial = initialState();
        this.state = cloneState(this.initial);
        this.records = [];
        this.keys = [positionKey(this.initial)];
    };

    Game.prototype.legalMoves = function () {
        return generateLegalMoves(this.state);
    };

    Game.prototype.move = function (from, to, promotion) {
        from = squareToIndex(from);
        to = squareToIndex(to);
        const legal = this.legalMoves();
        const candidates = legal.filter(m => m.from === from && m.to === to);
        let move = null;
        if (candidates.length) {
            if (candidates.length === 1 && !candidates[0].promotion) {
                move = candidates[0];
            } else {
                const wanted = (promotion || 'q').toLowerCase();
                move = candidates.find(m => m.promotion === wanted) || null;
            }
        }
        if (!move) return null;

        const san = moveToSan(this.state, move, legal);
        const before = this.state;
        const after = applyMove(this.state, move);
        const record = {
            kind: 'move',
            move: move,
            san: san,
            before: before,
            after: after,
            ply: this.records.length + 1
        };
        this.records.push(record);
        this.state = after;
        this.keys.push(positionKey(after));
        return record;
    };

    // Record a board-changing card effect (or a card with no board effect) as a
    // first-class timeline event, so review, replay and reconnects can step
    // through it just like a chess move.
    Game.prototype.recordEffect = function (afterState, meta) {
        meta = meta || {};
        const before = this.state;
        const after = cloneState(afterState);
        const record = {
            kind: 'card',
            move: null,
            san: meta.san || meta.label || 'Card',
            cardType: meta.cardType || null,
            color: before.turn,
            meta: meta.meta || null,
            before: before,
            after: after,
            ply: this.records.length + 1
        };
        this.records.push(record);
        this.state = after;
        const beforeKey = positionKey(before);
        const afterKey = positionKey(after);
        if (afterKey !== beforeKey) this.keys.push(afterKey);
        return record;
    };

    Game.prototype.status = function () {
        const currentKey = this.keys[this.keys.length - 1];
        let count = 0;
        for (const key of this.keys) if (key === currentKey) count++;
        return getStatus(this.state, count);
    };

    Game.prototype.positionAt = function (ply) {
        if (ply <= 0) return this.initial;
        return this.records[Math.min(ply, this.records.length) - 1].after;
    };

    Game.prototype.lastMoveAt = function (ply) {
        if (ply <= 0) return null;
        const record = this.records[Math.min(ply, this.records.length) - 1];
        return record ? record.move : null;
    };

    Game.prototype.uciMoves = function () {
        return this.records.filter(record => record.kind !== 'card' && record.move).map(record => ({
            from: squareName(record.move.from),
            to: squareName(record.move.to),
            promotion: record.move.promotion || undefined
        }));
    };

    Game.prototype.fen = function (ply) {
        return toFen(this.positionAt(typeof ply === 'number' ? ply : this.records.length));
    };

    // ---------------------------------------------------------------------
    // Small built-in opponent. Not a grandmaster, but it sees mate in one,
    // takes free material and plays a coherent opening.
    // ---------------------------------------------------------------------

    const PIECE_VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
    const PST = {
        p: [
            0, 0, 0, 0, 0, 0, 0, 0,
            50, 50, 50, 50, 50, 50, 50, 50,
            10, 10, 20, 30, 30, 20, 10, 10,
            5, 5, 10, 25, 25, 10, 5, 5,
            0, 0, 0, 20, 20, 0, 0, 0,
            5, -5, -10, 0, 0, -10, -5, 5,
            5, 10, 10, -20, -20, 10, 10, 5,
            0, 0, 0, 0, 0, 0, 0, 0
        ],
        n: [
            -50, -40, -30, -30, -30, -30, -40, -50,
            -40, -20, 0, 0, 0, 0, -20, -40,
            -30, 0, 10, 15, 15, 10, 0, -30,
            -30, 5, 15, 20, 20, 15, 5, -30,
            -30, 0, 15, 20, 20, 15, 0, -30,
            -30, 5, 10, 15, 15, 10, 5, -30,
            -40, -20, 0, 5, 5, 0, -20, -40,
            -50, -40, -30, -30, -30, -30, -40, -50
        ],
        b: [
            -20, -10, -10, -10, -10, -10, -10, -20,
            -10, 0, 0, 0, 0, 0, 0, -10,
            -10, 0, 5, 10, 10, 5, 0, -10,
            -10, 5, 5, 10, 10, 5, 5, -10,
            -10, 0, 10, 10, 10, 10, 0, -10,
            -10, 10, 10, 10, 10, 10, 10, -10,
            -10, 5, 0, 0, 0, 0, 5, -10,
            -20, -10, -10, -10, -10, -10, -10, -20
        ],
        r: [
            0, 0, 0, 0, 0, 0, 0, 0,
            5, 10, 10, 10, 10, 10, 10, 5,
            -5, 0, 0, 0, 0, 0, 0, -5,
            -5, 0, 0, 0, 0, 0, 0, -5,
            -5, 0, 0, 0, 0, 0, 0, -5,
            -5, 0, 0, 0, 0, 0, 0, -5,
            -5, 0, 0, 0, 0, 0, 0, -5,
            0, 0, 0, 5, 5, 0, 0, 0
        ],
        q: [
            -20, -10, -10, -5, -5, -10, -10, -20,
            -10, 0, 0, 0, 0, 0, 0, -10,
            -10, 0, 5, 5, 5, 5, 0, -10,
            -5, 0, 5, 5, 5, 5, 0, -5,
            0, 0, 5, 5, 5, 5, 0, -5,
            -10, 5, 5, 5, 5, 5, 0, -10,
            -10, 0, 5, 0, 0, 0, 0, -10,
            -20, -10, -10, -5, -5, -10, -10, -20
        ],
        k: [
            -30, -40, -40, -50, -50, -40, -40, -30,
            -30, -40, -40, -50, -50, -40, -40, -30,
            -30, -40, -40, -50, -50, -40, -40, -30,
            -30, -40, -40, -50, -50, -40, -40, -30,
            -20, -30, -30, -40, -40, -30, -30, -20,
            -10, -20, -20, -20, -20, -20, -20, -10,
            20, 20, 0, 0, 0, 0, 20, 20,
            20, 30, 10, 0, 0, 10, 30, 20
        ]
    };

    function evaluateWhite(state) {
        let score = 0;
        const board = state.board;
        let whiteBishops = 0;
        let blackBishops = 0;
        for (let i = 0; i < 64; i++) {
            const piece = board[i];
            if (!piece) continue;
            const type = typeOf(piece);
            if (piece === 'K' || piece === 'k') continue;
            const table = PST[type];
            if (colorOf(piece) === 'w') {
                score += PIECE_VALUE[type] + table[i];
                if (type === 'b') whiteBishops++;
            } else {
                score -= PIECE_VALUE[type] + table[i ^ 56];
                if (type === 'b') blackBishops++;
            }
        }
        if (whiteBishops >= 2) score += 25;
        if (blackBishops >= 2) score -= 25;
        return score;
    }

    function evalForSide(state) {
        const white = evaluateWhite(state);
        return state.turn === 'w' ? white : -white;
    }

    const MATE_SCORE = 100000;

    function orderMoves(moves) {
        moves.sort((a, b) => {
            const score = m => (m.captured ? 1000 + PIECE_VALUE[typeOf(m.captured)] * 10 - PIECE_VALUE[m.type] : 0) +
                (m.promotion ? 800 : 0);
            return score(b) - score(a);
        });
        return moves;
    }

    function negamax(state, depth, alpha, beta, ply) {
        if (depth <= 0) {
            if (inCheck(state, state.turn)) {
                if (!generateLegalMoves(state).length) return -MATE_SCORE + ply;
            }
            return evalForSide(state);
        }
        const moves = generateLegalMoves(state);
        if (!moves.length) {
            return inCheck(state, state.turn) ? -MATE_SCORE + ply : 0;
        }
        orderMoves(moves);
        let best = -Infinity;
        for (const move of moves) {
            const next = applyMove(state, move);
            const score = -negamax(next, depth - 1, -beta, -alpha, ply + 1);
            if (score > best) best = score;
            if (best > alpha) alpha = best;
            if (alpha >= beta) break;
        }
        return best;
    }

    function chooseBotMove(state, level) {
        const depth = level >= 2 ? 3 : 2;
        const moves = orderMoves(generateLegalMoves(state));
        if (!moves.length) return null;
        const scored = [];
        for (const move of moves) {
            const next = applyMove(state, move);
            let score = -negamax(next, depth - 1, -Infinity, Infinity, 1);
            // A pinch of variety keeps casual games from feeling scripted.
            if (Math.abs(score) < MATE_SCORE - 100) score += (Math.random() - 0.5) * (level >= 2 ? 8 : 24);
            scored.push({ move: move, score: score });
        }
        scored.sort((a, b) => b.score - a.score);
        return scored[0].move;
    }

    function perft(state, depth) {
        if (depth === 0) return 1;
        const moves = generateLegalMoves(state);
        if (depth === 1) return moves.length;
        let total = 0;
        for (const move of moves) total += perft(applyMove(state, move), depth - 1);
        return total;
    }

    return {
        START_FEN: START_FEN,
        PROMOTIONS: PROMOTIONS,
        Game: Game,
        initialState: initialState,
        cloneState: cloneState,
        fenToState: fenToState,
        toFen: toFen,
        applyMove: applyMove,
        generatePseudoMoves: generatePseudoMoves,
        generateLegalMoves: generateLegalMoves,
        isSquareAttacked: isSquareAttacked,
        inCheck: inCheck,
        moveToSan: moveToSan,
        getStatus: getStatus,
        positionKey: positionKey,
        insufficientMaterial: insufficientMaterial,
        squareName: squareName,
        squareToIndex: squareToIndex,
        idxToSquare: idxToSquare,
        chooseBotMove: chooseBotMove,
        evaluateWhite: evaluateWhite,
        perft: perft
    };
});
