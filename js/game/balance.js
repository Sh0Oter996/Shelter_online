'use strict';

// ============================================================================
//  ИНТЕГРАЛЬНЫЙ БАЛАНС КОНЦОВОК
//  У каждого сценария своя формула. Все параметры нормализуются к 0…1,
//  умножаются на веса (их сумма равна 1) и дают итоговый балл 0…100.
//  Цели ресурсов, поправка стабильности и пороги зависят от числа выживших;
//  критическая характеристика любого выжившего принудительно даёт bad-финал.
// ============================================================================

import {
    RESOURCE_META,
    REFERENCE_SURVIVORS,
    MIN_SURVIVORS,
    MAX_SURVIVORS
} from '../config.js';
import { getScenario, getCatastrophicTraits } from '../scenarios/index.js';
import { clamp, toArray } from '../utils.js';

export const MAX_SCORE = 100;
export const STABILITY_MIN = -5;
export const STABILITY_MAX = 5;
export const EVENT_THREAT_WEIGHT = 0.03;
export const EVENT_EQUIPMENT_WEIGHT = 0.02;
export const EVENT_THREAT_MAX = 10;
export const EVENT_EQUIPMENT_TARGET = 3;

export function survivorCountFromFinal(final) {
    const explicit = final && final.survivorCount != null ? Number(final.survivorCount) : NaN;
    const profileCount = toArray(final && final.survivorProfiles).length;
    const raw = Number.isFinite(explicit) ? explicit : (profileCount || REFERENCE_SURVIVORS);
    return clamp(Math.round(raw), MIN_SURVIVORS, MAX_SURVIVORS);
}

export function resourceTargetFor(baseTarget, survivors, exponent) {
    const scale = Math.pow(survivors / REFERENCE_SURVIVORS, Math.max(0, Number(exponent) || 0));
    return Math.max(1, round1((Number(baseTarget) || 1) * scale));
}

export function thresholdsFor(scenario, survivors) {
    const spec = scenario && scenario.balance;
    const bySurvivors = spec && spec.normalization && spec.normalization.thresholdsBySurvivors;
    const selected = bySurvivors && (bySurvivors[survivors] || bySurvivors[String(survivors)]);
    const source = selected || (spec && spec.thresholds) || {};
    return {
        good: Number(source.good),
        bad: Number(source.bad)
    };
}

const CATASTROPHIC_PROFILE_FIELDS = [
    { field: 'profession', section: 'profession', fieldLabel: 'Профессия' },
    { field: 'health', section: 'health', fieldLabel: 'Здоровье' },
    { field: 'hobby', section: 'hobby', fieldLabel: 'Хобби' },
    { field: 'phobia', section: 'phobia', fieldLabel: 'Фобия' },
    { field: 'skill', section: 'skill', fieldLabel: 'Навык' },
    { field: 'character', section: 'character', fieldLabel: 'Характер' },
    { field: 'luggage1', section: 'luggage', fieldLabel: 'Багаж 1' },
    { field: 'luggage2', section: 'luggage', fieldLabel: 'Багаж 2' },
    { field: 'fact1', section: 'fact', fieldLabel: 'Факт 1' },
    { field: 'fact2', section: 'fact', fieldLabel: 'Факт 2' }
];

export function findCriticalSurvivors(scenario, final) {
    if (!scenario || !final) return [];
    const catastrophic = getCatastrophicTraits(scenario);
    const survivors = toArray(final.survivorProfiles);
    const found = [];

    survivors.forEach((player, index) => {
        CATASTROPHIC_PROFILE_FIELDS.forEach(spec => {
            const criticalValues = toArray(catastrophic[spec.section]);
            const trait = player && player[spec.field];
            if (!trait || !criticalValues.includes(trait)) return;
            found.push({
                uid: player.uid || `survivor-${index + 1}`,
                name: player.name || `Игрок ${index + 1}`,
                field: spec.field,
                fieldLabel: spec.fieldLabel,
                trait
            });
        });
    });

    return found;
}

function round1(value) {
    return Math.round(value * 10) / 10;
}

function signed(value) {
    return value > 0 ? `+${value}` : String(value);
}

function matchesKeyGroup(player, group) {
    if (!player || !group) return false;
    if ((group.professions || []).includes(player.profession)) return true;
    if ((group.skills || []).includes(player.skill)) return true;
    if ((group.facts || []).includes(player.fact1)) return true;
    if ((group.facts || []).includes(player.fact2)) return true;
    return false;
}

export function balanceWeightTotal(scenario) {
    const spec = scenario && scenario.balance;
    if (!spec) return 0;
    const resourceTotal = Object.values(spec.resourceWeights || {})
        .reduce((sum, value) => sum + (Number(value) || 0), 0);
    const keyTotal = toArray(spec.keyTraits)
        .reduce((sum, group) => sum + (Number(group && group.weight) || 0), 0);
    return resourceTotal +
        (Number(spec.stabilityWeight) || 0) +
        (Number(spec.roomsWeight) || 0) +
        keyTotal;
}

