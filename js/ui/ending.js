'use strict';

// Финальный экран показывает только самое важное: исход, текст концовки,
// интегральный балл и крупнейшие плюсы/минусы формулы. Подробный расчёт
// остаётся в state.final и не перегружает интерфейс.

import { escapeHtml, toArray } from '../utils.js';
import { icon } from './icons.js';

const VERDICT_LABELS = {
    good: 'Хорошая концовка',
    neutral: 'Нейтральная концовка',
    bad: 'Плохая концовка'
};

function trimNumber(value) {
    const rounded = Math.round((Number(value) || 0) * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function plus(value) {
    const rounded = Math.round((Number(value) || 0) * 10) / 10;
    if (rounded > 0) return `+${trimNumber(rounded)}`;
    return rounded < 0 ? `−${trimNumber(Math.abs(rounded))}` : '0';
}

function factorRow(component, weak = false) {
    const points = weak
        ? `−${trimNumber(component.lostPoints)}`
        : plus(component.points);
    return `<li class="ending-factor ${weak ? 'weak' : 'strong'}">
        <span class="ending-factor-icon" aria-hidden="true">${icon(component.icon || 'dot')}</span>
        <span class="ending-factor-label">${escapeHtml(component.label || '')}</span>
        <span class="ending-factor-detail">${escapeHtml(component.detail || '')}</span>
        <b class="ending-factor-points">${escapeHtml(points)}</b>
    </li>`;
}

function scoreBlock(ending) {
    const balance = ending.balance || {};
    const score = Number(balance.score);
    const maxScore = Number(balance.maxScore) || 100;
    if (!Number.isFinite(score) || !toArray(balance.components).length) return '';

    const thresholds = balance.thresholds || {};
    const good = Number(thresholds.good);
    const bad = Number(thresholds.bad);
    const percent = Math.max(0, Math.min(100, score / maxScore * 100));
    const thresholdText = Number.isFinite(good) && Number.isFinite(bad)
        ? `Хорошая — от ${trimNumber(good)} · плохая — ниже ${trimNumber(bad)}`
        : '';

    return `<section class="ending-score-card ${escapeHtml(ending.type)}" aria-label="Интегральный балл">
        <div class="ending-score-value">
            <b>${escapeHtml(trimNumber(score))}</b><span>/ ${escapeHtml(trimNumber(maxScore))}</span>
        </div>
        <div class="ending-score-info">
            <div class="ending-score-verdict">${escapeHtml(VERDICT_LABELS[ending.type] || 'Итог')}</div>
            <div class="ending-score-track" role="progressbar" aria-label="Интегральный балл"
                aria-valuemin="0" aria-valuemax="${escapeHtml(trimNumber(maxScore))}"
                aria-valuenow="${escapeHtml(trimNumber(score))}">
                <span class="ending-score-fill ${escapeHtml(ending.type)}" style="width:${percent.toFixed(1)}%"></span>
            </div>
            ${thresholdText ? `<div class="ending-score-thresholds">${escapeHtml(thresholdText)}</div>` : ''}
        </div>
    </section>`;
}

function factorsBlock(ending) {
    const components = toArray(ending.balance && ending.balance.components)
        .filter(component => component && typeof component === 'object');
    if (!components.length) return '';

    const strengths = components
        .filter(component => (Number(component.points) || 0) > 0)
        .sort((a, b) => (Number(b.points) || 0) - (Number(a.points) || 0))
        .slice(0, 3);
    const shown = new Set(strengths.map(component => component.id));
    const weaknesses = components
        .filter(component => !shown.has(component.id) && (Number(component.lostPoints) || 0) > 0.05)
        .sort((a, b) => (Number(b.lostPoints) || 0) - (Number(a.lostPoints) || 0))
        .slice(0, 3);

    const columns = [];
    if (strengths.length) {
        columns.push(`<div class="ending-factor-column strengths">
            <h3>${icon('trendUp')} Сильные стороны</h3>
            <ul class="ending-factor-list">${strengths.map(component => factorRow(component)).join('')}</ul>
        </div>`);
    }
    if (weaknesses.length) {
        columns.push(`<div class="ending-factor-column weaknesses">
            <h3>${icon('alert')} Слабые места</h3>
            <ul class="ending-factor-list">${weaknesses.map(component => factorRow(component, true)).join('')}</ul>
        </div>`);
    }
    return columns.length ? `<div class="ending-factors">${columns.join('')}</div>` : '';
}

function criticalBlock(items) {
    const critical = toArray(items).filter(item => item && typeof item === 'object');
    if (!critical.length) return '';
    const heading = critical.length === 1 ? 'Критический игрок' : 'Критические игроки';
    return `<section class="ending-critical-card" role="alert" aria-label="${heading}">
        <div class="ending-critical-kicker">${icon('alert')} Критический исход</div>
        <h3>${heading}</h3>
        <ul class="ending-critical-list">
            ${critical.map(item => `<li>
                <span class="ending-critical-name">${escapeHtml(item.name || 'Игрок')}</span>
                <span class="ending-critical-trait">${escapeHtml(item.fieldLabel || 'Характеристика')} · «${escapeHtml(item.trait || '')}»</span>
            </li>`).join('')}
        </ul>
        <p class="ending-critical-note">В бункере остался игрок с катастрофической характеристикой. Итоговый балл больше не имеет значения — финал плохой.</p>
    </section>`;
}

export function endingPanel(app) {
    const ending = app && app.state && app.state.ending;
    if (!ending) {
        return '<div class="card"><p class="hint">Считаем итоги…</p></div>';
    }

    const survivors = toArray(ending.survivors);
    const eliminated = toArray(ending.eliminated);
    const roomOpeners = toArray(ending.roomOpeners);
    const critical = toArray(ending.critical);
    const forcedCritical = critical.length > 0 || !!ending.forcedCritical;
    const isHost = !!(app.meta && app.meta.hostUid === app.uid);

    return `<div class="end-game-panel ${escapeHtml(ending.type || 'neutral')} ${forcedCritical ? 'forced-critical' : ''}">
        <div class="ending-heading">
            ${ending.scenarioTitle ? `<p class="ending-scenario">${escapeHtml(ending.scenarioTitle)}</p>` : ''}
            <h2>${escapeHtml(ending.title || 'Финал')}</h2>
        </div>
        <div class="ending-story ${escapeHtml(ending.type || 'neutral')}">
            <p>${escapeHtml(ending.text || '')}</p>
        </div>
        ${critical.length ? criticalBlock(critical) : `${scoreBlock(ending)}${factorsBlock(ending)}`}
        ${roomOpeners.length
        ? `<div class="ending-room-openers"><span class="ending-roster-label">${icon('key')} Комнаты открыли</span> ${roomOpeners
            .map(item => `${escapeHtml(item.roomName)} — <b>${escapeHtml(item.name)}</b>`)
            .join(' · ')}</div>`
        : ''}
        <div class="ending-roster">
            <p><span class="ending-roster-label">${icon('circleCheck')} Остались в бункере</span> ${survivors.map(escapeHtml).join(', ') || 'никто'}</p>
            ${eliminated.length
        ? `<p><span class="ending-roster-label">${icon('circleX')} Выбыли</span> ${eliminated.map(escapeHtml).join(', ')}</p>`
        : ''}
        </div>
        <div class="end-actions">
            ${isHost
        ? '<button type="button" data-action="restart">Сыграть снова</button>'
        : '<p class="waiting-note">Хост может перезапустить игру для этой же комнаты.</p>'}
        </div>
    </div>`;
}
