'use strict';

// ============================================================================
//  ИГРОВОЙ ДВИЖОК
//  Чистые функции над сериализуемым состоянием. Движок не знает про DOM,
//  Firebase и таймеры: хост вызывает applyCommand(), получает новое состояние
//  и сохраняет его в облако. Клиенты видят только buildPublicState()/buildHand().
// ============================================================================

import {
    CUSTOM_MARKER,
    POOLS,
    FIELDS,
    REVEALABLE_FIELDS,
    AGE_CATEGORIES,
    HEALTH_CATEGORIES,
    PHOBIA_CATEGORIES,
    DEFAULT_GENERATION,
    RESOURCE_META,
    HEALTH_GOOD,
    HEALTH_MODERATE,
    HEALTH_SEVERE,
    HEALTH_NEUTRAL,
    HOBBY_EFFECTS,
    PHOBIA_MODERATE,
    PHOBIA_SEVERE,
    CHARACTER_POSITIVE,
    CHARACTER_NEGATIVE,
    CHARACTER_EXTRA_EFFECTS,
    ACTION_CARDS,
    CONDITION_CARDS
} from '../config.js';

import {
    SCENARIOS,
    getScenario,
    getScenarioPool,
    getScenarioTraitEffects
} from '../scenarios/index.js';

import { evaluateEnding } from './balance.js';

import {
    shuffle,
    randomItem,
    ensurePoolSize,
    clamp,
    toArray,
    toObject,
    safeJsonClone
} from '../utils.js';

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 15;
export const LOG_LIMIT = 120;
export const STATE_VERSION = 2;
export const MIN_AGE = 15;
export const MAX_AGE = 100;

export { getScenario, evaluateEnding };

const ROOM_ITEM_NAMES = new Set(
    SCENARIOS.flatMap(scenario =>
        scenario.rooms.flatMap(room => (room.inventory || []).map(item => item.name))
    )
);
const ROOM_ITEM_NAMES_LOWER = new Set(
    [...ROOM_ITEM_NAMES].map(name => String(name).trim().toLowerCase())
);

// ---------------------------------------------------------------------------
//  Справочники
// ---------------------------------------------------------------------------

export function getActionCard(id) {
    return ACTION_CARDS.find(c => c.id === id) || null;
}

export function getConditionCard(id) {
    return CONDITION_CARDS.find(c => c.id === id) || null;
}

export function displayValue(field, player) {
    const raw = player ? player[field.key] : undefined;
    if (raw === CUSTOM_MARKER) return '✏️ Придумай сам';
    if (raw == null || raw === '') return '—';
    if (field.key === 'age') return `${raw} лет`;
    return raw;
}

function traitGroupKeys(key) {
    if (key === 'luggage1' || key === 'luggage2') return ['luggage1', 'luggage2'];
    if (key === 'fact1' || key === 'fact2') return ['fact1', 'fact2'];
    return [key];
}

function isTraitValueTaken(state, uid, key, value) {
    const normalized = String(value == null ? '' : value).trim().toLowerCase();
    if (!normalized) return false;
    const keys = traitGroupKeys(key);

    return state.players.some(player =>
        keys.some(candidateKey => {
            if (player.uid === uid && candidateKey === key) return false;
            const raw = player[candidateKey];
            if (raw == null || raw === CUSTOM_MARKER || raw === '—') return false;
            return String(raw).trim().toLowerCase() === normalized;
        })
    );
}

// ---------------------------------------------------------------------------
//  Начальное состояние комнаты
// ---------------------------------------------------------------------------

export function createLobbyState({ code = '', hostUid = '' } = {}) {
    return {
        version: STATE_VERSION,
        code,
        hostUid,
        status: 'lobby',
        phase: 'lobby',
        scenarioId: null,
        settings: { survivors: 2 },
        players: [],
        round: 0,
        currentUid: null,
        voteRounds: [],
        voteQuotas: {},
        survivorsTarget: 2,
        votes: {},
        voteOrder: [],
        voteCursor: 0,
        voteQuotaTotal: 0,
        voteElimsRemaining: 0,
        voteStep: 1,
        isTiebreak: false,
        voteCandidates: null,
        deciderCandidates: null,
        currentVoterUid: null,
        voteTally: null,
        lastVoteOutcome: '',
        baseResources: {},
        baseStability: 0,
        discoveredRoomIds: [],
        openedRoomIds: [],
        roomAssignments: {},
        final: null,
        ending: null,
        log: [],
        logSeq: 0,
        processedCommands: [],
        createdAt: Date.now(),
        startedAt: null,
        updatedAt: Date.now()
    };
}

export function normalizeState(raw) {
    if (!raw || typeof raw !== 'object') return null;

    const state = Object.assign(
        createLobbyState({ code: raw.code || '', hostUid: raw.hostUid || '' }),
        raw
    );

    state.settings = toObject(raw.settings);
    state.players = toArray(raw.players).map(normalizePlayer);
    state.voteRounds = toArray(raw.voteRounds).map(Number).filter(n => n > 0);
    state.voteQuotas = toObject(raw.voteQuotas);
    state.votes = toObject(raw.votes);
    state.voteOrder = toArray(raw.voteOrder);
    state.voteCandidates = raw.voteCandidates ? toArray(raw.voteCandidates) : null;
    state.deciderCandidates = raw.deciderCandidates ? toArray(raw.deciderCandidates) : null;
    state.voteTally = raw.voteTally ? toArray(raw.voteTally) : null;
    state.baseResources = toObject(raw.baseResources);
    state.discoveredRoomIds = toArray(raw.discoveredRoomIds);
    state.openedRoomIds = toArray(raw.openedRoomIds);
    state.roomAssignments = toObject(raw.roomAssignments);
    state.log = toArray(raw.log).map(entry => ({
        id: Number(entry && entry.id) || 0,
        text: String((entry && entry.text) || ''),
        type: String((entry && entry.type) || 'info')
    }));
    state.processedCommands = toArray(raw.processedCommands).map(String).slice(-100);
    state.final = raw.final || null;
    state.ending = raw.ending || null;
    state.logSeq = Number(raw.logSeq) || 0;
    state.round = Number(raw.round) || 0;
    state.voteStep = Number(raw.voteStep) || 1;
    state.voteCursor = Number(raw.voteCursor) || 0;
    state.voteQuotaTotal = Number(raw.voteQuotaTotal) || 0;
    state.voteElimsRemaining = Number(raw.voteElimsRemaining) || 0;
    state.survivorsTarget = Number(raw.survivorsTarget) || 1;
    state.baseStability = Number(raw.baseStability) || 0;
    state.currentUid = raw.currentUid || null;
    state.currentVoterUid = raw.currentVoterUid || null;
    state.isTiebreak = !!raw.isTiebreak;
    state.createdAt = Number(raw.createdAt) || Date.now();
    state.startedAt = raw.startedAt || null;

    return state;
}

function normalizePlayer(raw) {
    const player = Object.assign({}, raw);
    player.uid = String(raw.uid || '');
    player.name = String(raw.name || 'Игрок');
    player.seat = Number(raw.seat) || 0;
    player.alive = raw.alive !== false;
    player.revealed = toObject(raw.revealed);
    player.bonusLuggage = toArray(raw.bonusLuggage);
    player.acted = !!raw.acted;
    player.actionCardUsed = !!raw.actionCardUsed;
    player.conditionCardTriggered = !!raw.conditionCardTriggered;
    player.actionCardId = raw.actionCardId || null;
    player.conditionCardId = raw.conditionCardId || null;
    return player;
}

// ---------------------------------------------------------------------------
//  Раздача карт
// ---------------------------------------------------------------------------

function roomUnlockFacts(room) {
    const unlock = room && room.unlock ? room.unlock : {};
    return [...new Set([
        ...(unlock.facts || []),
        ...(unlock.fact1 || []),
        ...(unlock.fact2 || [])
    ])];
}

// ---------------------------------------------------------------------------
//  Хранители комнат: один игрок — одна комната, одна комната — один игрок
// ---------------------------------------------------------------------------

export function gatedRooms(scenario) {
    if (!scenario) return [];
    return scenario.rooms.filter(room => room.locked || room.broken);
}

// Сильнейшее совпадение: профессия > навык > факт. Именно этот уровень
// используется и для приоритета распределения, и для подсказок хранителю.
export function roomQualificationLevel(room, player) {
    if (!room || !room.unlock || !player) return null;
    const unlock = room.unlock;
    if ((unlock.professions || []).includes(player.profession)) return 'profession';
    if ((unlock.skills || []).includes(player.skill)) return 'skill';
    const facts = roomUnlockFacts(room);
    if (facts.includes(player.fact1) || facts.includes(player.fact2)) return 'fact';
    return null;
}

const QUALIFICATION_RANK = { profession: 0, skill: 1, fact: 2 };

function compareScores(a, b) {
    for (let index = 0; index < a.length; index += 1) {
        if (a[index] !== b[index]) return a[index] - b[index];
    }
    return 0;
}

// Максимальное число комнат, которые можно закрыть разными игроками.
// Нужно только для этапа доукомплектования; финальное распределение
// выбирается функцией findBestKeeperMatching ниже.
function maximumCardinalityMatching(players, rooms) {
    const playerToRoom = new Map();

    const tryAssign = (roomIndex, seenPlayers) => {
        for (let playerIndex = 0; playerIndex < players.length; playerIndex += 1) {
            if (seenPlayers.has(playerIndex)) continue;
            if (!roomQualificationLevel(rooms[roomIndex], players[playerIndex])) continue;
            seenPlayers.add(playerIndex);
            if (!playerToRoom.has(playerIndex) || tryAssign(playerToRoom.get(playerIndex), seenPlayers)) {
                playerToRoom.set(playerIndex, roomIndex);
                return true;
            }
        }
        return false;
    };

    for (let roomIndex = 0; roomIndex < rooms.length; roomIndex += 1) {
        tryAssign(roomIndex, new Set());
    }

    const roomToPlayer = new Map();
    playerToRoom.forEach((roomIndex, playerIndex) => roomToPlayer.set(roomIndex, playerIndex));
    return { playerToRoom, roomToPlayer, size: roomToPlayer.size };
}

