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
    REFERENCE_SURVIVORS,
    MIN_SURVIVORS,
    MAX_SURVIVORS,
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
    getScenarioTraitEffects,
    getCatastrophicTraits
} from '../scenarios/index.js';

import { evaluateEnding } from './balance.js';
import {
    DEFAULT_CRISIS_CHANCE,
    EVENT_CARDS,
    getScenarioEventCard,
    getScenarioEventSet,
    getScenarioStateDefinition
} from '../events/cards.js';

import {
    shuffle,
    randomItem,
    ensurePoolSize,
    clamp,
    toArray,
    toObject,
    safeJsonClone,
    signed
} from '../utils.js';

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 15;
export const LOG_LIMIT = 120;
export const STATE_VERSION = 3;
export const MIN_AGE = 15;
export const MAX_AGE = 100;
export const MAX_THREAT = 10;
export const MAX_EQUIPMENT = 10;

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

function createEventSystem() {
    return {
        current: null,
        crisisStatus: 'pending',
        crisisStage: 0,
        crisisChoices: [],
        crisisEquipment: 0,
        crisisApplied: [],
        signalDone: false,
        outingDone: false
    };
}

function normalizeEventSystem(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const system = createEventSystem();
    Object.assign(system, source);
    system.crisisChoices = toArray(source.crisisChoices).map(String);
    system.crisisApplied = toArray(source.crisisApplied)
        .filter(item => item && typeof item === 'object')
        .map(normalizeBunkerEffects);
    system.crisisStage = clamp(Number(source.crisisStage) || 0, 0, 3);
    system.crisisEquipment = Math.max(0, Number(source.crisisEquipment) || 0);
    system.crisisStatus = String(source.crisisStatus || 'pending');
    system.signalDone = !!source.signalDone;
    system.outingDone = !!source.outingDone;
    system.current = source.current && typeof source.current === 'object' ? source.current : null;
    if (system.current) {
        system.current.pendingTreatments = toArray(system.current.pendingTreatments);
        if (system.current.result) {
            system.current.result.changes = toArray(system.current.result.changes);
            system.current.result.stateEvents = toArray(system.current.result.stateEvents);
            system.current.result.deaths = toArray(system.current.result.deaths);
        }
        if (system.current.selection) {
            system.current.selection.team = toArray(system.current.selection.team);
        }
    }
    return system;
}

export function createLobbyState({ code = '', hostUid = '' } = {}) {
    return {
        version: STATE_VERSION,
        code,
        hostUid,
        status: 'lobby',
        phase: 'lobby',
        scenarioId: null,
        settings: {
            survivors: 2,
            eventsEnabled: true,
            crisisChance: DEFAULT_CRISIS_CHANCE
        },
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
        bunker: {
            resources: {},
            stability: 0,
            threat: 0,
            equipment: 0
        },
        eventSystem: createEventSystem(),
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

    const savedSettings = toObject(raw.settings);
    const hasRuntime = !!(raw.eventSystem && typeof raw.eventSystem === 'object');
    state.settings = Object.assign({}, savedSettings, {
        eventsEnabled: hasRuntime && savedSettings.eventsEnabled !== false,
        crisisChance: clamp(
            Number.isFinite(Number(savedSettings.crisisChance))
                ? Math.round(Number(savedSettings.crisisChance))
                : DEFAULT_CRISIS_CHANCE,
            0,
            100
        )
    });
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
    state.eventSystem = normalizeEventSystem(raw.eventSystem);
    state.bunker = normalizeBunkerState(raw.bunker, state);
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
    player.states = toArray(raw.states)
        .filter(item => item && typeof item === 'object' && item.id)
        .map(item => ({
            id: String(item.id),
            source: String(item.source || 'event')
        }));
    return player;
}

function normalizeBunkerEffects(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const resources = {};
    Object.keys(RESOURCE_META).forEach(key => {
        const value = Math.round(Number(source.resources && source.resources[key]) || 0);
        if (value) resources[key] = value;
    });
    return {
        resources,
        stability: Math.round(Number(source.stability) || 0),
        threat: Math.round(Number(source.threat) || 0),
        equipment: Math.round(Number(source.equipment) || 0)
    };
}

function normalizeBunkerState(raw, state) {
    const eventsEnabled = !!(state.settings && state.settings.eventsEnabled);
    if (raw && typeof raw === 'object' && raw.resources && typeof raw.resources === 'object') {
        const bunker = normalizeBunkerEffects(raw);
        Object.keys(RESOURCE_META).forEach(key => {
            bunker.resources[key] = Math.max(0, bunker.resources[key] || 0);
        });
        bunker.stability = clamp(bunker.stability, -5, 5);
        bunker.threat = clamp(bunker.threat, 0, MAX_THREAT);
        bunker.equipment = clamp(bunker.equipment, 0, MAX_EQUIPMENT);
        return bunker;
    }

    // Старые сохранения до появления событий: собираем видимую часть бункера
    // из стартовых ресурсов и уже известных свободных комнат.
    const bunker = {
        resources: {},
        stability: clamp(Number(state.baseStability) || 0, -5, 5),
        threat: 0,
        equipment: 0
    };
    Object.keys(RESOURCE_META).forEach(key => {
        bunker.resources[key] = Math.max(0, Math.round(Number(state.baseResources && state.baseResources[key]) || 0));
    });
    const scenario = getScenario(state.scenarioId);
    if (scenario) {
        scenario.rooms.forEach(room => {
            if (!isRoomDiscovered(state, room) || room.locked || room.broken) return;
            (room.inventory || []).forEach(item => {
                const effects = inventoryItemEffects(item);
                Object.keys(effects).forEach(key => {
                    if (key === 'stability') {
                        bunker.stability = clamp(bunker.stability + (Number(effects[key]) || 0), -5, 5);
                    } else if (Object.prototype.hasOwnProperty.call(bunker.resources, key)) {
                        bunker.resources[key] = Math.max(0, bunker.resources[key] + (Number(effects[key]) || 0));
                    }
                });
            });
        });
        const eventSet = getScenarioEventSet(state.scenarioId);
        if (eventsEnabled && eventSet) {
            bunker.threat = clamp(Number(eventSet.initialThreat) || 0, 0, MAX_THREAT);
            bunker.equipment = clamp(Number(eventSet.initialEquipment) || 0, 0, MAX_EQUIPMENT);
        }
    }
    return bunker;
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

export function criticalRetentionChance(survivorsTarget) {
    const survivors = clamp(
        Math.round(Number(survivorsTarget) || REFERENCE_SURVIVORS),
        MIN_SURVIVORS,
        MAX_SURVIVORS
    );
    return survivors <= REFERENCE_SURVIVORS ? 1 : REFERENCE_SURVIVORS / survivors;
}

// При большем числе выживших растёт вероятность того, что среди них окажется
// критическая характеристика. Для S > 2 часть таких значений заменяется на
// безопасные из того же пула: шанс сохранить критическую черту равен 2 / S.
// Это выравнивает долю критических исходов, не меняя правило их срабатывания.
function normalizeCriticalTraits(players, scenario, survivorsTarget) {
    const keepChance = criticalRetentionChance(survivorsTarget);
    if (keepChance >= 1) return;

    const critical = getCatastrophicTraits(scenario);
    const specs = [
        { section: 'profession', keys: ['profession'], pool: getScenarioPool(scenario, 'profession') },
        { section: 'health', keys: ['health'], pool: POOLS.health },
        { section: 'hobby', keys: ['hobby'], pool: POOLS.hobby },
        { section: 'phobia', keys: ['phobia'], pool: POOLS.phobia },
        { section: 'skill', keys: ['skill'], pool: getScenarioPool(scenario, 'skill') },
        { section: 'character', keys: ['character'], pool: POOLS.character },
        { section: 'luggage', keys: ['luggage1', 'luggage2'], pool: luggageCandidatePool(scenario) },
        { section: 'fact', keys: ['fact1', 'fact2'], pool: getScenarioPool(scenario, 'fact') }
    ];

    specs.forEach(spec => {
        const criticalValues = toArray(critical[spec.section]);
        if (criticalValues.length === 0) return;
        const safePool = spec.pool.filter(value => !criticalValues.includes(value));
        if (safePool.length === 0) return;

        const used = new Set();
        players.forEach(player => {
            spec.keys.forEach(key => {
                const value = player[key];
                if (value && value !== CUSTOM_MARKER) used.add(value);
            });
        });

        players.forEach(player => {
            spec.keys.forEach(key => {
                const value = player[key];
                if (!criticalValues.includes(value)) return;
                if (Math.random() < keepChance) return;
                const available = safePool.filter(candidate => !used.has(candidate));
                if (available.length === 0) return;
                const replacement = randomItem(available);
                used.delete(value);
                player[key] = replacement;
                used.add(replacement);
            });
        });
    });
}

function generatePlayers(entries, scenario, generation, survivorsTarget = REFERENCE_SURVIVORS) {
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
    normalizeCriticalTraits(players, scenario, survivorsTarget);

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
            error: `План изгоняет ${planned} игрок(ов), а для ${survivorsWanted} оставшихся в бункере нужно ${needed}. Увеличьте число изгнаний.`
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
        if (!room.locked && !room.broken) applyRoomInventoryToBunker(state, room);
        let notification = `🔍 Новое помещение: «${room.name}». ${room.desc}`;
        if (room.locked || room.broken) {
            notification += ` Дверь ${room.broken ? 'неисправна' : 'заперта'}, но у комнаты есть личный хранитель.`;
        }
        addLog(state, notification, 'room');
    });
}