function makeComponent(source) {
    const weight = Math.max(0, Number(source.weight) || 0);
    const ratio = clamp(Number(source.ratio) || 0, 0, 1);
    const points = round1(weight * ratio * MAX_SCORE);
    const maxPoints = round1(weight * MAX_SCORE);
    return {
        ...source,
        weight,
        ratio: round1(ratio * 1000) / 1000,
        points,
        maxPoints,
        lostPoints: round1(Math.max(0, maxPoints - points))
    };
}

export function computeIntegratedBalance(scenario, final) {
    if (!scenario || !scenario.balance) {
        throw new Error('У сценария не заданы параметры баланса.');
    }

    const spec = scenario.balance;
    const normalization = spec.normalization || {};
    const survivorCount = survivorCountFromFinal(final);
    const resourceScaleExponent = Math.max(0, Number(normalization.resourceScaleExponent) || 0);
    const resourceScale = Math.pow(survivorCount / REFERENCE_SURVIVORS, resourceScaleExponent);
    const resources = (final && final.resources) || {};
    const components = [];
    let normalizedTotal = 0;
    const eventSystemEnabled = !!(final && final.eventSystemEnabled);
    const eventWeightTotal = eventSystemEnabled
        ? EVENT_THREAT_WEIGHT + EVENT_EQUIPMENT_WEIGHT
        : 0;
    const baseWeightScale = 1 - eventWeightTotal;

    // 1. Ресурсы: вклад = вес × min(фактическое значение / цель, 1).
    Object.keys(RESOURCE_META).forEach(key => {
        const weight = (Number(spec.resourceWeights && spec.resourceWeights[key]) || 0) * baseWeightScale;
        if (weight <= 0) return;
        const baseTarget = Math.max(1, Number(spec.resourceTargets && spec.resourceTargets[key]) || 1);
        const target = resourceTargetFor(baseTarget, survivorCount, resourceScaleExponent);
        const value = Math.max(0, Number(resources[key]) || 0);
        const ratio = clamp(value / target, 0, 1);
        normalizedTotal += weight * ratio;
        const meta = RESOURCE_META[key];
        components.push(makeComponent({
            id: `resource.${key}`,
            group: 'resources',
            kind: 'resource',
            resource: key,
            label: meta.label,
            icon: meta.icon,
            value,
            baseTarget,
            target,
            ratio,
            weight,
            detail: `${value} из ${target}`
        }));
    });

    // 2. Стабильность: диапазон −5…+5 переводится в 0…1. Дополнительные
    //    выжившие обычно усиливают сумму эффектов, поэтому вводится
    //    поправка на ожидаемый прирост, зависящая от их числа.
    const stabilityWeight = (Number(spec.stabilityWeight) || 0) * baseWeightScale;
    let stabilityAdjustment = 0;
    if (stabilityWeight > 0) {
        const rawStability = clamp(Math.round(Number(final && final.stability) || 0), STABILITY_MIN, STABILITY_MAX);
        const offsetPerExtra = Number(normalization.stabilityOffsetPerExtra) || 0;
        const extraSurvivors = Math.max(0, survivorCount - REFERENCE_SURVIVORS);
        stabilityAdjustment = round1(-extraSurvivors * offsetPerExtra);
        const stability = clamp(round1(rawStability + stabilityAdjustment), STABILITY_MIN, STABILITY_MAX);
        const ratio = (stability - STABILITY_MIN) / (STABILITY_MAX - STABILITY_MIN);
        normalizedTotal += stabilityWeight * ratio;
        const adjustmentText = Math.abs(stabilityAdjustment) > 0.05
            ? `, поправка на S ${signed(stabilityAdjustment)}`
            : '';
        components.push(makeComponent({
            id: 'stability',
            group: 'stability',
            kind: 'stability',
            label: 'Стабильность',
            icon: 'stability',
            value: stability,
            rawValue: rawStability,
            adjustment: stabilityAdjustment,
            target: STABILITY_MAX,
            ratio,
            weight: stabilityWeight,
            detail: `баланс ${signed(rawStability)}${adjustmentText}`
        }));
    }

    // 3. Открытые комнаты: доля открытых комнат с учётом их значимости.
    const roomsWeight = (Number(spec.roomsWeight) || 0) * baseWeightScale;
    const rooms = toArray(scenario.rooms);
    if (roomsWeight > 0) {
        const openedIds = new Set(toArray(final && final.openedRoomIds).map(String));
        const openedNames = new Set(toArray(final && final.openedRoomNames).map(String));
        const openedRooms = [];
        const closedRooms = [];
        let openedValue = 0;
        let totalValue = 0;

        rooms.forEach(room => {
            const roomValue = Math.max(0, Number(room.balanceValue) || 1);
            totalValue += roomValue;
            const opened = openedIds.has(String(room.id)) || openedNames.has(String(room.name));
            if (opened) {
                openedValue += roomValue;
                openedRooms.push({ id: room.id, name: room.name, value: roomValue });
            } else {
                closedRooms.push({ id: room.id, name: room.name, value: roomValue });
            }
        });

        const ratio = totalValue > 0 ? clamp(openedValue / totalValue, 0, 1) : 0;
        normalizedTotal += roomsWeight * ratio;
        components.push(makeComponent({
            id: 'rooms',
            group: 'rooms',
            kind: 'rooms',
            label: 'Открытые комнаты',
            icon: 'rooms',
            value: openedRooms.length,
            target: rooms.length,
            ratio,
            weight: roomsWeight,
            detail: `${openedRooms.length} из ${rooms.length} комнат`,
            openedRoomNames: openedRooms.map(room => room.name),
            closedRoomNames: closedRooms.map(room => room.name),
            openedValue,
            totalValue
        }));
    }

    // 4. Ключевые люди: наличие выживших с нужной профессией, навыком
    //    или фактом. Если в группе несколько человек, нужные роли считаются
    //    по отдельности. Отсутствие группы даёт ноль баллов за её вес.
    const survivors = toArray(final && final.survivorProfiles);
    toArray(spec.keyTraits).forEach(group => {
        const weight = Math.max(0, Number(group && group.weight) || 0) * baseWeightScale;
        if (weight <= 0) return;
        const need = Math.max(1, Number(group.need) || 1);
        const matched = survivors.filter(player => matchesKeyGroup(player, group));
        const ratio = clamp(matched.length / need, 0, 1);
        normalizedTotal += weight * ratio;
        components.push(makeComponent({
            id: `specialist.${group.id}`,
            group: 'specialists',
            kind: 'specialist',
            keyGroupId: group.id,
            label: group.label,
            icon: 'specialists',
            value: matched.length,
            target: need,
            ratio,
            weight,
            detail: `${matched.length} из ${need}`,
            matchedNames: matched.map(player => player.name),
            met: matched.length >= need
        }));
    });

    // 5. Угроза и оставшееся снаряжение включаются только вместе с событиями.
    // Веса малые, а базовые категории пропорционально уменьшаются, поэтому
    // сумма весов по-прежнему равна единице.
    if (eventSystemEnabled) {
        const threat = clamp(Math.round(Number(final.threat) || 0), 0, EVENT_THREAT_MAX);
        const threatRatio = clamp((EVENT_THREAT_MAX - threat) / EVENT_THREAT_MAX, 0, 1);
        normalizedTotal += EVENT_THREAT_WEIGHT * threatRatio;
        components.push(makeComponent({
            id: 'threat',
            group: 'events',
            kind: 'threat',
            label: 'Угроза',
            icon: 'alert',
            value: threat,
            target: EVENT_THREAT_MAX,
            ratio: threatRatio,
            weight: EVENT_THREAT_WEIGHT,
            detail: `${threat} из ${EVENT_THREAT_MAX}`
        }));

        const equipmentValue = Math.max(0, Math.round(Number(final.equipment) || 0));
        const equipmentRatio = clamp(equipmentValue / EVENT_EQUIPMENT_TARGET, 0, 1);
        normalizedTotal += EVENT_EQUIPMENT_WEIGHT * equipmentRatio;
        components.push(makeComponent({
            id: 'equipment',
            group: 'events',
            kind: 'equipment',
            label: 'Снаряжение',
            icon: 'bag',
            value: equipmentValue,
            target: EVENT_EQUIPMENT_TARGET,
            ratio: equipmentRatio,
            weight: EVENT_EQUIPMENT_WEIGHT,
            detail: `${equipmentValue} из ${EVENT_EQUIPMENT_TARGET}`
        }));
    }

    const rawScore = normalizedTotal * MAX_SCORE;
    const score = round1(rawScore);
    const thresholds = thresholdsFor(scenario, survivorCount);

    // Сравниваем уже округлённый балл: именно его видит игрок, поэтому
    // «61 из 100» при пороге 61 всегда означает хорошую концовку.
    let type = 'neutral';
    if (Number.isFinite(thresholds.good) && score >= thresholds.good) type = 'good';
    else if (Number.isFinite(thresholds.bad) && score < thresholds.bad) type = 'bad';
    const scoreType = type;

    const critical = findCriticalSurvivors(scenario, final);
    const forcedByCritical = critical.length > 0;
    if (forcedByCritical) type = 'bad';

    const endings = scenario.endings || {};
    const info = forcedByCritical
        ? (endings.critical || endings.bad || { title: 'Финал', text: '' })
        : (endings[type] || { title: 'Финал', text: '' });
    return {
        type,
        title: info.title,
        text: info.text,
        critical,
        forcedByCritical,
        balance: {
            score,
            maxScore: MAX_SCORE,
            survivorCount,
            resourceTargetScale: Math.round(resourceScale * 1000) / 1000,
            stabilityAdjustment,
            resourceScaleExponent,
            stabilityOffsetPerExtra: Number(normalization.stabilityOffsetPerExtra) || 0,
            thresholds,
            scoreType,
            forcedByCritical,
            components
        }
    };
}

export function evaluateEnding(final) {
    const scenario = getScenario(final && final.scenarioId);
    if (!scenario) return { type: 'neutral', title: 'Финал', text: '', critical: [], forcedByCritical: false, balance: null };
    return computeIntegratedBalance(scenario, final);
}