// Ищем полное распределение, лексикографически максимизируя:
// число комнат с хранителем-профессионалом, затем с навыком, затем с фактом.
// Внутри полного равенства вариант выбирается случайно (взвешенно по числу
// оптимальных продолжений), чтобы не давать преимущества порядку мест.
function findBestKeeperMatching(players, rooms) {
    const options = rooms.map(room => {
        const list = [];
        players.forEach((player, playerIndex) => {
            const level = roomQualificationLevel(room, player);
            if (level) list.push({ playerIndex, rank: QUALIFICATION_RANK[level] });
        });
        return list;
    });
    const memo = new Map();

    const solve = (roomIndex, usedMask) => {
        if (roomIndex >= rooms.length) return { score: [0, 0, 0], ways: 1 };
        const key = `${roomIndex}:${usedMask}`;
        if (memo.has(key)) return memo.get(key);

        let best = null;
        for (const option of options[roomIndex]) {
            const bit = 1 << option.playerIndex;
            if (usedMask & bit) continue;
            const rest = solve(roomIndex + 1, usedMask | bit);
            if (!rest) continue;
            const score = rest.score.slice();
            score[option.rank] += 1;
            if (!best || compareScores(score, best.score) > 0) {
                best = { score, ways: rest.ways };
            } else if (compareScores(score, best.score) === 0) {
                best.ways += rest.ways;
            }
        }
        memo.set(key, best);
        return best;
    };

    const best = solve(0, 0);
    if (!best) return null;

    const assignment = {};
    let usedMask = 0;
    for (let roomIndex = 0; roomIndex < rooms.length; roomIndex += 1) {
        const target = solve(roomIndex, usedMask);
        const choices = [];
        let totalWays = 0;
        for (const option of options[roomIndex]) {
            const bit = 1 << option.playerIndex;
            if (usedMask & bit) continue;
            const rest = solve(roomIndex + 1, usedMask | bit);
            if (!rest) continue;
            const score = rest.score.slice();
            score[option.rank] += 1;
            if (compareScores(score, target.score) !== 0) continue;
            choices.push({ option, ways: rest.ways });
            totalWays += rest.ways;
        }
        let roll = Math.random() * totalWays;
        let chosen = choices[choices.length - 1];
        for (const choice of choices) {
            roll -= choice.ways;
            if (roll < 0) {
                chosen = choice;
                break;
            }
        }
        assignment[rooms[roomIndex].id] = chosen.option.playerIndex;
        usedMask |= 1 << chosen.option.playerIndex;
    }

    return { assignment, score: best.score };
}

function fieldValues(player, type) {
    if (type === 'fact') return [player.fact1, player.fact2];
    return [player[type]];
}

function setFieldValue(player, type, slot, value) {
    if (type === 'fact') player[slot] = value;
    else player[type] = value;
}

// Гарантируем, что каждая закрытая/неисправная комната получит отдельного
// подходящего хранителя. Если естественного паросочетания нет, свободному
// (ещё не назначенному) игроку выдаётся подходящее значение:
// сначала факт, затем навык, затем профессия.
function ensureRoomKeepers(players, scenario) {
    const rooms = gatedRooms(scenario);
    if (rooms.length === 0) return {};
    if (rooms.length > players.length) {
        throw new Error('Закрытых комнат больше, чем игроков: невозможно назначить по одному хранителю на комнату.');
    }

    let guard = 0;
    while (guard++ < rooms.length * 4 + 8) {
        const matching = maximumCardinalityMatching(players, rooms);
        if (matching.size === rooms.length) break;

        const uncovered = rooms
            .map((_, roomIndex) => roomIndex)
            .filter(roomIndex => !matching.roomToPlayer.has(roomIndex));
        const unused = players
            .map((_, playerIndex) => playerIndex)
            .filter(playerIndex => !matching.playerToRoom.has(playerIndex));
        if (unused.length === 0) {
            throw new Error('Не удалось найти отдельного хранителя для каждой комнаты.');
        }

        let changed = false;
        for (const roomIndex of shuffle(uncovered)) {
            if (changed) break;
            const room = rooms[roomIndex];
            const unlock = room.unlock || {};
            const candidatesByType = {
                fact: roomUnlockFacts(room),
                skill: unlock.skills || [],
                profession: unlock.professions || []
            };

            for (const type of ['fact', 'skill', 'profession']) {
                if (changed) break;
                const usedValues = new Set(players.flatMap(player => fieldValues(player, type)));
                const available = shuffle(Array.from(new Set(candidatesByType[type] || []))
                    .filter(value => value && !usedValues.has(value)));
                if (available.length === 0) continue;

                for (const value of available) {
                    for (const playerIndex of shuffle(unused)) {
                        const player = players[playerIndex];
                        let slots;
                        if (type === 'fact') {
                            // Стараемся не затирать факт, который тоже открывает
                            // какую-нибудь комнату: сначала выбираем «свободный» слот.
                            const useful = new Set(rooms.flatMap(item => roomUnlockFacts(item)));
                            slots = (useful.has(player.fact1) && !useful.has(player.fact2))
                                ? ['fact2', 'fact1']
                                : ['fact1', 'fact2'];
                        } else {
                            slots = [type];
                        }

                        for (const slot of slots) {
                            const before = player[slot];
                            if (before === value) continue;
                            setFieldValue(player, type, slot, value);
                            const afterMatching = maximumCardinalityMatching(players, rooms);
                            if (afterMatching.size > matching.size) {
                                changed = true;
                                break;
                            }
                            player[slot] = before;
                        }
                        if (changed) break;
                    }
                    if (changed) break;
                }
            }
        }

        if (!changed) {
            throw new Error('Не удалось распределить хранителей между комнатами.');
        }
    }

    const best = findBestKeeperMatching(players, rooms);
    if (!best) throw new Error('Не удалось построить распределение хранителей.');

    const assignments = {};
    rooms.forEach(room => {
        assignments[room.id] = players[best.assignment[room.id]].uid;
    });
    return assignments;
}

// Публичная обёртка для тестов и инструментов: подбирает хранителей и
// возвращает карту { roomId: uid }.
export function assignRoomKeepers(players, scenario) {
    return ensureRoomKeepers(players, scenario);
}

function normalizeWeights(raw, count) {
    const source = Array.isArray(raw) ? raw : toArray(raw);
    const weights = Array.from({ length: count }, (_, index) => {
        const value = Number(source[index]);
        return Number.isFinite(value) && value > 0 ? value : 0;
    });
    return weights.every(weight => weight === 0) ? Array(count).fill(1) : weights;
}

export function normalizeGeneration(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    return {
        ageWeights: normalizeWeights(
            source.ageWeights || DEFAULT_GENERATION.ageWeights,
            AGE_CATEGORIES.length
        ),
        healthWeights: normalizeWeights(
            source.healthWeights || DEFAULT_GENERATION.healthWeights,
            HEALTH_CATEGORIES.length
        ),
        phobiaWeights: normalizeWeights(
            source.phobiaWeights || DEFAULT_GENERATION.phobiaWeights,
            PHOBIA_CATEGORIES.length
        ),
        orientationWeights: normalizeWeights(
            source.orientationWeights || DEFAULT_GENERATION.orientationWeights,
            POOLS.orientation.length
        )
    };
}

function weightedIndex(weights, indices) {
    if (!indices || indices.length === 0) return -1;
    const available = indices.filter(index => (weights[index] || 0) > 0);
    if (available.length === 0) return randomItem(indices);

    const total = available.reduce((sum, index) => sum + weights[index], 0);
    let roll = Math.random() * total;
    for (const index of available) {
        roll -= weights[index];
        if (roll < 0) return index;
    }
    return available[available.length - 1];
}

function generateUniqueAges(count, weights) {
    const categories = AGE_CATEGORIES.map((category, index) => ({
        index,
        values: Array.from(
            { length: category.max - category.min + 1 },
            (_, offset) => category.min + offset
        )
    }));
    const used = new Set();
    const ages = [];

    for (let n = 0; n < count; n++) {
        const available = categories.filter(category =>
            category.values.some(value => !used.has(value))
        );

        if (available.length === 0) {
            let fallback = 10;
            while (fallback <= 100 && used.has(fallback)) fallback++;
            used.add(fallback);
            ages.push(fallback);
            continue;
        }

        const category = categories[weightedIndex(weights, available.map(item => item.index))];
        const unused = category.values.filter(value => !used.has(value));
        const age = randomItem(unused);
        used.add(age);
        ages.push(age);
    }

    return ages;
}

function generateUniqueByCategory(count, weights, sourceCategories, fallback) {
    const categories = sourceCategories.map((category, index) => ({
        index,
        remaining: category.values.slice()
    }));
    const result = [];

    for (let n = 0; n < count; n++) {
        const available = categories.filter(category => category.remaining.length > 0);
        if (available.length === 0) {
            result.push(fallback);
            continue;
        }

        const category = categories[weightedIndex(weights, available.map(item => item.index))];
        const value = randomItem(category.remaining);
        category.remaining = category.remaining.filter(item => item !== value);
        result.push(value);
    }

    return result;
}

function generateUniqueHealth(count, weights) {
    return generateUniqueByCategory(count, weights, HEALTH_CATEGORIES, 'Идеальное здоровье');
}

function generateUniquePhobias(count, weights) {
    return generateUniqueByCategory(count, weights, PHOBIA_CATEGORIES, 'Нет фобий');
}

function generateOrientations(count, weights) {
    const indices = POOLS.orientation.map((_, index) => index);
    return Array.from(
        { length: count },
        () => POOLS.orientation[weightedIndex(weights, indices)]
    );
}

function assignUniqueField(players, key, pool) {
    const field = FIELDS.find(item => item.key === key) || {};
    const customChance = field.customChance || 0;
    const customPlayers = [];
    const normalPlayers = [];

    players.forEach((player, index) => {
        if (customChance > 0 && Math.random() < customChance) customPlayers.push(index);
        else normalPlayers.push(index);
    });

    // Не больше одного «Придумай сам» на характеристику: иначе два игрока
    // визуально получают одинаковый маркер, а уникальность проверяется только
    // после ввода значения.
    if (customPlayers.length > 1) {
        const keep = randomItem(customPlayers);
        customPlayers.forEach(playerIndex => {
            if (playerIndex !== keep) normalPlayers.push(playerIndex);
        });
        customPlayers.length = 0;
        customPlayers.push(keep);
    }

    const candidates = shuffle(
        ensurePoolSize(Array.from(new Set(pool)), normalPlayers.length, 'Вариант')
    );
    normalPlayers.forEach((playerIndex, valueIndex) => {
        players[playerIndex][key] = candidates[valueIndex];
    });
    customPlayers.forEach(playerIndex => {
        players[playerIndex][key] = CUSTOM_MARKER;
    });
}