// ---------------------------------------------------------------------------
//  События, кризисы и видимые параметры бункера
// ---------------------------------------------------------------------------

const EVENT_KIND_LABELS = {
    crisis: 'Кризис',
    signal: 'Сигнал извне',
    outing: 'Вылазка'
};

function emptyBunkerDelta() {
    return { resources: {}, stability: 0, threat: 0, equipment: 0 };
}

function hasBunkerDelta(delta) {
    if (!delta) return false;
    return Object.keys(delta.resources || {}).some(key => Number(delta.resources[key]) !== 0) ||
        Number(delta.stability) !== 0 ||
        Number(delta.threat) !== 0 ||
        Number(delta.equipment) !== 0;
}

function negateBunkerDelta(delta) {
    const resources = {};
    Object.keys((delta && delta.resources) || {}).forEach(key => {
        const value = Number(delta.resources[key]) || 0;
        if (value) resources[key] = -value;
    });
    return {
        resources,
        stability: -(Number(delta && delta.stability) || 0),
        threat: -(Number(delta && delta.threat) || 0),
        equipment: -(Number(delta && delta.equipment) || 0)
    };
}

function applyBunkerEffects(state, effects = {}) {
    const actual = emptyBunkerDelta();
    if (!state.bunker) state.bunker = { resources: {}, stability: 0, threat: 0, equipment: 0 };
    if (!state.bunker.resources) state.bunker.resources = {};

    Object.keys(RESOURCE_META).forEach(key => {
        const delta = Math.round(Number(effects.resources && effects.resources[key]) || 0);
        if (!delta) return;
        const before = Math.max(0, Number(state.bunker.resources[key]) || 0);
        const after = Math.max(0, before + delta);
        state.bunker.resources[key] = after;
        if (after !== before) actual.resources[key] = after - before;
    });

    const stabilityDelta = Math.round(Number(effects.stability) || 0);
    if (stabilityDelta) {
        const before = clamp(Math.round(Number(state.bunker.stability) || 0), -5, 5);
        const after = clamp(before + stabilityDelta, -5, 5);
        state.bunker.stability = after;
        actual.stability = after - before;
    }
    const threatDelta = Math.round(Number(effects.threat) || 0);
    if (threatDelta) {
        const before = clamp(Math.round(Number(state.bunker.threat) || 0), 0, MAX_THREAT);
        const after = clamp(before + threatDelta, 0, MAX_THREAT);
        state.bunker.threat = after;
        actual.threat = after - before;
    }
    const equipmentDelta = Math.round(Number(effects.equipment) || 0);
    if (equipmentDelta) {
        const before = clamp(Math.round(Number(state.bunker.equipment) || 0), 0, MAX_EQUIPMENT);
        const after = clamp(before + equipmentDelta, 0, MAX_EQUIPMENT);
        state.bunker.equipment = after;
        actual.equipment = after - before;
    }
    return actual;
}

