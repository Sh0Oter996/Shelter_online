// Ледниковый период. Главный вклад даёт энергия: от неё зависят тепло,
// вода и работа фильтров. Ключевые люди — энергетики, теплотехники,
// полярники, медики и охрана.

import { PROFESSION_GROUPS, SKILL_GROUPS, FACT_GROUPS } from '../config.js';

const FROST_ENGINEERS = ['Инженер-теплотехник', 'Геотермальный инженер'];
const FROST_SURVIVORS = ['Полярник', 'Полярный спасатель', 'Оленевод'];

export default {
    id: 'frost',
    title: "Ледниковый период: Терминал «Мороз-1»",
    apocalypse: "Солнце потускнело после серии извержений. Средняя температура упала до минус пятидесяти, океаны начали замерзать. Города опустели. Последние выжившие ушли в подземные терминалы с геотермальными контурами.",
    bunkerDesc: "«Мороз-1» — старый северный терминал, переоборудованный под убежище. Два уровня, тепловой контур, оранжерея и радиорубка. Планируемый срок — 10–15 лет; снаружи — лёд, ветер и ни одного огня.",
    bunkerSize: "Два уровня, 650 м², глубина 20 м. Геотермальный контур и запас топлива на десятилетия.",
    plannedStay: '10–15 лет',
    plannedYears: 12,
    startResources: { food: 4, water: 3, power: 5, medicine: 3, defense: 3 },
    rooms: [
        { id: 'thermal', name: 'Тепловой узел', desc: 'Геотермальный контур и насосы. Пока они работают, в бункере плюсовая температура.', balanceValue: 1,
            inventory: [{ name: 'Резервный теплообменник', desc: 'Контур выдержит даже сильные морозы.', effects: [{ resource: 'power', delta: 1 }] }] },
        { id: 'medbay', name: 'Медблок', desc: 'Лекарства, кушетки и обогреватели.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.clinical, 'Полярный спасатель'], skills: SKILL_GROUPS.medical, facts: FACT_GROUPS.medical, text: 'нужен медик' },
            inventory: [{ name: 'Запас лекарств', desc: 'Поможет пережить зиму.', effects: [{ resource: 'medicine', delta: 2 }] }] },
        { id: 'greenhouse', name: 'Теплица', desc: 'За гермодверью — лампы и грядки. О ней знали не все.', balanceValue: 1, discoverRound: 3,
            inventory: [{ name: 'Морозостойкие семена', desc: 'Еда, которая растёт под землёй.', effects: [{ resource: 'food', delta: 2 }, { stability: 1 }] }] },
        { id: 'workshop', name: 'Мастерская', desc: 'Инструменты и запчасти для насосов.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.tech, ...FROST_ENGINEERS], skills: [...SKILL_GROUPS.tech, 'Обслуживание теплового насоса', 'Ремонт теплообменников'], facts: [...FACT_GROUPS.tech, 'Работал на полярной станции', 'Чинил тепловые насосы'], text: 'нужен техник' },
            inventory: [{ name: 'Запчасти для насосов', desc: 'Тепловой контур работает стабильнее.', effects: [{ resource: 'power', delta: 1 }, { resource: 'defense', delta: 1 }] }] },
        { id: 'storage', name: 'Склад', desc: 'Ящики с консервами и крупами.', balanceValue: 1,
            inventory: [{ name: 'Ящик консервов', desc: 'Ещё немного продержаться.', effects: [{ resource: 'food', delta: 1 }] }] },
        { id: 'radio', name: 'Радиорубка', desc: 'Старый передатчик и антенна, покрытая льдом.', balanceValue: 2, broken: true,
            unlock: { professions: [...PROFESSION_GROUPS.tech, ...FROST_ENGINEERS], skills: [...SKILL_GROUPS.radio, 'Ремонт теплообменников'], facts: [...FACT_GROUPS.code, 'Работал на полярной станции'], text: 'нужен техник или радист' },
            inventory: [{ name: 'Рабочий передатчик', desc: 'Вы не одни в этом холоде.', effects: [{ resource: 'defense', delta: 1 }, { stability: 1 }] }] }
    ],

    thematic: {
        professions: {
            'Полярник': { power: 1, food: 1, stability: 1 },
            'Инженер-теплотехник': { power: 2, water: 1 },
            'Геотермальный инженер': { power: 2, stability: 1 },
            'Полярный спасатель': { power: 1, defense: 1, medicine: 1 },
            'Оленевод': { food: 2, power: 1 }
        },
        skills: {
            'Обслуживание теплового насоса': { power: 2, water: 1 },
            'Выживание в полярных условиях': { power: 1, food: 1, stability: 1 },
            'Ремонт теплообменников': { power: 2, water: 1 }
        },
        luggage: {
            'Печка-буржуйка': { power: 2 },
            'Термохимические грелки': { stability: 1, medicine: 1 },
            'Полярный комбинезон': { stability: 1, defense: 1 },
            'Термос с горячим бульоном': { food: 1, stability: 1 }
        },
        facts: {
            'Работал на полярной станции': { power: 2 },
            'Пережил зимовку во льдах': { power: 1, stability: 1 },
            'Чинил тепловые насосы': { power: 2, water: 1 },
            'Разводил оленей': { food: 2 }
        }
    },

    balance: {
        resourceWeights: { food: 0.09, water: 0.07, power: 0.30, medicine: 0.04, defense: 0.02 },
        resourceTargets: { food: 15, water: 12, power: 22, medicine: 12, defense: 10 },
        stabilityWeight: 0.06,
        roomsWeight: 0.15,
        keyTraits: [
            {
                id: 'engineers', label: 'Энергетики и ремонтники', weight: 0.15, need: 2,
                professions: [...PROFESSION_GROUPS.tech, ...FROST_ENGINEERS],
                skills: [...SKILL_GROUPS.tech, 'Обслуживание теплового насоса', 'Ремонт теплообменников'],
                facts: [...FACT_GROUPS.tech, 'Работал на полярной станции', 'Чинил тепловые насосы']
            },
            {
                id: 'warmth', label: 'Тепло и быт', weight: 0.05, need: 2,
                professions: [...FROST_SURVIVORS, 'Плотник', 'Повар', 'Пожарный', 'Спасатель'],
                skills: ['Строительство', 'Вязание узлов', 'Шитьё', 'Кулинария', 'Выживание в полярных условиях'],
                facts: ['Умеет разводить огонь', 'Занимался альпинизмом', 'Выживал в горах', 'Пережил зимовку во льдах', 'Разводил оленей']
            },
            {
                id: 'medics', label: 'Медицинская помощь', weight: 0.04, need: 2,
                professions: [...PROFESSION_GROUPS.medical, 'Полярный спасатель'],
                skills: SKILL_GROUPS.medical,
                facts: FACT_GROUPS.medical
            },
            {
                id: 'security', label: 'Охрана терминала', weight: 0.03, need: 2,
                professions: [...PROFESSION_GROUPS.security, 'Полярный спасатель'],
                skills: SKILL_GROUPS.security,
                facts: FACT_GROUPS.security
            }
        ],
        thresholds: { good: 64, bad: 52 }
    },

    endings: {
        good: { title: 'Тёплый огонь', text: 'Тепловой контур держит, теплица зеленеет, а радиорубка ловит голоса других убежищ. Вы не просто пережили зиму — вы нашли связь с миром. Когда лёд отступит, будет кому выйти на поверхность.' },
        neutral: { title: 'Долгая зима', text: '«Мороз-1» держится, но тепло приходится экономить. Вода замерзает по краям, пайки тают, а за стенами только ветер. Вы живы — и это уже немало.' },
        bad: { title: 'Лёд', text: 'Тепловой контур встал, лекарства закончились, а те, кто мог чинить насосы, остались снаружи. Температура внутри падала медленно. «Мороз-1» стал ледяной пещерой, в которой больше нет жизни.' }
    }
};