// Для багажа и фактов уникальность держится не только между игроками, но и
// между двумя слотами одного игрока.
function assignSharedSlots(players, keys, pool) {
    const slots = [];

    players.forEach((player, playerIndex) => {
        keys.forEach(key => {
            const field = FIELDS.find(item => item.key === key) || {};
            const customChance = field.customChance || 0;
            slots.push({
                playerIndex,
                key,
                custom: customChance > 0 && Math.random() < customChance
            });
        });
    });

    const normalSlots = slots.filter(slot => !slot.custom);
    const customSlots = slots.filter(slot => slot.custom);
    if (customSlots.length > 1) {
        const keep = randomItem(customSlots);
        customSlots.forEach(slot => {
            if (slot !== keep) {
                slot.custom = false;
                normalSlots.push(slot);
            }
        });
    }

    const candidates = shuffle(
        ensurePoolSize(Array.from(new Set(pool)), normalSlots.length, 'Вариант')
    );
    normalSlots.forEach((slot, index) => {
        players[slot.playerIndex][slot.key] = candidates[index];
    });
    slots.filter(slot => slot.custom).forEach(slot => {
        players[slot.playerIndex][slot.key] = CUSTOM_MARKER;
    });
}

function luggageCandidatePool(scenario) {
    return Array.from(new Set(getScenarioPool(scenario, 'luggage')))
        .filter(item => !ROOM_ITEM_NAMES.has(item));
}

function generatePlayers(entries, scenario, generation) {
    const players = entries.map((entry, index) => ({
        uid: entry.uid,
        name: entry.name,
        seat: index,
        alive: true,
        acted: false,
        revealed: { profession: true, sex: true },
        bonusLuggage: [],
        actionCardId: null,
        actionCardUsed: false,
        conditionCardId: null,
        conditionCardTriggered: false
    }));

    const ages = generateUniqueAges(players.length, generation.ageWeights);
    const health = generateUniqueHealth(players.length, generation.healthWeights);
    const phobias = generateUniquePhobias(players.length, generation.phobiaWeights);
    const orientations = generateOrientations(players.length, generation.orientationWeights);

    players.forEach((player, index) => {
        player.age = ages[index];
        player.health = health[index];
        player.phobia = phobias[index];
        player.orientation = orientations[index];
        player.sex = randomItem(POOLS.sex);
    });

    assignUniqueField(players, 'profession', getScenarioPool(scenario, 'profession'));
    assignUniqueField(players, 'hobby', POOLS.hobby);
    assignUniqueField(players, 'skill', getScenarioPool(scenario, 'skill'));
    assignUniqueField(players, 'character', POOLS.character);
    assignSharedSlots(players, ['luggage1', 'luggage2'], luggageCandidatePool(scenario));
    assignSharedSlots(players, ['fact1', 'fact2'], getScenarioPool(scenario, 'fact'));

    let roomAssignments = {};
    try {
        roomAssignments = ensureRoomKeepers(players, scenario);
    } catch (error) {
        throw new Error(`Не удалось назначить хранителей комнат: ${error.message}`);
    }

    const actionDeck = shuffle(ACTION_CARDS);
    const conditionDeck = shuffle(CONDITION_CARDS);
    players.forEach((player, index) => {
        player.actionCardId = actionDeck[index % actionDeck.length].id;
        player.conditionCardId = conditionDeck[index % conditionDeck.length].id;
    });

    return { players, roomAssignments };
}

// ---------------------------------------------------------------------------
//  Голосование: план и подсчёт
// ---------------------------------------------------------------------------

function computeVoteRounds(totalPlayers, survivorsWanted) {
    const eliminationsNeeded = Math.max(0, totalPlayers - survivorsWanted);
    if (eliminationsNeeded === 0) return [];

    const maxRounds = REVEALABLE_FIELDS.length;
    if (eliminationsNeeded >= maxRounds) {
        const result = [];
        for (let r = 1; r <= maxRounds; r++) result.push(r);
        return result;
    }
    const startRound = Math.max(1, maxRounds - eliminationsNeeded + 1);
    const result = [];
    for (let r = startRound; r <= maxRounds; r++) result.push(r);
    return result;
}

export function computeVotePlan(totalPlayers, survivorsWanted) {
    const needed = Math.max(0, totalPlayers - survivorsWanted);
    if (needed === 0) return { rounds: [], quotas: {} };

    const maxRounds = REVEALABLE_FIELDS.length;
    if (needed > maxRounds) {
        const rounds = [];
        const quotas = {};
        for (let r = 1; r <= maxRounds; r++) rounds.push(r);
        const base = Math.floor(needed / maxRounds);
        const extra = needed % maxRounds;
        rounds.forEach((r, index) => {
            quotas[r] = base + (index < extra ? 1 : 0);
        });
        return { rounds, quotas };
    }

    const rounds = computeVoteRounds(totalPlayers, survivorsWanted);
    const quotas = {};
    rounds.forEach(r => { quotas[r] = 1; });
    return { rounds, quotas };
}

// Ручной план: хост сам указывает, после каких раундов голосовать и сколько
// игроков изгонять на каждом голосовании.
export function parseManualVotePlan(roundsInput, quotasInput, totalPlayers, survivorsWanted) {
    const needed = Math.max(0, totalPlayers - survivorsWanted);
    const maxRound = REVEALABLE_FIELDS.length;
    const maxPerVote = Math.max(1, totalPlayers - survivorsWanted);

    const rawRounds = Array.isArray(roundsInput)
        ? roundsInput
        : typeof roundsInput === 'string'
            ? roundsInput.split(',')
            : toArray(roundsInput);

    const rounds = [...new Set(
        rawRounds
            .map(value => parseInt(value, 10))
            .filter(value => Number.isFinite(value) && value >= 1 && value <= maxRound)
    )].sort((a, b) => a - b);

    if (rounds.length === 0) {
        return { ok: false, error: `Укажите хотя бы один раунд голосования (1–${maxRound}).` };
    }

    const quotas = {};
    rounds.forEach(round => {
        let value = parseInt(quotasInput && quotasInput[round], 10);
        if (!Number.isFinite(value) || value < 1) value = 1;
        quotas[round] = Math.min(maxPerVote, value);
    });

    const planned = rounds.reduce((sum, round) => sum + quotas[round], 0);
    if (planned < needed) {
        return {
            ok: false,
            error: `План изгоняет ${planned} игрок(ов), а для ${survivorsWanted} выживших нужно ${needed}. Увеличьте число изгнаний.`
        };
    }

    return { ok: true, plan: { rounds, quotas } };
}

// ---------------------------------------------------------------------------
//  Логи
// ---------------------------------------------------------------------------

export function addLog(state, text, type = 'info') {
    state.logSeq = (Number(state.logSeq) || 0) + 1;
    state.log.push({ id: state.logSeq, text: String(text), type });
    if (state.log.length > LOG_LIMIT) {
        state.log.splice(0, state.log.length - LOG_LIMIT);
    }
}

// ---------------------------------------------------------------------------
//  Бункер и комнаты
// ---------------------------------------------------------------------------

export function isRoomDiscovered(state, room) {
    return !room.discoverRound || state.discoveredRoomIds.includes(room.id);
}

export function canPlayerOpenRoom(room, player) {
    return roomQualificationLevel(room, player) !== null;
}

function roomAbilityMatches(room, player) {
    const unlock = room.unlock || {};
    const facts = roomUnlockFacts(room);
    const matches = [];

    if ((unlock.professions || []).includes(player.profession)) {
        matches.push({ field: 'profession', label: 'Профессия', value: player.profession });
    }
    if ((unlock.skills || []).includes(player.skill)) {
        matches.push({ field: 'skill', label: 'Навык', value: player.skill });
    }
    if (facts.includes(player.fact1)) {
        matches.push({ field: 'fact1', label: 'Факт 1', value: player.fact1 });
    }
    if (facts.includes(player.fact2) && player.fact2 !== player.fact1) {
        matches.push({ field: 'fact2', label: 'Факт 2', value: player.fact2 });
    }

    return matches;
}

export function isRoomOpenAtEnd(state, room) {
    if (!isRoomDiscovered(state, room)) return false;
    if (!room.locked && !room.broken) return true;
    // После назначения право открыть комнату принадлежит только её хранителю.
    // Назначение не пересчитывается после обменов и перемешиваний характеристик.
    const keeperUid = state.roomAssignments && state.roomAssignments[room.id];
    if (!keeperUid) return false;
    const keeper = state.players.find(player => player.uid === keeperUid);
    return !!(keeper && keeper.alive);
}

export function roomKeeperUid(state, room) {
    return (state.roomAssignments && state.roomAssignments[room.id]) || null;
}

function roomGameStatus(state, room) {
    if (!isRoomDiscovered(state, room)) return 'hidden';
    if (!room.locked && !room.broken) return 'open';
    return room.broken ? 'broken' : 'locked';
}

function checkRoomEvents(state) {
    const scenario = getScenario(state.scenarioId);
    if (!scenario) return;

    scenario.rooms.forEach(room => {
        if (isRoomDiscovered(state, room)) return;
        if (!room.discoverRound || state.round < room.discoverRound) return;

        state.discoveredRoomIds.push(room.id);
        let notification = `🔍 Новое помещение: «${room.name}». ${room.desc}`;
        if (room.locked || room.broken) {
            notification += ` Дверь ${room.broken ? 'неисправна' : 'заперта'}, но у комнаты есть личный хранитель.`;
        }
        addLog(state, notification, 'room');
    });
}

// ---------------------------------------------------------------------------
//  Старт игры
// ---------------------------------------------------------------------------

function membersToArray(members) {
    if (Array.isArray(members)) {
        return members
            .filter(m => m && m.uid)
            .map(m => ({ uid: String(m.uid), name: m.name, joinedAt: Number(m.joinedAt) || 0 }));
    }
    return Object.entries(members || {})
        .map(([uid, member]) => ({
            uid,
            name: member && member.name,
            joinedAt: Number(member && member.joinedAt) || 0
        }));
}