function roomInventoryEffectSpec(room) {
    const effects = { resources: {}, stability: 0 };
    (room && room.inventory || []).forEach(item => {
        const itemEffects = inventoryItemEffects(item);
        Object.keys(itemEffects).forEach(key => {
            const value = Number(itemEffects[key]) || 0;
            if (!value) return;
            if (key === 'stability') effects.stability += value;
            else effects.resources[key] = (effects.resources[key] || 0) + value;
        });
    });
    return effects;
}

function applyRoomInventoryToBunker(state, room) {
    if (!room || room.locked || room.broken) return emptyBunkerDelta();
    return applyBunkerEffects(state, roomInventoryEffectSpec(room));
}

function changesFromBunkerDelta(delta) {
    const changes = [];
    Object.keys(RESOURCE_META).forEach(key => {
        const value = Number(delta && delta.resources && delta.resources[key]) || 0;
        if (!value) return;
        changes.push({
            type: 'resource',
            key,
            label: RESOURCE_META[key].label,
            delta: value
        });
    });
    if (Number(delta && delta.stability)) {
        changes.push({ type: 'stability', key: 'stability', label: 'Стабильность', delta: Number(delta.stability) });
    }
    if (Number(delta && delta.threat)) {
        changes.push({ type: 'threat', key: 'threat', label: 'Угроза', delta: Number(delta.threat) });
    }
    if (Number(delta && delta.equipment)) {
        changes.push({ type: 'equipment', key: 'equipment', label: 'Снаряжение', delta: Number(delta.equipment) });
    }
    return changes;
}

function describeBunkerDelta(delta) {
    return changesFromBunkerDelta(delta)
        .map(change => `${change.label} ${signed(change.delta)}`)
        .join(', ');
}

function currentEvent(state) {
    return state.eventSystem && state.eventSystem.current ? state.eventSystem.current : null;
}

function eventCardForState(state, kind) {
    return getScenarioEventCard(state.scenarioId, kind);
}

function modifierMatches(player, modifier) {
    if (!player || !modifier) return false;
    const value = player[modifier.field];
    return toArray(modifier.values).includes(value);
}

function sumChanceModifiers(players, modifiers) {
    let delta = 0;
    toArray(modifiers).forEach(modifier => {
        players.forEach(player => {
            if (modifierMatches(player, modifier)) delta += Number(modifier.delta) || 0;
        });
    });
    return delta;
}

function stateChanceModifier(state, players, kind) {
    let delta = 0;
    players.forEach(player => {
        toArray(player.states).forEach(activeState => {
            const definition = getScenarioStateDefinition(state.scenarioId, activeState.id);
            const value = definition && definition.chanceModifiers
                ? Number(definition.chanceModifiers[kind]) || 0
                : 0;
            delta += value;
        });
    });
    return delta;
}

function eventPlayers(state, eligibleUids) {
    const allowed = eligibleUids ? new Set(eligibleUids) : null;
    return state.players.filter(player => player.alive && (!allowed || allowed.has(player.uid)));
}

export function computeEventChance(state, kind, baseChance, modifiers, eligibleUids, equipmentSpent = 0, equipmentBonus = 0) {
    const players = eventPlayers(state, eligibleUids);
    let chance = Number(baseChance) || 0;
    chance += sumChanceModifiers(players, modifiers);
    chance += stateChanceModifier(state, players, kind);
    chance += Math.max(0, Number(equipmentSpent) || 0) * (Number(equipmentBonus) || 0);
    return clamp(chance, 0.05, 0.95);
}

function randomUnit(random) {
    const value = Number((random || Math.random)());
    if (!Number.isFinite(value)) return 0;
    return clamp(value, 0, 0.999999999);
}

function pickWeightedOutcome(outcomes, random) {
    const list = toArray(outcomes).filter(outcome => outcome && (Number(outcome.weight) || 1) > 0);
    if (!list.length) return null;
    const total = list.reduce((sum, outcome) => sum + (Number(outcome.weight) || 1), 0);
    let roll = randomUnit(random) * total;
    for (const outcome of list) {
        roll -= Number(outcome.weight) || 1;
        if (roll < 0) return outcome;
    }
    return list[list.length - 1];
}

