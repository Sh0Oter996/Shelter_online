'use strict';

// Единый набор линейных SVG-иконок. Сами символы лежат в index.html,
// а этот модуль возвращает разметку <use> для статического HTML и шаблонов.
export function icon(name, extraClass = '') {
    const safeName = String(name || 'dot').replace(/[^a-zA-Z0-9_-]/g, '');
    const className = `icon${extraClass ? ` ${extraClass}` : ''}`;
    return `<svg class="${className}" aria-hidden="true" focusable="false"><use href="#i-${safeName}"></use></svg>`;
}

// В игровых журналах исторически остались эмодзи-префиксы. В интерфейсе
// показываем текст без них: тип записи кодируется цветом и иконкой панели.
export function stripLeadingEmoji(text) {
    return String(text == null ? '' : text)
        .replace(/^[^\p{L}\p{N}«"(\-—]+/u, '')
        .trimStart();
}

// Экшен-карты хранят эмодзи в данных. В интерфейсе заменяем их на
// семантические имена, чтобы не менять игровые данные и тесты движка.
export function actionIconName(card) {
    if (!card) return 'cards';
    if (card.kind === 'reveal') return 'eye';
    if (card.kind === 'steal') return 'bag';
    if (card.kind === 'swap' || card.kind === 'swap_luggage') return 'refresh';
    return 'cards';
}