export function startGame(state, members, settings = {}) {
    if (state.status !== 'lobby') return { ok: false, error: 'Игра уже началась.' };

    const list = membersToArray(members).sort((a, b) => {
        if (a.joinedAt !== b.joinedAt) return a.joinedAt - b.joinedAt;
        return a.uid.localeCompare(b.uid);
    });

    if (list.length < MIN_PLAYERS) {
        return { ok: false, error: `Нужно минимум ${MIN_PLAYERS} игрока. Сейчас в комнате: ${list.length}.` };
    }
    if (list.length > MAX_PLAYERS) {
        return { ok: false, error: `Максимум ${MAX_PLAYERS} игроков.` };
    }

    const used = new Set();
    const entries = list.map((member, index) => {
        let base = String(member.name || '').replace(/\s+/g, ' ').trim() || `Игрок ${index + 1}`;
        base = base.slice(0, 20);
        let name = base;
        let suffix = 2;
        while (used.has(name)) name = `${base} (${suffix++})`;
        used.add(name);
        return { uid: member.uid, name };
    });

    let scenario = null;
    if (settings.scenarioId && settings.scenarioId !== 'random') {
        scenario = getScenario(settings.scenarioId);
    }
    if (!scenario) scenario = randomItem(SCENARIOS);

    const survivorsTarget = clamp(
        parseInt(settings.survivors, 10) || 2,
        1,
        entries.length - 1
    );

    const lockedOrBroken = gatedRooms(scenario);
    if (lockedOrBroken.length > entries.length) {
        return {
            ok: false,
            error: `В сценарии «${scenario.title}» ${lockedOrBroken.length} закрытых комнат(ы), а игроков ${entries.length}. Нужно не меньше игроков, чем закрытых комнат.`
        };
    }

    const voteMode = settings.voteMode === 'manual' ? 'manual' : 'auto';
    let plan;
    if (voteMode === 'manual') {
        const manual = parseManualVotePlan(
            settings.voteRounds,
            settings.voteQuotas,
            entries.length,
            survivorsTarget
        );
        if (!manual.ok) return manual;
        plan = manual.plan;
    } else {
        plan = computeVotePlan(entries.length, survivorsTarget);
    }

    const generation = normalizeGeneration(settings.generation);

    state.status = 'playing';
    state.phase = 'story';
    state.scenarioId = scenario.id;
    state.settings = {
        survivors: survivorsTarget,
        maxPlayers: MAX_PLAYERS,
        voteMode,
        generation
    };
    state.survivorsTarget = survivorsTarget;
    let generated;
    try {
        generated = generatePlayers(entries, scenario, generation);
    } catch (error) {
        return { ok: false, error: error.message };
    }
    state.players = generated.players;
    state.roomAssignments = generated.roomAssignments;
    state.round = 1;
    state.currentUid = null;
    state.currentVoterUid = null;
    state.votes = {};
    state.voteOrder = [];
    state.voteCursor = 0;
    state.voteCandidates = null;
    state.deciderCandidates = null;
    state.isTiebreak = false;
    state.voteStep = 1;
    state.voteQuotaTotal = 0;
    state.voteElimsRemaining = 0;
    state.voteTally = null;
    state.lastVoteOutcome = '';
    state.voteRounds = plan.rounds;
    state.voteQuotas = plan.quotas;
    state.baseResources = Object.assign({}, scenario.startResources || {});
    state.baseStability = 0;
    state.discoveredRoomIds = [];
    state.openedRoomIds = [];
    state.final = null;
    state.ending = null;
    state.log = [];
    state.logSeq = 0;
    state.startedAt = Date.now();
    state.updatedAt = Date.now();

    state.players.forEach(p => {
        p.bonusLuggage = [];
        p.actionCardUsed = false;
        p.conditionCardTriggered = false;
        p.acted = false;
    });

    checkRoomEvents(state);

    const planText = state.voteRounds.length
        ? state.voteRounds.map(r => `после раунда ${r} — изгнать ${state.voteQuotas[r]}`).join('; ')
        : 'голосований нет';

    addLog(state, `=== ${scenario.title} ===`, 'title');
    addLog(state, scenario.apocalypse, 'scenario');
    addLog(state, scenario.bunkerDesc, 'scenario');
    addLog(state, `Размеры бункера: ${scenario.bunkerSize}`, 'scenario');
    addLog(state, `=== Игра началась! Игроков: ${entries.length} ===`, 'title');
    addLog(state, `Должно выжить: ${survivorsTarget}.`, 'info');
    addLog(state, 'Профессии всех игроков открыты с начала игры.', 'info');
    addLog(state, `🔑 Запертые и неисправные комнаты закреплены за хранителями (${Object.keys(state.roomAssignments).length}). Личность хранителя знает только он сам.`, 'info');
    addLog(state, `Голосования: ${planText}.`, 'info');
    addLog(state, 'Раунд 1: каждый игрок раскрывает одну характеристику на свой выбор.', 'info');

    return { ok: true, state };
}

// ---------------------------------------------------------------------------
//  Раскрытие характеристик
// ---------------------------------------------------------------------------

function hasUnrevealed(player) {
    return REVEALABLE_FIELDS.some(field => !player.revealed[field.key]);
}

function startRevealTurn(state) {
    if (state.status !== 'playing') return;
    const alive = state.players.filter(p => p.alive);
    if (alive.length <= state.survivorsTarget) {
        endGame(state);
        return;
    }

    alive.forEach(p => {
        if (!hasUnrevealed(p)) p.acted = true;
    });

    const next = state.players.find(p => p.alive && !p.acted);
    if (!next) {
        finishRevealPhase(state);
        return;
    }

    state.phase = 'reveal';
    state.currentUid = next.uid;
}

function finishRevealPhase(state) {
    state.currentUid = null;
    if (state.players.filter(p => p.alive).length <= state.survivorsTarget) {
        endGame(state);
        return;
    }
    if (state.voteRounds.includes(state.round)) startVoteRound(state);
    else nextRound(state);
}

export function beginPlay(state) {
    if (state.status !== 'playing') return { ok: false, error: 'Игра не запущена.' };
    if (state.phase !== 'story') return { ok: false, error: 'Игра уже идёт.' };

    state.phase = 'reveal';
    state.round = 1;
    state.players.forEach(p => { p.acted = !p.alive; });
    startRevealTurn(state);
    return { ok: true, state };
}

export function revealTrait(state, uid, key, customValue) {
    if (state.phase !== 'reveal') return { ok: false, error: 'Сейчас нельзя раскрывать характеристики.' };
    if (state.currentUid !== uid) return { ok: false, error: 'Сейчас ход другого игрока.' };

    const player = state.players.find(p => p.uid === uid);
    if (!player || !player.alive) return { ok: false, error: 'Игрок не найден.' };

    const field = REVEALABLE_FIELDS.find(f => f.key === key);
    if (!field) return { ok: false, error: 'Неизвестная характеристика.' };
    if (player.revealed[key]) return { ok: false, error: 'Эта характеристика уже раскрыта.' };

    if (player[key] === CUSTOM_MARKER) {
        const value = String(customValue == null ? '' : customValue).replace(/\s+/g, ' ').trim();
        if (!value) return { ok: false, error: 'Введите своё значение характеристики.' };
        if (value.length > 60) return { ok: false, error: 'Слишком длинное значение (максимум 60 символов).' };
        if (isTraitValueTaken(state, uid, key, value)) {
            return { ok: false, error: 'Такое значение уже есть у другого игрока. Все характеристики, кроме пола и ориентации, должны быть уникальны.' };
        }
        if ((key === 'luggage1' || key === 'luggage2') && ROOM_ITEM_NAMES_LOWER.has(value.toLowerCase())) {
            return { ok: false, error: 'Этот предмет уже есть в инвентаре комнат бункера. Придумайте другой багаж.' };
        }
        player[key] = field.key === 'age' && /^\d{1,3}$/.test(value) ? Number(value) : value;
    }

    player.revealed[key] = true;
    player.acted = true;

    addLog(state, `${player.name} раскрывает ${field.label}: ${displayValue(field, player)}.`, 'reveal');
    advanceAfterActor(state, uid);
    return { ok: true, state };
}

function advanceAfterActor(state, uid) {
    const index = state.players.findIndex(p => p.uid === uid);
    for (let step = 1; step <= state.players.length; step++) {
        const candidate = state.players[(index + step) % state.players.length];
        if (candidate.alive && !candidate.acted && hasUnrevealed(candidate)) {
            state.currentUid = candidate.uid;
            return;
        }
    }
    finishRevealPhase(state);
}

// Хост может пропустить ход игрока, который отключился и не отвечает.
// Пропуск не раскрывает характеристики и не добавляет голос.
export function skipCurrentActor(state) {
    if (state.phase === 'reveal') {
        const player = state.players.find(p => p.uid === state.currentUid);
        if (!player) return { ok: false, error: 'Нет активного игрока.' };
        player.acted = true;
        addLog(state, `${player.name} пропускает ход (нет ответа).`, 'reveal');
        advanceAfterActor(state, player.uid);
        return { ok: true, state };
    }

    if (state.phase === 'vote') {
        const voter = state.players.find(p => p.uid === state.currentVoterUid);
        if (!voter) return { ok: false, error: 'Нет активного голосующего.' };
        addLog(state, `${voter.name} пропускает голосование (нет ответа).`, 'vote');
        state.voteCursor += 1;
        if (state.voteCursor >= state.voteOrder.length) completeVote(state);
        else state.currentVoterUid = state.voteOrder[state.voteCursor];
        return { ok: true, state };
    }

    return { ok: false, error: 'Пропуск доступен только в фазе раскрытия или голосования.' };
}

function nextRound(state) {
    if (state.status !== 'playing') return;
    if (state.players.filter(p => p.alive).length <= state.survivorsTarget) {
        endGame(state);
        return;
    }

    state.round += 1;
    if (state.round > REVEALABLE_FIELDS.length + 1) {
        endGame(state);
        return;
    }

    state.phase = 'reveal';
    state.players.forEach(p => { p.acted = !p.alive; });
    state.currentUid = null;
    checkRoomEvents(state);
    addLog(state, `--- Раунд ${state.round}: каждый раскрывает ещё одну характеристику ---`, 'round');
    startRevealTurn(state);
}