function shuffleWithRandom(items, random) {
    const list = Array.from(items || []);
    for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(randomUnit(random) * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
}

function canAffordEffects(state, effects) {
    if (!effects) return true;
    const resources = effects.resources || {};
    for (const key of Object.keys(resources)) {
        const delta = Number(resources[key]) || 0;
        if (delta < 0 && (Number(state.bunker.resources[key]) || 0) < -delta) return false;
    }
    if ((Number(effects.equipment) || 0) < 0 && state.bunker.equipment < -(Number(effects.equipment) || 0)) {
        return false;
    }
    return true;
}

function parseEquipmentCount(state, rawValue, perStageLimit) {
    const raw = rawValue === undefined || rawValue === null || rawValue === '' ? 0 : Number(rawValue);
    if (!Number.isInteger(raw) || raw < 0) {
        return { ok: false, error: 'Некорректное количество снаряжения.' };
    }
    const limit = Math.min(Math.max(0, Number(perStageLimit) || 0), Math.max(0, Number(state.bunker.equipment) || 0));
    if (raw > limit) {
        return { ok: false, error: `Можно выделить не больше ${limit} единиц(ы) снаряжения.` };
    }
    return { ok: true, count: raw };
}

function applyStateOutcome(state, current, outcome, random) {
    const actual = applyBunkerEffects(state, outcome.effects || {});
    const changes = changesFromBunkerDelta(actual);
    const stateEvents = [];
    const result = current.result;

    const teamUids = current.selection && current.selection.team ? current.selection.team : [];
    toArray(outcome.states).forEach(stateHit => {
        const definition = getScenarioStateDefinition(state.scenarioId, stateHit.stateId);
        if (!definition) return;
        let candidates = state.players.filter(player => player.alive);
        if (stateHit.target === 'team') {
            candidates = candidates.filter(player => teamUids.includes(player.uid));
        }
        candidates = candidates.filter(player =>
            !toArray(player.states).some(active => active.source === current.kind)
        );
        if (!candidates.length) return;
        const target = candidates[Math.floor(randomUnit(random) * candidates.length)];
        target.states = toArray(target.states);
        target.states.push({ id: stateHit.stateId, source: current.kind });
        const stateEvent = {
            uid: target.uid,
            playerName: target.name,
            stateId: stateHit.stateId,
            source: current.kind,
            stateName: definition.name,
            desc: definition.desc,
            effectText: definition.effectText,
            treatment: definition.treatment || null,
            treated: null
        };
        const index = result.stateEvents.push(stateEvent) - 1;
        stateEvents.push(stateEvent);
        if (definition.treatment) {
            current.pendingTreatments.push({
                index,
                playerUid: target.uid,
                stateId: stateHit.stateId,
                source: current.kind
            });
        }
    });

    if (outcome.deaths && (Number(outcome.deaths.count) || 0) > 0) {
        const deathCount = Math.max(0, Number(outcome.deaths.count) || 0);
        let pool = state.players.filter(player => player.alive);
        if (outcome.deaths.target === 'team') {
            pool = pool.filter(player => teamUids.includes(player.uid));
        }
        const victims = shuffleWithRandom(pool, random).slice(0, Math.min(deathCount, pool.length));
        victims.forEach(victim => {
            consumeDeathQuota(state);
            markEliminated(state, victim.uid, { death: true });
            result.deaths.push({ uid: victim.uid, name: victim.name });
        });
    }
    result.changes.push(...changes);
    return stateEvents;
}

function eventChanceForSelection(state, eventKind, card, eligibleUids, equipmentSpent, extra = 0) {
    let chance = computeEventChance(
        state,
        eventKind,
        card.baseChance,
        card.modifiers || [],
        eligibleUids,
        equipmentSpent,
        card.equipmentBonus || 0
    );
    chance = clamp(chance + extra, 0.05, 0.95);
    return chance;
}

function resolveRandomOutcome(state, current, card, kind, baseChance, modifiers, eligibleUids,
                              equipmentSpent, equipmentBonus, extraChance, extraChanges, random) {
    const chance = eventChanceForSelection(
        state, kind, { baseChance, modifiers, equipmentBonus }, eligibleUids, equipmentSpent, extraChance
    );
    const success = randomUnit(random) < chance;
    const outcome = pickWeightedOutcome(success ? card.successOutcomes : card.failureOutcomes, random);
    if (!outcome) return null;
    const result = current.result;
    result.success = success;
    result.outcomeId = outcome.id;
    result.title = outcome.title;
    result.text = outcome.text;
    result.changes.push(...extraChanges);
    applyStateOutcome(state, current, outcome, random);
    return result;
}

function consumeDeathQuota(state) {
    const votingPhase = ['vote', 'vote-result', 'decider'].includes(state.phase);
    if (votingPhase && state.voteElimsRemaining > 0) {
        state.voteElimsRemaining -= 1;
        state.voteQuotaTotal = Math.max(0, state.voteQuotaTotal - 1);
        state.voteQuotas[state.round] = state.voteQuotaTotal;
        return;
    }
    const upcoming = (state.voteRounds || [])
        .filter(round => round >= state.round)
        .sort((a, b) => a - b)[0];
    if (upcoming == null) return;
    const nextQuota = Math.max(0, (parseInt(state.voteQuotas[upcoming], 10) || 0) - 1);
    state.voteQuotas[upcoming] = nextQuota;
    if (nextQuota === 0) {
        state.voteRounds = state.voteRounds.filter(round => round !== upcoming);
    }
}

function recordCrisisApplied(state, delta) {
    if (hasBunkerDelta(delta)) state.eventSystem.crisisApplied.push(delta);
}

function rollbackCrisisEffects(state) {
    const system = state.eventSystem;
    const applied = toArray(system.crisisApplied);
    for (let index = applied.length - 1; index >= 0; index--) {
        applyBunkerEffects(state, negateBunkerDelta(applied[index]));
    }
    system.crisisApplied = [];
}

function startEventPhase(state, kind, stage = 0) {
    state.phase = 'event';
    state.currentUid = null;
    state.currentVoterUid = null;
    const system = state.eventSystem;
    system.current = {
        kind,
        stage,
        step: 'decision',
        resolved: false,
        selection: null,
        result: {
            outcomeId: null,
            success: null,
            title: '',
            text: '',
            changes: [],
            stateEvents: [],
            deaths: []
        },
        pendingTreatments: []
    };
}

function logEventStep(state, text) {
    addLog(state, text, 'event');
}

function maybeOpenScheduledEvent(state, random = Math.random) {
    if (!state.settings || !state.settings.eventsEnabled) return false;
    const eventSet = getScenarioEventSet(state.scenarioId);
    if (!eventSet) return false;
    const system = state.eventSystem;

    if (state.round === 2 && system.crisisStatus === 'pending') {
        const chance = clamp((Number(state.settings.crisisChance) || 0) / 100, 0, 1);
        if (randomUnit(random) < chance) {
            system.crisisStatus = 'active';
            system.crisisStage = 0;
            system.crisisChoices = [];
            system.crisisEquipment = 0;
            system.crisisApplied = [];
            startEventPhase(state, 'crisis', 0);
            logEventStep(state, `=== Кризис: ${eventSet.crisis.title} ===`);
            logEventStep(state, eventSet.crisis.text);
            return true;
        }
        system.crisisStatus = 'not_triggered';
        logEventStep(state, 'В этом раунде кризис не начинается.');
        return false;
    }

    if (state.round === 3 && system.crisisStatus === 'active' && system.crisisStage === 1) {
        startEventPhase(state, 'crisis', 1);
        logEventStep(state, `=== Кризис продолжается: ${eventSet.crisis.stages[1].title} ===`);
        return true;
    }

    if (state.round === 4 && system.crisisStatus === 'active' && system.crisisStage >= 2) {
        startEventPhase(state, 'crisis', 2);
        logEventStep(state, `=== Развязка кризиса: ${eventSet.crisis.title} ===`);
        return true;
    }

    if (state.round === 5 && !system.signalDone) {
        startEventPhase(state, 'signal', 0);
        logEventStep(state, `=== Сигнал извне: ${eventSet.signal.title} ===`);
        logEventStep(state, eventSet.signal.text);
        return true;
    }

    if (state.round === 6 && !system.outingDone) {
        startEventPhase(state, 'outing', 0);
        logEventStep(state, `=== Вылазка: ${eventSet.outing.title} ===`);
        logEventStep(state, eventSet.outing.text);
        return true;
    }

    return false;
}

function resumeAfterRoundEvents(state) {
    if (state.players.filter(player => player.alive).length <= state.survivorsTarget) {
        endGame(state);
        return;
    }
    if (state.voteRounds.includes(state.round)) startVoteRound(state);
    else nextRound(state);
}

function choiceById(options, optionId) {
    return toArray(options).find(option => option.id === optionId) || null;
}

function resolveCrisisContinuationChoice(state, current, payload, random) {
    const card = eventCardForState(state, 'crisis');
    const system = state.eventSystem;
    const stageCard = card.stages[current.stage];
    const option = stageCard ? choiceById(stageCard.options, String(payload.optionId || '')) : null;
    if (!option) return fail('Выберите вариант действий.');
    if (!canAffordEffects(state, option.effects)) return fail('Недостаточно ресурсов для этого варианта.');
    const equipmentResult = parseEquipmentCount(state, payload.equipment, card.equipmentMaxPerStage);
    if (!equipmentResult.ok) return equipmentResult;

    const optionDelta = applyBunkerEffects(state, option.effects);
    recordCrisisApplied(state, optionDelta);
    if (equipmentResult.count > 0) {
        const equipmentDelta = applyBunkerEffects(state, { equipment: -equipmentResult.count });
        recordCrisisApplied(state, equipmentDelta);
        system.crisisEquipment += equipmentResult.count;
    }
    system.crisisChoices.push(option.id);
    system.crisisStage += 1;
    const described = describeBunkerDelta(optionDelta);
    logEventStep(state, `Кризис «${card.title}» — выбор: «${option.label}».${described ? ` Последствия: ${described}.` : ''}`);
    system.current = null;
    resumeAfterRoundEvents(state);
    return { ok: true, state };
}

function resolveSignalOption(state, current, payload, random) {
    const card = eventCardForState(state, 'signal');
    const option = choiceById(card.options, String(payload.optionId || ''));
    if (!option) return fail('Выберите вариант ответа.');
    if (!canAffordEffects(state, option.effects)) return fail('Недостаточно ресурсов или снаряжения для этого варианта.');

    current.selection = { optionId: option.id, team: [], equipmentSpent: 0 };
    const optionDelta = applyBunkerEffects(state, option.effects || {});
    const extraChanges = changesFromBunkerDelta(optionDelta);
    let result;
    if (option.chance) {
        result = resolveRandomOutcome(
            state, current, option.chance, 'signal', option.chance.baseChance,
            option.chance.modifiers || [], null, 0, 0, 0, extraChanges, random
        );
    } else {
        result = current.result;
        result.success = null;
        result.outcomeId = option.id;
        result.title = option.resultTitle || option.label;
        result.text = option.resultText || option.description;
        result.changes.push(...extraChanges);
        applyStateOutcome(state, current, { effects: {}, states: [], deaths: null }, random);
    }
    if (!result) return fail('Не удалось разыграть исход сигнала.');
    current.resolved = true;
    if (!current.pendingTreatments.length) current.step = 'result';
    else current.step = 'treatment';
    logEventStep(state, `Сигнал «${card.title}» — итог: ${result.title}. ${result.text}`);
    return { ok: true, state };
}

function resolveOutingSelection(state, current, payload, random) {
    const card = eventCardForState(state, 'outing');
    const alive = state.players.filter(player => player.alive);
    const required = Math.min(Math.max(1, Number(card.teamSize) || 1), alive.length);
    const team = toArray(payload.team).map(String);
    const uniqueTeam = [...new Set(team)];
    if (uniqueTeam.length !== team.length || team.length !== required) {
        return fail(`Выберите ровно ${required} участник(ов) вылазки.`);
    }
    if (team.some(uid => !alive.some(player => player.uid === uid))) {
        return fail('В вылазку можно отправить только живых игроков.');
    }
    const equipmentResult = parseEquipmentCount(state, payload.equipment, card.equipmentMax);
    if (!equipmentResult.ok) return equipmentResult;

    current.selection = { optionId: null, team: uniqueTeam.slice(), equipmentSpent: equipmentResult.count };
    let extraChanges = [];
    if (equipmentResult.count > 0) {
        extraChanges = changesFromBunkerDelta(applyBunkerEffects(state, { equipment: -equipmentResult.count }));
    }
    const result = resolveRandomOutcome(
        state, current, card, 'outing', card.baseChance, card.modifiers || [],
        current.selection.team, current.selection.equipmentSpent, card.equipmentBonus || 0,
        0, extraChanges, random
    );
    if (!result) return fail('Не удалось разыграть исход вылазки.');
    current.resolved = true;
    current.step = current.pendingTreatments.length ? 'treatment' : 'result';
    const teamNames = team.map(uid => (state.players.find(player => player.uid === uid) || {}).name).filter(Boolean);
    logEventStep(state, `Вылазка «${card.title}»: в путь отправились ${teamNames.join(', ')}. Итог: ${result.title}. ${result.text}`);
    return { ok: true, state };
}

function resolveCrisisOutcome(state, current, payload, random) {
    const card = eventCardForState(state, 'crisis');
    const system = state.eventSystem;
    const equipmentResult = parseEquipmentCount(state, payload.equipment, card.equipmentMaxPerStage);
    if (!equipmentResult.ok) return equipmentResult;
    let extraChanges = [];
    if (equipmentResult.count > 0) {
        extraChanges = changesFromBunkerDelta(applyBunkerEffects(state, { equipment: -equipmentResult.count }));
        system.crisisEquipment += equipmentResult.count;
    }
    let choiceBonus = 0;
    card.stages.forEach((stage, index) => {
        const chosen = choiceById(stage.options, system.crisisChoices[index]);
        if (chosen) choiceBonus += Number(chosen.chanceDelta) || 0;
    });
    const result = resolveRandomOutcome(
        state, current, {
            successOutcomes: card.successOutcomes,
            failureOutcomes: card.failureOutcomes
        },
        'crisis', card.baseChance, card.modifiers || [], null,
        system.crisisEquipment, card.equipmentBonus || 0, choiceBonus, extraChanges, random
    );
    if (!result) return fail('Не удалось разыграть исход кризиса.');
    system.crisisStatus = result.success ? 'resolved' : 'failed';
    system.crisisStage = 3;
    current.resolved = true;
    current.step = current.pendingTreatments.length ? 'treatment' : 'result';
    logEventStep(state, `Кризис «${card.title}» — итог: ${result.title}. ${result.text}`);
    return { ok: true, state };
}

function finishEventAfterResult(state) {
    const system = state.eventSystem;
    const current = system.current;
    if (!current || current.step !== 'result' || !current.resolved) {
        return fail('Сначала завершите развязку события.');
    }
    if (current.kind === 'signal') system.signalDone = true;
    if (current.kind === 'outing') system.outingDone = true;
    system.current = null;
    resumeAfterRoundEvents(state);
    return { ok: true, state };
}

export function handleEventAction(state, payload = {}, random = Math.random) {
    if (state.phase !== 'event' || !state.eventSystem.current) {
        return fail('Сейчас нет события.');
    }
    const current = state.eventSystem.current;
    if (current.step !== 'decision' || current.resolved) {
        return fail('Сейчас нельзя выбрать действие в событии.');
    }
    const action = String(payload.action || 'choose');

    if (current.kind === 'crisis') {
        if (current.stage >= 2) {
            if (action !== 'resolve') return fail('Для развязки кризиса запустите исход.');
            return resolveCrisisOutcome(state, current, payload, random);
        }
        if (action !== 'choose') return fail('Выберите вариант действий.');
        return resolveCrisisContinuationChoice(state, current, payload, random);
    }

    if (action !== 'choose') return fail('Выберите вариант.');
    if (current.kind === 'signal') return resolveSignalOption(state, current, payload, random);
    if (current.kind === 'outing') return resolveOutingSelection(state, current, payload, random);
    return fail('Неизвестный тип события.');
}

export function continueEvent(state) {
    if (state.phase !== 'event') return fail('Сейчас нет события.');
    return finishEventAfterResult(state);
}

export function skipCurrentEvent(state) {
    if (state.phase !== 'event' || !state.eventSystem.current) {
        return fail('Сейчас нет события для пропуска.');
    }
    const current = state.eventSystem.current;
    if (current.step !== 'decision' || current.resolved) {
        return fail('Событие уже разыграно — пропустить его нельзя.');
    }
    const system = state.eventSystem;
    const card = eventCardForState(state, current.kind);
    if (current.kind === 'crisis') {
        rollbackCrisisEffects(state);
        system.crisisStatus = 'skipped';
        system.crisisStage = 3;
    } else if (current.kind === 'signal') {
        system.signalDone = true;
    } else if (current.kind === 'outing') {
        system.outingDone = true;
    }
    system.current = null;
    logEventStep(state, `${EVENT_KIND_LABELS[current.kind]} «${card.title}» пропущен(а) хостом. Последствия отменены.`);
    resumeAfterRoundEvents(state);
    return { ok: true, state };
}

export function decideStateTreatment(state, payload = {}) {
    if (state.phase !== 'event' || !state.eventSystem.current) {
        return fail('Сейчас нет события.');
    }
    const current = state.eventSystem.current;
    if (current.step !== 'treatment') return fail('Сейчас не требуется решение о лечении.');
    const index = Number(payload.index);
    if (!Number.isInteger(index) || index < 0 || index >= current.pendingTreatments.length) {
        return fail('Состояние для решения не найдено.');
    }
    const pending = current.pendingTreatments[index];
    const stateEvent = current.result.stateEvents[pending.index];
    const definition = getScenarioStateDefinition(state.scenarioId, pending.stateId);
    const target = state.players.find(player => player.uid === pending.playerUid);
    if (!stateEvent || !definition || !target) return fail('Состояние не найдено.');
    const accept = payload.accept === true || payload.accept === 'true';

    if (accept) {
        const cost = definition.treatment;
        if (!cost) return fail('Это состояние нельзя вылечить.');
        if (!canAffordEffects(state, { resources: { [cost.resource]: -cost.amount } })) {
            return fail('Недостаточно ресурсов для лечения.');
        }
        const treatmentDelta = applyBunkerEffects(state, { resources: { [cost.resource]: -cost.amount } });
        current.result.changes.push(...changesFromBunkerDelta(treatmentDelta));
        target.states = toArray(target.states).filter(active =>
            !(active.id === pending.stateId && active.source === pending.source)
        );
        stateEvent.treated = true;
        logEventStep(state, `Состояние «${definition.name}» у ${target.name} вылечено.`);
    } else {
        stateEvent.treated = false;
        logEventStep(state, `${target.name} остаётся с состоянием «${definition.name}».`);
    }
    current.pendingTreatments.splice(index, 1);
    if (!current.pendingTreatments.length) current.step = 'result';
    return { ok: true, state };
}

function removePendingTreatmentsFor(state, uid) {
    const current = state.eventSystem && state.eventSystem.current;
    if (!current || !Array.isArray(current.pendingTreatments)) return;
    current.pendingTreatments = current.pendingTreatments.filter(item => item.playerUid !== uid);
    if (current.step === 'treatment' && current.pendingTreatments.length === 0) {
        current.step = 'result';
    }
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
    const eventsEnabled = settings.eventsEnabled !== false;
    const parsedCrisisChance = Number(settings.crisisChance);
    const crisisChance = clamp(
        Math.round(Number.isFinite(parsedCrisisChance) ? parsedCrisisChance : DEFAULT_CRISIS_CHANCE),
        0,
        100
    );
    const eventSet = getScenarioEventSet(scenario.id);

    state.status = 'playing';
    state.phase = 'story';
    state.scenarioId = scenario.id;
    state.settings = {
        survivors: survivorsTarget,
        maxPlayers: MAX_PLAYERS,
        voteMode,
        generation,
        eventsEnabled,
        crisisChance
    };
    state.survivorsTarget = survivorsTarget;
    let generated;
    try {
        generated = generatePlayers(entries, scenario, generation, survivorsTarget);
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
    state.bunker = {
        resources: Object.assign({}, scenario.startResources || {}),
        stability: 0,
        threat: eventsEnabled && eventSet ? clamp(Number(eventSet.initialThreat) || 0, 0, MAX_THREAT) : 0,
        equipment: eventsEnabled && eventSet ? clamp(Number(eventSet.initialEquipment) || 0, 0, MAX_EQUIPMENT) : 0
    };
    state.eventSystem = createEventSystem();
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
        p.states = [];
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
    addLog(state, `Должно остаться в бункере: ${survivorsTarget}.`, 'info');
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

function finishRevealPhase(state, random = Math.random) {
    state.currentUid = null;
    if (state.players.filter(p => p.alive).length <= state.survivorsTarget) {
        endGame(state);
        return;
    }
    if (maybeOpenScheduledEvent(state, random)) return;
    resumeAfterRoundEvents(state);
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

export function revealTrait(state, uid, key, customValue, random = Math.random) {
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
    advanceAfterActor(state, uid, random);
    return { ok: true, state };
}

function advanceAfterActor(state, uid, random = Math.random) {
    const index = state.players.findIndex(p => p.uid === uid);
    for (let step = 1; step <= state.players.length; step++) {
        const candidate = state.players[(index + step) % state.players.length];
        if (candidate.alive && !candidate.acted && hasUnrevealed(candidate)) {
            state.currentUid = candidate.uid;
            return;
        }
    }
    finishRevealPhase(state, random);
}

// Хост может пропустить ход игрока, который отключился и не отвечает.
// Пропуск не раскрывает характеристики и не добавляет голос.
export function skipCurrentActor(state, random = Math.random) {
    if (state.phase === 'reveal') {
        const player = state.players.find(p => p.uid === state.currentUid);
        if (!player) return { ok: false, error: 'Нет активного игрока.' };
        player.acted = true;
        addLog(state, `${player.name} пропускает ход (нет ответа).`, 'reveal');
        advanceAfterActor(state, player.uid, random);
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

    if (uid !== state.hostUid) {
        return { ok: false, error: 'Решение выбывших вносит хост.' };
    }
    if (!state.deciderCandidates || !state.deciderCandidates.includes(targetUid)) {
        return { ok: false, error: 'Можно выбрать только одного из лидеров.' };
    }

    const target = state.players.find(p => p.uid === targetUid);
    if (!target) return { ok: false, error: 'Кандидат не найден.' };

    state.votes[targetUid] = (Number(state.votes[targetUid]) || 0) + 1;
    addLog(state, `🗳️ Хост внёс решение выбывших: общий решающий голос за ${target.name}.`, 'vote');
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
            `🎴 «${card.name}»: ${player.name} выбывает из игры, возраст всех игроков ${shift > 0 ? 'увеличился' : 'уменьшился'} на ${Math.abs(shift)} лет.${shift < 0 ? ` Возраст не может стать ниже ${MIN_AGE} лет.` : ''}`,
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
    if (options.death) {
        addLog(state, `☠️ ${player.name} погиб(ла). Смерть засчитана в ближайшее голосование.`, 'elimination');
    } else if (options.hostExpelled) {
        addLog(state, `👑 Хост досрочно изгнал(а) ${player.name} из бункера. Изгнание засчитано в ближайшее голосование.`, 'elimination');
    } else {
        addLog(state, `❌ ${player.name} изгнан(а) из бункера.`, 'elimination');
    }
    const scenario = getScenario(state.scenarioId);
    const lostRoom = gatedRooms(scenario).find(room => state.roomAssignments && state.roomAssignments[room.id] === uid);
    if (lostRoom) {
        addLog(state, `🔑 Вместе с ${player.name} потерян личный допуск в комнату «${lostRoom.name}». Она останется закрытой навсегда: замены хранителю нет.`, 'room');
    }
    removePendingTreatmentsFor(state, uid);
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
        return { ok: false, error: 'В бункере уже осталось нужное число игроков.' };
    }

    const votingPhase = ['vote', 'vote-result', 'decider'].includes(state.phase);
    consumeDeathQuota(state);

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
    const bunker = state.bunker || normalizeBunkerState(null, state);
    const eventSystemEnabled = !!(state.settings && state.settings.eventsEnabled);
    const useLiveBunker = eventSystemEnabled && !!state.bunker;
    const final = {
        scenarioId: state.scenarioId,
        base: Object.assign({}, state.baseResources),
        baseStability: state.baseStability,
        resources: useLiveBunker ? Object.assign({}, bunker.resources) : Object.assign({}, state.baseResources),
        stability: useLiveBunker ? (Number(bunker.stability) || 0) : (Number(state.baseStability) || 0),
        eventSystemEnabled,
        threat: eventSystemEnabled ? clamp(Math.round(Number(bunker.threat) || 0), 0, MAX_THREAT) : 0,
        equipment: eventSystemEnabled ? clamp(Math.round(Number(bunker.equipment) || 0), 0, MAX_EQUIPMENT) : 0,
        traitEntries: [],
        stateEntries: [],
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
        survivorCount: 0,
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
    final.survivorCount = survivors.length;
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

    survivors.forEach(player => {
        toArray(player.states).forEach(activeState => {
            const definition = getScenarioStateDefinition(state.scenarioId, activeState.id);
            if (!definition || !effectsNotEmpty(definition.effects)) return;
            mergeEffects(final.resources, definition.effects);
            final.stability += Number(definition.effects.stability) || 0;
            final.stateEntries.push({
                source: player.name,
                sourceType: 'state',
                field: 'state',
                fieldLabel: 'Состояние',
                label: definition.name,
                effects: Object.assign({}, definition.effects)
            });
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
                // При включённых событиях свободные комнаты уже добавлены
                // в видимые запасы при обнаружении. Без событий сохраняется
                // прежний расчёт: учитываются все открытые к финалу комнаты.
                if (!eventSystemEnabled || room.locked || room.broken) {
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
                }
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
            fieldLabel: card.trigger === 'entry' ? 'Условие остаться' : 'Условие изгнания',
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

function failUnfinishedCrisisOnEnd(state) {
    const system = state.eventSystem;
    if (!system || !state.settings || !state.settings.eventsEnabled) return;
    if (system.crisisStatus !== 'active') return;
    const set = getScenarioEventSet(state.scenarioId);
    const early = set && set.crisis ? set.crisis.earlyFailure : null;
    const delta = applyBunkerEffects(state, early || {});
    system.crisisStatus = 'failed';
    system.crisisStage = 3;
    const described = describeBunkerDelta(delta);
    addLog(state, `Незавершённый кризис «${set.crisis.title}» считается проваленным.${described ? ` Последствия: ${described}.` : ''}`, 'event');
}

export function endGame(state) {
    if (state.phase === 'ended') return { ok: true, state };

    failUnfinishedCrisisOnEnd(state);
    if (state.eventSystem) state.eventSystem.current = null;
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
    addLog(state, `=== Игра окончена. Остались в бункере: ${survivors.map(p => p.name).join(', ') || 'никто'} ===`, 'title');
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

    const states = toArray(player.states).map(active => {
        const definition = getScenarioStateDefinition(state.scenarioId, active.id);
        if (!definition) return null;
        return {
            id: active.id,
            source: active.source,
            name: definition.name,
            desc: definition.desc,
            effectText: definition.effectText,
            treatment: definition.treatment || null
        };
    }).filter(Boolean);

    return {
        uid: player.uid,
        name: player.name,
        seat: player.seat,
        alive: player.alive,
        isHost: player.uid === state.hostUid,
        revealed: Object.assign({}, player.revealed),
        states,
        values
    };
}

function publicChoice(option) {
    return {
        id: option.id,
        label: option.label,
        description: option.description || '',
        riskText: option.riskText || '',
        equipmentCost: option.effects && option.effects.equipment < 0
            ? Math.abs(Number(option.effects.equipment) || 0)
            : 0
    };
}

function buildPublicEvent(state) {
    const system = state.eventSystem;
    const current = system && system.current;
    if (state.phase !== 'event' || !current) return null;
    const kind = current.kind;
    const card = getScenarioEventCard(state.scenarioId, kind);
    if (!card) return null;

    const event = {
        kind,
        kicker: EVENT_KIND_LABELS[kind] || 'Событие',
        title: card.title,
        text: card.text,
        stageTitle: '',
        riskText: card.riskText || '',
        step: current.step,
        stage: current.stage,
        resolved: !!current.resolved,
        options: [],
        canChoose: current.step === 'decision' && !current.resolved,
        canSkip: current.step === 'decision' && !current.resolved,
        equipment: {
            available: Math.max(0, Number(state.bunker.equipment) || 0),
            max: 0
        },
        teamSize: 0,
        selection: null,
        pendingTreatments: [],
        result: current.result ? {
            title: current.result.title,
            text: current.result.text,
            success: current.result.success,
            changes: current.result.changes,
            stateEvents: current.result.stateEvents,
            deaths: current.result.deaths
        } : null
    };

    if (kind === 'crisis') {
        event.riskText = card.riskText || '';
        if (current.stage < 2) {
            const stage = card.stages[current.stage];
            event.stageTitle = stage.title;
            event.text = stage.text;
            event.options = stage.options.map(publicChoice);
            event.equipment.max = Math.min(
                Math.max(0, Number(card.equipmentMaxPerStage) || 0),
                event.equipment.available
            );
        } else {
            event.stageTitle = 'Развязка кризиса';
            event.text = 'Основные решения приняты. Осталось узнать, удалось ли удержать ситуацию под контролем.';
            event.equipment.max = Math.min(
                Math.max(0, Number(card.equipmentMaxPerStage) || 0),
                event.equipment.available
            );
        }
    } else if (kind === 'signal') {
        event.options = card.options.map(publicChoice);
    } else if (kind === 'outing') {
        event.teamSize = Math.min(Math.max(1, Number(card.teamSize) || 1), Math.max(1, state.players.filter(p => p.alive).length));
        event.equipment.max = Math.min(
            Math.max(0, Number(card.equipmentMax) || 0),
            event.equipment.available
        );
    }

    if (current.selection) {
        event.selection = {
            team: toArray(current.selection.team).map(uid => {
                const player = state.players.find(p => p.uid === uid);
                return { uid, name: player ? player.name : uid };
            }),
            equipmentSpent: Number(current.selection.equipmentSpent) || 0
        };
    }

    event.pendingTreatments = toArray(current.pendingTreatments).map((pending, index) => {
        const stateEvent = current.result.stateEvents[pending.index];
        if (!stateEvent) return null;
        const canTreat = stateEvent.treatment && stateEvent.treatment.resource
            ? (Number(state.bunker.resources[stateEvent.treatment.resource]) || 0) >= (Number(stateEvent.treatment.amount) || 0)
            : false;
        return {
            index,
            playerUid: pending.playerUid,
            stateId: pending.stateId,
            playerName: stateEvent.playerName,
            stateName: stateEvent.stateName,
            desc: stateEvent.desc,
            effectText: stateEvent.effectText,
            treatment: stateEvent.treatment,
            treatmentLabel: stateEvent.treatment && RESOURCE_META[stateEvent.treatment.resource]
                ? RESOURCE_META[stateEvent.treatment.resource].label
                : '',
            canTreat: !!canTreat
        };
    }).filter(Boolean);
    event.options.forEach(option => {
        option.available = !(Number(option.equipmentCost) > Number(event.equipment.available));
    });

    return event;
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
        bunker: {
            resources: Object.assign({}, state.bunker.resources),
            stability: Number(state.bunker.stability) || 0,
            threat: Number(state.bunker.threat) || 0,
            equipment: Number(state.bunker.equipment) || 0
        },
        event: buildPublicEvent(state),
        activeCrisis: state.settings && state.settings.eventsEnabled && state.eventSystem.crisisStatus === 'active'
            ? {
                title: (getScenarioEventSet(state.scenarioId) || {}).crisis
                    ? getScenarioEventSet(state.scenarioId).crisis.title
                    : 'Кризис',
                stage: Number(state.eventSystem.crisisStage) || 0
            }
            : null,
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
        isDecider: state.phase === 'decider' && uid === state.hostUid,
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
    const random = typeof options.random === 'function' ? options.random : Math.random;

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
        return revealTrait(state, uid, String(payload.key || ''), payload.value, random);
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
        return skipCurrentActor(state, random);
    }

    if (type === 'expel') {
        if (!isHost) return fail('Досрочно изгнать игрока может только хост.');
        return hostExpel(state, String(payload.targetUid || ''));
    }

    if (type === 'continue') {
        if (!isHost) return fail('Продолжить может только хост.');
        if (state.phase === 'event') return continueEvent(state);
        return resolveVoteResults(state);
    }

    if (type === 'event') {
        if (!isHost) return fail('Выбор в событии делает только хост.');
        return handleEventAction(state, payload, random);
    }

    if (type === 'treat') {
        if (!isHost) return fail('Решение о лечении принимает только хост.');
        return decideStateTreatment(state, payload);
    }

    if (type === 'skip-event') {
        if (!isHost) return fail('Пропустить событие может только хост.');
        return skipCurrentEvent(state);
    }

    return fail('Неизвестная команда.');
}
