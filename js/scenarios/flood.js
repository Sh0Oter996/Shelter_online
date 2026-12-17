// Всемирный потоп. Главный параметр — вода, затем еда и энергия.
// Ключевые люди: гидротехники, снабженцы, медики и охрана станции.

import { PROFESSION_GROUPS, SKILL_GROUPS, FACT_GROUPS } from '../config.js';

const FLOOD_ENGINEERS = ['Гидротехник', 'Машинист опреснителя', 'Сварщик-подводник', 'Океанолог'];

export default {
    id: 'flood',
    title: "Всемирный потоп: Гидроубежище «Посейдон»",
    apocalypse: "Ледники Западной Антарктиды рухнули за одну ночь. Уровень океана поднялся на семьдесят метров. Города исчезли под водой, уцелели только те, кто успел уйти под землю — или под воду.",
    bunkerDesc: "«Посейдон» — экспериментальная подводная станция, пришвартованная к затопленному шельфу. Четыре герметичные сферы, шлюзы, опреснитель и оранжерея. Планируемый срок — 20–30 лет; снаружи — только темнота и давление.",
    bunkerSize: "Четыре сферы, 1 000 м², глубина 40 м. Автономность — пока работают насосы и опреснитель; запасы рассчитаны на десятилетия.",
    plannedStay: '20–30 лет',
    plannedYears: 25,
    startResources: { food: 4, water: 6, power: 3, medicine: 3, defense: 2 },
    rooms: [
        { id: 'dome', name: 'Центральный купол', desc: 'Круглый зал с иллюминаторами. За стеклом — чёрная вода.', balanceValue: 1,
            inventory: [{ name: 'Карты течений', desc: 'Помогают держаться подальше от обломков.', effects: [{ resource: 'defense', delta: 1 }, { stability: 1 }] }] },
        { id: 'desal', name: 'Опреснитель', desc: 'Сердце станции. Без него пресная вода закончится за считанные дни.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.tech, ...FLOOD_ENGINEERS, 'Сантехник'], skills: [...SKILL_GROUPS.tech, 'Очистка воды', 'Обслуживание опреснителя', 'Подводная сварка'], facts: [...FACT_GROUPS.tech, 'Работал на опреснительной станции', 'Чинил насосы'], text: 'нужен техник' },
            inventory: [{ name: 'Мембраны и насос', desc: 'Опреснитель снова работает.', effects: [{ resource: 'water', delta: 3 }] }] },
        { id: 'greenhouse', name: 'Подводная оранжерея', desc: 'Освещённые стеллажи с водорослями и овощами. Дверь заросла солью.', balanceValue: 1, discoverRound: 3,
            inventory: [{ name: 'Урожай водорослей', desc: 'Еда и кислород в одном флаконе.', effects: [{ resource: 'food', delta: 2 }, { stability: 1 }] }] },
        { id: 'armory', name: 'Арсенал', desc: 'Шкафы с гарпунами и сигнальными ракетами. Замок с кодом.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.security, 'Сварщик-подводник'], skills: SKILL_GROUPS.security, facts: FACT_GROUPS.security, text: 'нужен силовик' },
            inventory: [{ name: 'Гарпуны и ракетница', desc: 'Защита от непрошеных гостей.', effects: [{ resource: 'defense', delta: 2 }] }] },
        { id: 'pumps', name: 'Насосная', desc: 'Вода сочится по стенам. Насосы работают на последнем издыхании.', balanceValue: 2, broken: true,
            unlock: { professions: [...PROFESSION_GROUPS.tech, ...FLOOD_ENGINEERS, 'Сантехник', 'Водолаз'], skills: [...SKILL_GROUPS.tech, 'Сантехника', 'Очистка воды', 'Обслуживание опреснителя', 'Подводная сварка'], facts: [...FACT_GROUPS.tech, 'Чинил насосы', 'Служил на подводной лодке', 'Строил подводные тоннели'], text: 'нужен техник, чтобы остановить протечку' },
            inventory: [{ name: 'Резервный насос', desc: 'Течь остановлена, энергия больше не уходит впустую.', effects: [{ resource: 'power', delta: 1 }, { resource: 'water', delta: 1 }] }] },
        { id: 'captain', name: 'Каюта капитана', desc: 'Личные вещи, сейф и старые карты. Кто-то жил здесь до вас.', balanceValue: 1, discoverRound: 4,
            inventory: [{ name: 'Сейф капитана', desc: 'Коды доступа и немного наличных.', effects: [{ resource: 'defense', delta: 1 }, { stability: 1 }] }] }
    ],

    thematic: {
        professions: {
            'Гидротехник': { water: 2, power: 1 },
            'Машинист опреснителя': { water: 2, power: 1 },
            'Сварщик-подводник': { water: 1, power: 1, defense: 1 },
            'Океанолог': { water: 2, stability: 1 },
            'Марикультурщик': { food: 2, water: 1 }
        },
        skills: {
            'Обслуживание опреснителя': { water: 2, power: 1 },
            'Подводная сварка': { water: 1, power: 1 },
            'Аквакультура': { food: 2 }
        },
        luggage: {
            'Ручной опреснитель': { water: 2 },
            'Аварийный насос': { water: 1, power: 1 },
            'Гидрокостюм': { water: 1, defense: 1 },
            'НЗ в герметичном пакете': { food: 2 }
        },
        facts: {
            'Работал на опреснительной станции': { water: 2, power: 1 },
            'Пережил наводнение': { water: 1, stability: 1 },
            'Строил подводные тоннели': { water: 1, power: 1 },
            'Разводил морскую капусту': { food: 2 }
        }
    },

    balance: {
        resourceWeights: { food: 0.08, water: 0.30, power: 0.08, medicine: 0.04, defense: 0.04 },
        resourceTargets: { food: 15, water: 22, power: 15, medicine: 12, defense: 10 },
        stabilityWeight: 0.06,
        roomsWeight: 0.15,
        keyTraits: [
            {
                id: 'hydro', label: 'Гидротехники', weight: 0.13, need: 2,
                professions: [
                    ...PROFESSION_GROUPS.tech, ...FLOOD_ENGINEERS, 'Сантехник', 'Водолаз',
                    'Машинист насосных установок'
                ],
                skills: ['Очистка воды', 'Сантехника', 'Ремонт техники', 'Электрика', 'Обслуживание опреснителя', 'Подводная сварка'],
                facts: ['Чинил насосы', 'Работал на опреснительной станции', 'Служил на подводной лодке', 'Занимался дайвингом', 'Занимался подводным плаванием', 'Строил подводные тоннели']
            },
            {
                id: 'food', label: 'Продовольствие', weight: 0.04, need: 2,
                professions: ['Фермер', 'Агроном', 'Повар', 'Охотник', 'Биолог', 'Марикультурщик'],
                skills: ['Огородничество', 'Охота', 'Кулинария', 'Рыбалка', 'Аквакультура'],
                facts: ['Работал на ферме', 'Ловил рыбу с детства', 'Выращивал овощи', 'Разводил морскую капусту']
            },
            {
                id: 'medics', label: 'Медицинская помощь', weight: 0.04, need: 2,
                professions: PROFESSION_GROUPS.medical,
                skills: SKILL_GROUPS.medical,
                facts: FACT_GROUPS.medical
            },
            {
                id: 'security', label: 'Охрана станции', weight: 0.04, need: 2,
                professions: [...PROFESSION_GROUPS.security, 'Сварщик-подводник'],
                skills: SKILL_GROUPS.security,
                facts: FACT_GROUPS.security
            }
        ],
        thresholds: { good: 62, bad: 51 }
    },

    endings: {
        good: { title: 'На поверхности', text: 'Опреснитель работает, оранжерея зеленеет, насосы держат воду. Вы не просто выжили — вы построили дом под водой. Когда океан отступит, вам будет что рассказать тем, кто вернётся на сушу.' },
        neutral: { title: 'Глубина', text: '«Посейдон» держится, но с трудом. Вода сочится сквозь швы, энергия экономится на всём, а из еды — водоросли и консервы. Вы живы, но каждый день напоминает: глубина не прощает ошибок.' },
        bad: { title: 'Затопление', text: 'Насосы встали, опреснитель замолчал, а те, кто мог починить станцию, давно за гермодверью. Вода пришла медленно, но неотвратимо. «Посейдон» стал братской могилой на глубине сорока метров.' }
    }
};