// ---------------------------------------------------------------------------
//  Голосование
// ---------------------------------------------------------------------------

function startVoteRound(state) {
    const alive = state.players.filter(p => p.alive);
    if (alive.length <= state.survivorsTarget) {
        endGame(state);
        return;
    }

    const rawQuota = parseInt(state.voteQuotas[state.round], 10);
    const planned = Number.isFinite(rawQuota) ? Math.max(0, rawQuota) : 1;
    state.voteQuotaTotal = Math.max(0, Math.min(planned, alive.length - state.survivorsTarget));
    state.voteElimsRemaining = state.voteQuotaTotal;
    state.voteStep = 1;
    state.lastVoteOutcome = '';

    if (state.voteQuotaTotal <= 0) {
        state.phase = 'reveal';
        nextRound(state);
        return;
    }

    addLog(state, `--- Раунд ${state.round}: голосование. Нужно изгнать: ${state.voteQuotaTotal} ---`, 'vote');
    startVote(state, null);
}

function startVote(state, candidates) {
    if (state.players.filter(p => p.alive).length <= state.survivorsTarget) {
        endGame(state);
        return;
    }

    state.phase = 'vote';
    state.votes = {};
    state.voteCandidates = candidates ? candidates.slice() : null;
    state.deciderCandidates = null;
    state.isTiebreak = !!(candidates && candidates.length);
    state.voteOrder = state.players.filter(p => p.alive).map(p => p.uid);
    state.voteCursor = 0;
    state.voteTally = null;

    if (state.isTiebreak) {
        const names = candidates.map(uid => (state.players.find(p => p.uid === uid) || {}).name).filter(Boolean);
        addLog(state, `--- Раунд ${state.round}: переголосование среди лидеров (${names.join(', ')}) ---`, 'vote');
    } else {
        addLog(state, `--- Раунд ${state.round}: анонимное голосование ${state.voteStep} из ${state.voteQuotaTotal} ---`, 'vote');
    }

    state.currentVoterUid = state.voteOrder[0] || null;
    if (!state.currentVoterUid) completeVote(state);
}

export function castVote(state, uid, targetUid) {
    if (state.phase !== 'vote') return { ok: false, error: 'Сейчас нет голосования.' };
    if (state.currentVoterUid !== uid) return { ok: false, error: 'Сейчас голосует другой игрок.' };

    const voter = state.players.find(p => p.uid === uid);
    const target = state.players.find(p => p.uid === targetUid);
    if (!voter || !voter.alive) return { ok: false, error: 'Игрок не найден.' };
    if (!target || !target.alive) return { ok: false, error: 'Нельзя голосовать против выбывшего.' };
    if (target.uid === voter.uid) return { ok: false, error: 'Нельзя голосовать против себя.' };
    if (state.voteCandidates && !state.voteCandidates.includes(target.uid)) {
        return { ok: false, error: 'При переголосовании можно выбрать только лидеров.' };
    }

    state.votes[targetUid] = (Number(state.votes[targetUid]) || 0) + 1;
    addLog(state, `${voter.name} проголосовал(а) анонимно.`, 'vote');

    state.voteCursor += 1;
    if (state.voteCursor >= state.voteOrder.length) {
        completeVote(state);
    } else {
        state.currentVoterUid = state.voteOrder[state.voteCursor];
    }
    return { ok: true, state };
}

function completeVote(state) {
    state.phase = 'vote-result';
    state.currentVoterUid = null;

    const tally = [];
    Object.keys(state.votes || {}).forEach(targetUid => {
        const player = state.players.find(p => p.uid === targetUid);
        if (!player) return;
        tally.push({ uid: targetUid, name: player.name, count: Number(state.votes[targetUid]) || 0 });
    });
    tally.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    state.voteTally = tally;
    addLog(state, 'Голосование завершено. Результаты показаны на экране.', 'vote');
}

export function castDeciderVote(state, uid, targetUid) {
    if (state.phase !== 'decider') return { ok: false, error: 'Сейчас нет решающего голоса.' };

    const player = state.players.find(p => p.uid === uid);
    if (!player || player.alive) return { ok: false, error: 'Решающий голос отдают только выбывшие игроки.' };
    if (!state.deciderCandidates || !state.deciderCandidates.includes(targetUid)) {
        return { ok: false, error: 'Можно выбрать только одного из лидеров.' };
    }

    const target = state.players.find(p => p.uid === targetUid);
    if (!target) return { ok: false, error: 'Кандидат не найден.' };

    state.votes[targetUid] = (Number(state.votes[targetUid]) || 0) + 1;
    addLog(state, `🗳️ Выбывшие игроки отдали общий решающий голос за ${target.name}.`, 'vote');
    completeVote(state);
    return { ok: true, state };
}

export function resolveVoteResults(state) {
    if (state.phase !== 'vote-result') return { ok: false, error: 'Сейчас нет результатов голосования.' };

    let max = 0;
    let candidates = [];
    Object.keys(state.votes || {}).forEach(targetUid => {
        const count = Number(state.votes[targetUid]) || 0;
        if (count > max) {
            max = count;
            candidates = [targetUid];
        } else if (count === max) {
            candidates.push(targetUid);
        }
    });

    if (candidates.length === 0) {
        addLog(state, 'Никто не голосовал. Пропуск.', 'vote');
        afterVoteStep(state);
        return { ok: true, state };
    }

    if (candidates.length > 1 && candidates.length === state.voteElimsRemaining) {
        const names = candidates.map(uid => (state.players.find(p => p.uid === uid) || {}).name).filter(Boolean);
        addLog(state, `⚖️ Голоса разделились ровно между ${candidates.length} лидерами: ${names.join(', ')}. Изгоняем всех сразу.`, 'vote');
        eliminateSeveral(state, candidates);
        return { ok: true, state };
    }

    if (candidates.length === 1) {
        eliminate(state, candidates[0]);
        return { ok: true, state };
    }

    const eliminatedPlayers = state.players.filter(p => !p.alive);
    const names = candidates.map(uid => (state.players.find(p => p.uid === uid) || {}).name).filter(Boolean);

    if (eliminatedPlayers.length > 0) {
        addLog(state, `⚖️ Равенство голосов среди: ${names.join(', ')}. Решающий голос отдают выбывшие игроки.`, 'vote');
        state.phase = 'decider';
        state.deciderCandidates = candidates.slice();
        state.currentVoterUid = null;
    } else {
        addLog(state, `⚖️ Равенство голосов среди: ${names.join(', ')}. Переголосование только среди них.`, 'vote');
        startVote(state, candidates);
    }

    return { ok: true, state };
}

function shiftAgesUniquely(players, delta) {
    const used = new Set();
    const order = shuffle(players);

    order.forEach(player => {
        const current = Number(player.age);
        // Возраст при изменении картой не может опуститься ниже 15 лет:
        // например, 20 − 10 = 15, а не 10.
        const base = clamp(Number.isFinite(current) ? current + delta : 50 + delta, MIN_AGE, MAX_AGE);
        let candidate = base;
        let offset = 1;

        // Сохраняем уникальность возрастов, даже если сдвиг создаёт коллизию.
        while (used.has(candidate) && offset <= 200) {
            const up = clamp(base + offset, MIN_AGE, MAX_AGE);
            const down = clamp(base - offset, MIN_AGE, MAX_AGE);
            if (!used.has(up)) {
                candidate = up;
                break;
            }
            if (!used.has(down)) {
                candidate = down;
                break;
            }
            offset += 1;
        }

        player.age = candidate;
        used.add(candidate);
    });
}

function shuffleRevealedField(state, fieldKey) {
    const participants = state.players.filter(player => {
        const isPublic = !!player.revealed[fieldKey] || !player.alive;
        const value = player[fieldKey];
        return isPublic && value !== CUSTOM_MARKER && value != null && value !== '—';
    });

    if (participants.length < 2) return { count: participants.length };

    const values = shuffle(participants.map(player => player[fieldKey]));
    participants.forEach((player, index) => {
        player[fieldKey] = values[index];
        player.revealed[fieldKey] = true;
    });

    return { count: participants.length };
}

function applyImmediateCondition(state, player) {
    const card = getConditionCard(player.conditionCardId);
    if (!card || card.trigger !== 'immediate' || player.conditionCardTriggered) return;

    player.conditionCardTriggered = true;

    if (card.effect.ageShift) {
        const shift = Number(card.effect.ageShift) || 0;
        shiftAgesUniquely(state.players, shift);
        addLog(
            state,
            `🎴 «${card.name}»: ${player.name} изгнан(а), возраст всех игроков ${shift > 0 ? 'увеличился' : 'уменьшился'} на ${Math.abs(shift)} лет.${shift < 0 ? ` Возраст не может стать ниже ${MIN_AGE} лет.` : ''}`,
            'condition'
        );
    }

    if (card.effect.shuffleRevealed) {
        const field = FIELDS.find(item => item.key === card.effect.shuffleRevealed);
        const result = shuffleRevealedField(state, card.effect.shuffleRevealed);
        if (field) {
            addLog(
                state,
                result.count >= 2
                    ? `🎴 «${card.name}»: открытые характеристики «${field.label}» перемешаны между игроками.`
                    : `🎴 «${card.name}»: для перемешивания не хватило открытых характеристик «${field.label}».`,
                'condition'
            );
        }
    }
}

function markEliminated(state, uid, options = {}) {
    const player = state.players.find(p => p.uid === uid);
    if (!player || !player.alive) return;
    player.alive = false;
    player.acted = true;
    if (options.hostExpelled) {
        addLog(state, `👑 Хост досрочно изгнал(а) ${player.name} из убежища. Изгнание засчитано в ближайшее голосование.`, 'elimination');
    } else {
        addLog(state, `❌ ${player.name} изгнан(а) из убежища.`, 'elimination');
    }
    const scenario = getScenario(state.scenarioId);
    const lostRoom = gatedRooms(scenario).find(room => state.roomAssignments && state.roomAssignments[room.id] === uid);
    if (lostRoom) {
        addLog(state, `🔑 Вместе с ${player.name} ушёл личный допуск в комнату «${lostRoom.name}». Она останется закрытой навсегда: замены хранителю нет.`, 'room');
    }
    applyImmediateCondition(state, player);
}

