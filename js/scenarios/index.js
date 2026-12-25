'use strict';

// Реестр сценариев. Базовые пулы и эффекты живут в config.js, а каждый
// сценарий добавляет к ним только свои тематические характеристики.

import {
    POOLS,
    LUGGAGE_POOL,
    FACT_POOL,
    PROFESSION_EFFECTS,
    SKILL_EFFECTS,
    LUGGAGE_EFFECTS,
    FACT_EFFECTS,
    CATASTROPHIC_TRAITS
} from '../config.js';

import nuclear from './nuclear.js';
import pandemic from './pandemic.js';
import flood from './flood.js';
import ai from './ai.js';
import zombie from './zombie.js';
import volcano from './volcano.js';
import alien from './alien.js';
import frost from './frost.js';

export const SCENARIOS = Object.freeze([
    nuclear, pandemic, flood, ai, zombie, volcano, alien, frost
]);

export function getScenario(id) {
    return SCENARIOS.find(scenario => scenario.id === id) || null;
}

const THEME_SECTIONS = {
    profession: {
        themeKey: 'professions',
        pool: POOLS.profession,
        effects: PROFESSION_EFFECTS
    },
    skill: {
        themeKey: 'skills',
        pool: POOLS.skill,
        effects: SKILL_EFFECTS
    },
    luggage: {
        themeKey: 'luggage',
        pool: LUGGAGE_POOL,
        effects: LUGGAGE_EFFECTS
    },
    fact: {
        themeKey: 'facts',
        pool: FACT_POOL,
        effects: FACT_EFFECTS
    }
};

export const THEMATIC_SECTIONS = Object.freeze(Object.keys(THEME_SECTIONS));

function thematicMap(scenario, section) {
    const spec = THEME_SECTIONS[section];
    const thematic = scenario && scenario.thematic;
    return spec && thematic && thematic[spec.themeKey] ? thematic[spec.themeKey] : {};
}

// Базовый пул + ключи тематического пула текущего сценария.
export function getScenarioPool(scenario, section) {
    const spec = THEME_SECTIONS[section];
    if (!spec) return [];
    return Array.from(new Set([
        ...spec.pool,
        ...Object.keys(thematicMap(scenario, section))
    ]));
}

// Эффект характеристики с учётом тематических дополнений сценария.
export function getScenarioTraitEffects(scenario, section, value) {
    const spec = THEME_SECTIONS[section];
    if (!spec || value == null) return {};
    const themed = thematicMap(scenario, section);
    if (Object.prototype.hasOwnProperty.call(themed, value)) {
        return themed[value] || {};
    }
    return spec.effects[value] || {};
}

export function isThematicTrait(scenario, section, value) {
    return Object.prototype.hasOwnProperty.call(thematicMap(scenario, section), value);
}

// Общий катастрофический пул из config.js плюс тематические дополнения
// конкретного сценария. Ключи совпадают с секциями тематических пулов:
// profession, skill, luggage, fact, а также health, hobby, phobia, character.
export function getCatastrophicTraits(scenario) {
    const result = {};
    Object.keys(CATASTROPHIC_TRAITS).forEach(section => {
        result[section] = [...CATASTROPHIC_TRAITS[section]];
    });
    const extra = scenario && scenario.catastrophic && typeof scenario.catastrophic === 'object'
        ? scenario.catastrophic
        : {};
    Object.keys(extra).forEach(section => {
        const values = Array.isArray(extra[section]) ? extra[section] : [];
        result[section] = Array.from(new Set([...(result[section] || []), ...values]));
    });
    return result;
}
//