function eliminate(state, uid) {
    const player = state.players.find(p => p.uid === uid);
    if (!player) return;
    markEliminated(state, uid);
    state.voteElimsRemaining = Math.max(0, state.voteElimsRemaining - 1);
    state.lastVoteOutcome = `На предыдущем голосовании изгнан(а): ${player.name}.`;
    afterEliminationStep(state);
}

function eliminateSeveral(state, uids) {
    const names = [];
    uids.forEach(uid => {
        const player = state.players.find(p => p.uid === uid);
        if (!player) return;
        markEliminated(state, uid);
        names.push(player.name);
    });
    state.voteElimsRemaining = Math.max(0, state.voteElimsRemaining - names.length);
    state.lastVoteOutcome = `На предыдущем голосовании изгнаны: ${names.join(', ')}.`;
    afterEliminationStep(state);
}

function afterEliminationStep(state) {
    const aliveCount = state.players.filter(p => p.alive).length;
    if (aliveCount <= state.survivorsTarget) {
        endGame(state);
        return;
    }

    if (state.voteElimsRemaining > 0) {
        state.voteStep += 1;
        addLog(state, `🗳️ Нужно изгнать ещё ${state.voteElimsRemaining}. Запускается голосование ${state.voteStep} из ${state.voteQuotaTotal}.`, 'vote');
        startVote(state, null);
        return;
    }

    afterVoteStep(state);
}

function afterVoteStep(state) {
    nextRound(state);
}

function resetActiveBallot(state) {
    state.votes = {};
    state.voteTally = null;
    state.voteCandidates = null;
    state.deciderCandidates = null;
    state.isTiebreak = false;
    state.currentVoterUid = null;
    state.lastVoteOutcome = '';
}

// Хост может досрочно изгнать любого живого игрока в любой игровой фазе.
// Такое изгнание заменяет одно из ближайших голосований, чтобы итоговое
// число выживших не сломалось. Если голосование уже идёт, текущий бюллетень
// перезапускается без изгнанного игрока и с уменьшенной квотой.
export function hostExpel(state, targetUid) {
    if (state.status !== 'playing' || state.phase === 'ended') {
        return { ok: false, error: 'Сейчас нельзя изгонять игроков.' };
    }
    const target = state.players.find(player => player.uid === targetUid);
    if (!target) return { ok: false, error: 'Игрок не найден.' };
    if (!target.alive) return { ok: false, error: 'Этот игрок уже изгнан.' };

    const aliveBefore = state.players.filter(player => player.alive).length;
    if (aliveBefore <= state.survivorsTarget) {
        return { ok: false, error: 'В бункере уже осталось нужное число выживших.' };
    }

    const votingPhase = ['vote', 'vote-result', 'decider'].includes(state.phase);
    let consumedFromActiveVote = false;

    if (votingPhase && state.voteElimsRemaining > 0) {
        state.voteElimsRemaining -= 1;
        state.voteQuotaTotal = Math.max(0, state.voteQuotaTotal - 1);
        state.voteQuotas[state.round] = state.voteQuotaTotal;
        consumedFromActiveVote = true;
    } else {
        const upcoming = state.voteRounds
            .filter(round => round >= state.round)
            .sort((a, b) => a - b)[0];
        if (upcoming != null) {
            const nextQuota = Math.max(0, (parseInt(state.voteQuotas[upcoming], 10) || 0) - 1);
            state.voteQuotas[upcoming] = nextQuota;
            if (nextQuota === 0) {
                state.voteRounds = state.voteRounds.filter(round => round !== upcoming);
            }
        }
    }

    markEliminated(state, targetUid, { hostExpelled: true });

    const aliveNow = state.players.filter(player => player.alive).length;
    if (aliveNow <= state.survivorsTarget) {
        endGame(state);
        return { ok: true, state };
    }

    if (votingPhase) {
        resetActiveBallot(state);
        if (state.voteElimsRemaining > 0) {
            state.voteStep = Math.max(1, state.voteQuotaTotal - state.voteElimsRemaining + 1);
            addLog(state, `🗳️ Голосование раунда ${state.round} перезапускается: изгнанный хостом игрок не участвует, квота уменьшена.`, 'vote');
            startVote(state, null);
        } else {
            if (Array.isArray(state.voteRounds)) {
                state.voteRounds = state.voteRounds.filter(round => round !== state.round);
            }
            nextRound(state);
        }
        return { ok: true, state };
    }

    if (state.phase === 'reveal' && state.currentUid === targetUid) {
        advanceAfterActor(state, targetUid);
    }

    return { ok: true, state };
}

// ---------------------------------------------------------------------------
//  Карты действий
// ---------------------------------------------------------------------------

function isSwappableLuggage(value) {
    return value != null && value !== '' && value !== '—' && value !== CUSTOM_MARKER;
}

export function getSwappableLuggageSlots(player) {
    if (!player || !player.revealed) return [];
    return ['luggage1', 'luggage2'].filter(key =>
        !!player.revealed[key] && isSwappableLuggage(player[key])
    );
}

export function useActionCard(state, uid, payload = {}) {
    if (state.phase !== 'reveal') return { ok: false, error: 'Карту можно использовать только в свой ход.' };
    if (state.currentUid !== uid) return { ok: false, error: 'Сейчас ход другого игрока.' };

    const owner = state.players.find(p => p.uid === uid);
    if (!owner || !owner.alive) return { ok: false, error: 'Игрок не найден.' };
    if (!owner.actionCardId) return { ok: false, error: 'У вас нет карты действия.' };
    if (owner.actionCardUsed) return { ok: false, error: 'Эта карта уже использована.' };

    const card = getActionCard(owner.actionCardId);
    if (!card) return { ok: false, error: 'Карта не найдена.' };

    const target = state.players.find(p => p.uid === payload.targetUid && p.alive && p.uid !== uid);
    if (!target) return { ok: false, error: 'Выберите другого живого игрока.' };

    const field = card.field ? FIELDS.find(f => f.key === card.field) : null;

    if (card.kind === 'reveal') {
        if (!field) return { ok: false, error: 'Неизвестная характеристика карты.' };
        if (target.revealed[field.key]) return { ok: false, error: 'Эта характеристика уже раскрыта.' };
        if (target[field.key] === CUSTOM_MARKER) {
            return { ok: false, error: 'Игрок ещё не придумал значение этой характеристики.' };
        }
        target.revealed[field.key] = true;
        addLog(state, `🃏 ${owner.name} использует «${card.name}» и раскрывает у ${target.name} ${field.label}: ${displayValue(field, target)}.`, 'action');
    } else if (card.kind === 'swap') {
        if (!field) return { ok: false, error: 'Неизвестная характеристика карты.' };
        if (field.key === 'luggage1' || field.key === 'luggage2') {
            const ownerSlots = getSwappableLuggageSlots(owner);
            if (!ownerSlots.includes(field.key)) {
                return { ok: false, error: `У вас багаж «${field.label}» не раскрыт или пуст — обмен невозможен.` };
            }
            const targetSlots = getSwappableLuggageSlots(target);
            if (targetSlots.length === 0) {
                return { ok: false, error: 'У выбранного игрока нет раскрытого багажа для обмена.' };
            }
            // Номер багажа цели не важен: при раскрытом одноимённом слоте
            // меняемся им, иначе — тем единственным, что раскрыт у цели.
            const targetSlot = targetSlots.includes(field.key) ? field.key : targetSlots[0];
            if (owner[field.key] === target[targetSlot]) {
                return { ok: false, error: 'У вас одинаковые значения — обмен ничего не изменит.' };
            }
            const oldOwner = owner[field.key];
            const oldTarget = target[targetSlot];
            owner[field.key] = oldTarget;
            target[targetSlot] = oldOwner;
            target.revealed[targetSlot] = true;
            const targetLabel = targetSlot === 'luggage1' ? 'Багаж 1' : 'Багаж 2';
            addLog(state, `🃏 ${owner.name} использует «${card.name}»: меняет свой ${field.label.toLowerCase()} «${oldOwner}» на ${targetLabel.toLowerCase()} «${oldTarget}» игрока ${target.name}. Теперь у ${owner.name}: ${owner[field.key]}, у ${target.name}: ${target[targetSlot]}.`, 'action');
            owner.actionCardUsed = true;
            return { ok: true, state };
        }
        if (!owner.revealed[field.key] || !target.revealed[field.key]) {
            return { ok: false, error: 'Обменять можно только уже открытую у обоих характеристику.' };
        }
        if (owner[field.key] === target[field.key]) {
            return { ok: false, error: 'У вас одинаковые значения — обмен ничего не изменит.' };
        }
        const ownerValue = owner[field.key];
        owner[field.key] = target[field.key];
        target[field.key] = ownerValue;
        addLog(state, `🃏 ${owner.name} использует «${card.name}» и меняется с ${target.name} характеристикой ${field.label}. Теперь у ${owner.name}: ${displayValue(field, owner)}, у ${target.name}: ${displayValue(field, target)}.`, 'action');
    } else if (card.kind === 'swap_luggage') {
        const ownerSlots = getSwappableLuggageSlots(owner);
        if (ownerSlots.length === 0) {
            return { ok: false, error: 'У вас нет раскрытого багажа для обмена.' };
        }
        const targetSlots = getSwappableLuggageSlots(target);
        if (targetSlots.length === 0) {
            return { ok: false, error: 'У выбранного игрока нет раскрытого багажа для обмена.' };
        }
        const requestedSlot = String(payload.slot || payload.ownerSlot || '');
        const ownerSlot = ownerSlots.includes(requestedSlot) ? requestedSlot : ownerSlots[0];
        const targetSlot = targetSlots.includes(ownerSlot) ? ownerSlot : targetSlots[0];
        if (owner[ownerSlot] === target[targetSlot]) {
            return { ok: false, error: 'У вас одинаковые значения — обмен ничего не изменит.' };
        }
        const oldOwner = owner[ownerSlot];
        const oldTarget = target[targetSlot];
        owner[ownerSlot] = oldTarget;
        target[targetSlot] = oldOwner;
        const ownerLabel = ownerSlot === 'luggage1' ? 'Багаж 1' : 'Багаж 2';
        const targetLabel = targetSlot === 'luggage1' ? 'Багаж 1' : 'Багаж 2';
        addLog(state, `🃏 ${owner.name} использует «${card.name}»: ${ownerLabel.toLowerCase()} «${oldOwner}» меняется на ${targetLabel.toLowerCase()} «${oldTarget}» игрока ${target.name}. Теперь у ${owner.name}: ${owner[ownerSlot]}, у ${target.name}: ${target[targetSlot]}.`, 'action');
    } else if (card.kind === 'steal') {
        const slot = ['luggage1', 'luggage2'].find(key => {
            const value = target[key];
            return value && value !== CUSTOM_MARKER && value !== '—';
        });
        if (!slot) return { ok: false, error: 'У этого игрока нет подходящего багажа.' };
        const item = target[slot];
        owner.bonusLuggage = owner.bonusLuggage || [];
        owner.bonusLuggage.push(item);
        target[slot] = '—';
        target.revealed[slot] = true;
        addLog(state, `🃏 ${owner.name} использует «${card.name}» и забирает у ${target.name} багаж: ${item}.`, 'action');
    } else {
        return { ok: false, error: 'Неизвестная карта действия.' };
    }

    owner.actionCardUsed = true;
    return { ok: true, state };
}

// ---------------------------------------------------------------------------
//  Финальный расчёт
// ---------------------------------------------------------------------------

function emptyEffects() {
    return {};
}

function addEffect(target, key, value) {
    if (!value) return;
    target[key] = (target[key] || 0) + value;
}

function mergeEffects(target, source) {
    Object.keys(source || {}).forEach(key => addEffect(target, key, source[key]));
}

function effectsNotEmpty(effects) {
    return !!effects && Object.values(effects).some(value => value !== 0);
}

export function effectSum(effects) {
    return Object.values(effects || {}).reduce((sum, value) => sum + value, 0);
}

function getHealthEffects(value) {
    if (HEALTH_GOOD.includes(value)) return { medicine: 1, stability: 1 };
    if (HEALTH_NEUTRAL.includes(value)) return {};
    if (HEALTH_SEVERE.includes(value)) return { medicine: -2, stability: -2 };
    if (HEALTH_MODERATE.includes(value)) return { medicine: -1, stability: -1 };
    return {};
}

export function getPhobiaEffects(value) {
    if (value === 'Нет фобий') return { stability: 1 };
    if (PHOBIA_SEVERE.includes(value)) return { stability: -2 };
    if (PHOBIA_MODERATE.includes(value)) return { stability: -1 };
    return {};
}

function getCharacterEffects(value) {
    const effects = emptyEffects();
    if (CHARACTER_POSITIVE.includes(value)) addEffect(effects, 'stability', 1);
    if (CHARACTER_NEGATIVE.includes(value)) addEffect(effects, 'stability', -1);
    mergeEffects(effects, CHARACTER_EXTRA_EFFECTS[value] || {});
    return effects;
}

function getAgeEffects(age) {
    const years = Number(age);
    if (!Number.isFinite(years)) return {};
    if (years <= 15) return { food: -1, medicine: -1 };
    if (years <= 17) return { power: -1 };
    if (years <= 55) return { power: 1 };
    if (years <= 65) return { medicine: -1 };
    if (years <= 75) return { medicine: -1, power: -1, stability: -1 };
    return { medicine: -2, power: -1, stability: -2 };
}

function getTraitEffectEntries(player, scenario, options = {}) {
    const entries = [];
    const push = (fieldKey, fieldLabel, label, effects) => {
        if (!effectsNotEmpty(effects)) return;
        entries.push({ field: fieldKey, fieldLabel, label: String(label), effects });
    };
    const age = options.ageOverride != null ? options.ageOverride : player.age;

    push('profession', 'Профессия', player.profession,
        getScenarioTraitEffects(scenario, 'profession', player.profession));
    push('health', 'Здоровье', player.health, getHealthEffects(player.health));
    push('age', 'Возраст на выходе', `${age} лет`, getAgeEffects(age));
    push('hobby', 'Хобби', player.hobby, HOBBY_EFFECTS[player.hobby] || {});
    push('phobia', 'Фобия', player.phobia, getPhobiaEffects(player.phobia));
    push('skill', 'Навык', player.skill,
        getScenarioTraitEffects(scenario, 'skill', player.skill));
    push('character', 'Характер', player.character, getCharacterEffects(player.character));
    push('luggage1', 'Багаж 1', player.luggage1,
        getScenarioTraitEffects(scenario, 'luggage', player.luggage1));
    push('luggage2', 'Багаж 2', player.luggage2,
        getScenarioTraitEffects(scenario, 'luggage', player.luggage2));
    push('fact1', 'Факт 1', player.fact1,
        getScenarioTraitEffects(scenario, 'fact', player.fact1));
    push('fact2', 'Факт 2', player.fact2,
        getScenarioTraitEffects(scenario, 'fact', player.fact2));

    return entries;
}

function inventoryItemEffects(item) {
    const effects = emptyEffects();
    (item.effects || []).forEach(effect => {
        if (effect.resource) addEffect(effects, effect.resource, effect.delta);
        if (effect.stability) addEffect(effects, 'stability', effect.stability);
    });
    return effects;
}

export function computeFinalState(state) {
    const scenario = getScenario(state.scenarioId);
    const final = {
        scenarioId: state.scenarioId,
        base: Object.assign({}, state.baseResources),
        baseStability: state.baseStability,
        resources: Object.assign({}, state.baseResources),
        stability: state.baseStability,
        traitEntries: [],
        roomEntries: [],
        conditionEntries: [],
        luggageEntries: [],
        openedRoomIds: [],
        openedRoomNames: [],
        roomOpeners: [],
        closedRoomNames: [],
        unknownRoomCount: 0,
        plannedYears: 0,
        plannedStay: '',
        survivorAges: [],
        ageSummary: null,
        survivorProfiles: []
    };

    const survivors = state.players.filter(p => p.alive);
    const plannedYears = Number(scenario && scenario.plannedYears) || 0;
    const survivorAges = survivors.map(player => {
        const startAge = Number(player.age) || 0;
        return {
            uid: player.uid,
            name: player.name,
            startAge,
            exitAge: Math.min(120, startAge + plannedYears)
        };
    });
    const exitAges = survivorAges.map(item => item.exitAge);
    const averageExitAge = exitAges.length
        ? Math.round(exitAges.reduce((sum, age) => sum + age, 0) / exitAges.length * 10) / 10
        : 0;

    final.plannedYears = plannedYears;
    final.plannedStay = scenario ? (scenario.plannedStay || `${plannedYears} лет`) : '';
    final.survivorAges = survivorAges;
    // Краткие профили нужны интегральному балансу, чтобы проверить наличие
    // ключевых специалистов среди выживших.
    final.survivorProfiles = survivors.map(player => ({
        uid: player.uid,
        name: player.name,
        profession: player.profession,
        health: player.health,
        phobia: player.phobia,
        hobby: player.hobby,
        skill: player.skill,
        character: player.character,
        luggage1: player.luggage1,
        luggage2: player.luggage2,
        fact1: player.fact1,
        fact2: player.fact2
    }));
    final.ageSummary = {
        plannedYears,
        survivorCount: survivorAges.length,
        averageExitAge,
        youngestExitAge: exitAges.length ? Math.min(...exitAges) : 0,
        oldestExitAge: exitAges.length ? Math.max(...exitAges) : 0,
        workingAgeCount: survivorAges.filter(item => item.exitAge <= 65).length,
        elderlyCount: survivorAges.filter(item => item.exitAge >= 70).length
    };

    survivors.forEach(player => {
        const ageInfo = survivorAges.find(item => item.uid === player.uid);
        getTraitEffectEntries(player, scenario, { ageOverride: ageInfo ? ageInfo.exitAge : player.age }).forEach(entry => {
            mergeEffects(final.resources, entry.effects);
            final.stability += entry.effects.stability || 0;
            final.traitEntries.push({ source: player.name, sourceType: 'player', ...entry });
        });
    });

    if (scenario) {
        scenario.rooms.forEach(room => {
            if (!isRoomDiscovered(state, room)) {
                final.unknownRoomCount += 1;
                return;
            }
            if (isRoomOpenAtEnd(state, room)) {
                final.openedRoomIds.push(room.id);
                final.openedRoomNames.push(room.name);
                if (room.locked || room.broken) {
                    const keeper = state.players.find(player => player.uid === roomKeeperUid(state, room));
                    if (keeper) {
                        final.roomOpeners.push({
                            roomId: room.id,
                            roomName: room.name,
                            uid: keeper.uid,
                            name: keeper.name
                        });
                    }
                }
                (room.inventory || []).forEach(item => {
                    const effects = inventoryItemEffects(item);
                    if (!effectsNotEmpty(effects)) return;
                    mergeEffects(final.resources, effects);
                    final.stability += effects.stability || 0;
                    final.roomEntries.push({
                        source: room.name,
                        sourceType: 'room',
                        field: 'room',
                        fieldLabel: 'Комната',
                        label: item.name,
                        effects
                    });
                });
            } else {
                final.closedRoomNames.push(room.name);
            }
        });
    }

    state.players.forEach(player => {
        const card = getConditionCard(player.conditionCardId);
        if (!card) return;
        // Мгновенные условия уже применились в момент изгнания и не влияют
        // на финальный расчёт повторно.
        if (card.trigger === 'immediate') return;

        const applies = (card.trigger === 'entry' && player.alive) ||
            (card.trigger === 'elimination' && !player.alive);
        player.conditionCardTriggered = applies;
        if (!applies) return;

        const effects = emptyEffects();
        if (card.effect.resources) mergeEffects(effects, card.effect.resources);
        if (card.effect.stability) addEffect(effects, 'stability', card.effect.stability);

        if (effectsNotEmpty(effects)) {
            mergeEffects(final.resources, effects);
            final.stability += effects.stability || 0;
        }

        if (card.effect.luggage) {
            player.bonusLuggage = player.bonusLuggage || [];
            player.bonusLuggage.push(card.effect.luggage);
        }

        final.conditionEntries.push({
            source: player.name,
            sourceType: 'condition',
            field: 'condition',
            fieldLabel: card.trigger === 'entry' ? 'Условие входа' : 'Условие изгнания',
            label: card.name,
            effects,
            luggage: card.effect.luggage || null
        });
    });

    survivors.forEach(player => {
        (player.bonusLuggage || []).forEach(item => {
            const effects = getScenarioTraitEffects(scenario, 'luggage', item);
            if (!effectsNotEmpty(effects)) return;
            mergeEffects(final.resources, effects);
            final.stability += effects.stability || 0;
            final.luggageEntries.push({
                source: player.name,
                sourceType: 'luggage',
                field: 'bonus',
                fieldLabel: 'Бонусный багаж',
                label: item,
                effects
            });
        });
    });

    Object.keys(RESOURCE_META).forEach(key => {
        final.resources[key] = Math.max(0, Math.round(final.resources[key] || 0));
    });
    final.stability = clamp(Math.round(final.stability || 0), -5, 5);

    return final;
}

function buildEndingData(state, final, result) {
    const scenario = getScenario(state.scenarioId);
    // В финальном экране остаются только итог, балл и короткая сводка.
    // Полный расчёт (ресурсы, эффекты, возрасты) хранится в state.final
    // для отладки и не отправляется лишним грузом в интерфейс.
    return {
        type: result.type,
        title: result.title,
        text: result.text,
        scenarioTitle: scenario ? scenario.title : '',
        survivors: state.players.filter(p => p.alive).map(p => p.name),
        eliminated: state.players.filter(p => !p.alive).map(p => p.name),
        balance: result.balance,
        critical: result.critical || [],
        forcedCritical: !!(result.critical && result.critical.length),
        openedRoomNames: final.openedRoomNames,
        roomOpeners: final.roomOpeners || [],
        openedRoomCount: final.openedRoomNames.length,
        totalRoomCount: scenario ? scenario.rooms.length : 0
    };
}

export function endGame(state) {
    if (state.phase === 'ended') return { ok: true, state };

    state.phase = 'ended';
    state.status = 'ended';
    state.currentUid = null;
    state.currentVoterUid = null;
    state.voteCandidates = null;
    state.deciderCandidates = null;

    const final = computeFinalState(state);
    const result = evaluateEnding(final);
    state.final = final;
    state.openedRoomIds = final.openedRoomIds.slice();
    state.ending = buildEndingData(state, final, result);

    const survivors = state.players.filter(p => p.alive);
    addLog(state, `=== Игра окончена. Выжили: ${survivors.map(p => p.name).join(', ') || 'никто'} ===`, 'title');
    addLog(state, `=== КОНЦОВКА: ${result.title} ===`, 'title');
    addLog(state, result.text, 'ending');
    if (result.critical && result.critical.length) {
        result.critical.forEach(item => {
            addLog(state, `Критический игрок: ${item.name} — ${item.fieldLabel.toLowerCase()} «${item.trait}».`, 'ending');
        });
        addLog(state, 'Критическая характеристика отменяет итоговый балл: финал плохой при любых показателях.', 'info');
    } else {
        addLog(state, `Интегральный балл: ${result.balance.score} из ${result.balance.maxScore}.`, 'info');
    }

    return { ok: true, state };
}

// ---------------------------------------------------------------------------
//  Публичное состояние и приватная рука игрока
// ---------------------------------------------------------------------------

function buildRoomInfo(state, scenario) {
    if (!scenario) return { rooms: [], hiddenCount: 0 };

    const endMode = state.phase === 'ended';
    const known = scenario.rooms.filter(room => isRoomDiscovered(state, room) || endMode);

    const rooms = known.map(room => {
        const status = endMode
            ? (isRoomOpenAtEnd(state, room) ? 'open' : 'closed')
            : roomGameStatus(state, room);
        const keeper = (room.locked || room.broken)
            ? state.players.find(player => player.uid === roomKeeperUid(state, room))
            : null;
        return {
            id: room.id,
            name: room.name,
            desc: room.desc,
            inventory: room.inventory || [],
            locked: !!room.locked,
            broken: !!room.broken,
            status,
            hasOpenerEver: !!keeper,
            hasOpenerAlive: !!(keeper && keeper.alive),
            openAtEnd: endMode ? isRoomOpenAtEnd(state, room) : false,
            openAtEndKeeper: endMode && keeper && keeper.alive ? keeper.name : ''
        };
    });

    return { rooms, hiddenCount: Math.max(0, scenario.rooms.length - known.length) };
}

function publicPlayer(state, player) {
    const values = {};
    FIELDS.forEach(field => {
        const visible = !!player.revealed[field.key] ||
            !player.alive ||
            state.phase === 'ended';
        if (visible) values[field.key] = player[field.key];
    });

    return {
        uid: player.uid,
        name: player.name,
        seat: player.seat,
        alive: player.alive,
        isHost: player.uid === state.hostUid,
        revealed: Object.assign({}, player.revealed),
        values
    };
}

export function buildPublicState(state) {
    const scenario = getScenario(state.scenarioId);
    const roomInfo = buildRoomInfo(state, scenario);

    const current = state.players.find(p => p.uid === state.currentUid) ||
        state.players.find(p => p.uid === state.currentVoterUid) || null;

    const votedCount = state.phase === 'vote'
        ? state.voteCursor
        : (state.voteOrder || []).length;

    return {
        version: STATE_VERSION,
        code: state.code,
        hostUid: state.hostUid,
        status: state.status,
        phase: state.phase,
        round: state.round,
        scenario: scenario ? {
            id: scenario.id,
            title: scenario.title,
            apocalypse: scenario.apocalypse,
            bunkerDesc: scenario.bunkerDesc,
            bunkerSize: scenario.bunkerSize,
            plannedStay: scenario.plannedStay || '',
            startResources: scenario.startResources || {}
        } : null,
        players: state.players.map(player => publicPlayer(state, player)),
        aliveCount: state.players.filter(p => p.alive).length,
        survivorsTarget: state.survivorsTarget,
        settings: state.settings,
        voteRounds: state.voteRounds,
        voteQuotas: state.voteQuotas,
        currentUid: state.currentUid,
        currentName: current ? current.name : null,
        vote: {
            step: state.voteStep,
            quotaTotal: state.voteQuotaTotal,
            elimsRemaining: state.voteElimsRemaining,
            voterCount: (state.voteOrder || []).length,
            votedCount,
            currentVoterUid: state.currentVoterUid,
            isTiebreak: state.isTiebreak,
            candidateUids: state.voteCandidates || [],
            deciderCandidateUids: state.deciderCandidates || [],
            tally: state.voteTally || [],
            lastOutcome: state.lastVoteOutcome
        },
        baseResources: state.baseResources,
        baseStability: state.baseStability,
        discoveredRoomIds: state.discoveredRoomIds,
        openedRoomIds: state.openedRoomIds,
        rooms: roomInfo.rooms,
        hiddenRoomCount: roomInfo.hiddenCount,
        log: state.log,
        ending: state.ending,
        updatedAt: state.updatedAt
    };
}

function playerRoomAbilities(state, player) {
    if (!player.alive || state.status !== 'playing' || state.phase === 'ended') return [];

    const scenario = getScenario(state.scenarioId);
    if (!scenario) return [];
    const assignedRoom = gatedRooms(scenario).find(room => roomKeeperUid(state, room) === player.uid);
    if (!assignedRoom) return [];
    return [{
        roomId: assignedRoom.id,
        roomName: assignedRoom.name,
        action: assignedRoom.broken ? 'починить' : 'открыть',
        matches: roomAbilityMatches(assignedRoom, player),
        assigned: true
    }];
}

export function buildHand(state, uid) {
    const player = state.players.find(p => p.uid === uid);
    if (!player) return null;

    return {
        uid,
        name: player.name,
        seat: player.seat,
        player: {
            ...player,
            actionCard: getActionCard(player.actionCardId),
            conditionCard: getConditionCard(player.conditionCardId)
        },
        roomAbilities: playerRoomAbilities(state, player),
        isMyTurn: state.phase === 'reveal' && state.currentUid === uid,
        isMyVote: state.phase === 'vote' && state.currentVoterUid === uid,
        isDecider: state.phase === 'decider' && !player.alive,
        updatedAt: Date.now()
    };
}

// ---------------------------------------------------------------------------
//  Обработка команд (только на хосте)
// ---------------------------------------------------------------------------

function fail(error) {
    return { ok: false, error };
}

export function applyCommand(hostState, command, options = {}) {
    if (!command || typeof command !== 'object' || !command.uid || !command.type) {
        return fail('Некорректная команда.');
    }

    const state = safeJsonClone(hostState);
    const uid = String(command.uid);
    const type = String(command.type);
    const payload = command.payload || {};

    const isHost = uid === state.hostUid;

    if (type === 'start') {
        if (!isHost) return fail('Начать игру может только хост.');
        return startGame(state, options.members || {}, payload);
    }

    if (type === 'restart') {
        if (!isHost) return fail('Перезапустить игру может только хост.');
        const fresh = createLobbyState({ code: state.code, hostUid: state.hostUid });
        fresh.createdAt = state.createdAt;
        addLog(fresh, 'Игра перезапущена. Настройте новую партию в лобби.', 'info');
        fresh.updatedAt = Date.now();
        return { ok: true, state: fresh };
    }

    if (state.status !== 'playing') return fail('Игра ещё не началась.');

    if (type === 'begin') {
        if (!isHost) return fail('Начать раунд может только хост.');
        return beginPlay(state);
    }

    if (type === 'reveal') {
        return revealTrait(state, uid, String(payload.key || ''), payload.value);
    }

    if (type === 'action') {
        return useActionCard(state, uid, payload);
    }

    if (type === 'vote') {
        return castVote(state, uid, String(payload.targetUid || ''));
    }

    if (type === 'decider') {
        return castDeciderVote(state, uid, String(payload.targetUid || ''));
    }

    if (type === 'skip') {
        if (!isHost) return fail('Пропустить ход может только хост.');
        return skipCurrentActor(state);
    }

    if (type === 'expel') {
        if (!isHost) return fail('Досрочно изгнать игрока может только хост.');
        return hostExpel(state, String(payload.targetUid || ''));
    }

    if (type === 'continue') {
        if (!isHost) return fail('Продолжить может только хост.');
        return resolveVoteResults(state);
    }

    return fail('Неизвестная команда.');
}
//