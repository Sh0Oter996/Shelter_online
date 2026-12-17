// Супервулкан. После пепловой зимы главный ресурс — энергия и тепло;
// важны ремонтники, спасатели, медики и те, кто прокормит бункер.

import { PROFESSION_GROUPS, SKILL_GROUPS, FACT_GROUPS } from '../config.js';

const VOLCANO_HEAT = ['Геотермальный энергетик', 'Спелеолог'];
const VOLCANO_RESCUE = ['Горный спасатель', 'Вулканолог'];

export default {
    id: 'volcano',
    title: "Супервулкан: Убежище «Гео-5»",
    apocalypse: "Йеллоустоун проснулся. Пепел поднялся на десятки километров и закрыл солнце. Температура падает, урожаи гибнут, а под пеплом не видно дорог. Единственный шанс — геотермальные убежища, построенные на случай худшего.",
    bunkerDesc: "«Гео-5» — геотермальное убежище, врезанное в скалу. Три уровня, толстые фильтры, собственный тепловой узел. Планируемый срок — 15–25 лет; снаружи — серый снег и пепел, который не тает.",
    bunkerSize: "Три уровня, 700 м², глубина 30 м. Геотермальный контур и запасы на 15–25 лет.",
    plannedStay: '15–25 лет',
    plannedYears: 20,
    startResources: { food: 4, water: 4, power: 5, medicine: 3, defense: 3 },
    rooms: [
        { id: 'thermal', name: 'Геотермальный зал', desc: 'Трубы с горячей водой и турбина. Здесь тепло и относительно безопасно.', balanceValue: 1,
            inventory: [{ name: 'Резервный контур', desc: 'Тепла хватит на всю зиму.', effects: [{ resource: 'power', delta: 1 }] }] },
        { id: 'medbay', name: 'Медпункт', desc: 'Шкафы с лекарствами и кушетка. Пепел проникает даже сюда.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.clinical, 'Горный спасатель'], skills: SKILL_GROUPS.medical, facts: FACT_GROUPS.medical, text: 'нужен медик' },
            inventory: [{ name: 'Ингаляторы и антибиотики', desc: 'Помогут при болезнях от пепла.', effects: [{ resource: 'medicine', delta: 2 }] }] },
        { id: 'greenhouse', name: 'Подземная теплица', desc: 'За гермодверью — лампы и грядки. О ней знали немногие.', balanceValue: 1, discoverRound: 3,
            inventory: [{ name: 'Урожай и семена', desc: 'Еда, которая не зависит от солнца.', effects: [{ resource: 'food', delta: 2 }, { stability: 1 }] }] },
        { id: 'workshop', name: 'Мастерская', desc: 'Инструменты, сварка и запчасти для турбины. Дверь завалена.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.tech, ...VOLCANO_HEAT], skills: [...SKILL_GROUPS.tech, 'Обслуживание теплового контура'], facts: [...FACT_GROUPS.tech, 'Работал на геотермальной станции'], text: 'нужен техник' },
            inventory: [{ name: 'Запчасти для турбины', desc: 'Контур работает стабильнее.', effects: [{ resource: 'power', delta: 2 }] }] },
        { id: 'storage', name: 'Склад', desc: 'Ящики с консервами и крупами. Часть запасов уже вскрыта.', balanceValue: 1,
            inventory: [{ name: 'Ящик консервов', desc: 'Ещё немного продержаться.', effects: [{ resource: 'food', delta: 1 }] }] },
        { id: 'filters', name: 'Фильтровальная', desc: 'Пепел забил фильтры, вентиляторы гудят.', balanceValue: 2, broken: true,
            unlock: { professions: [...PROFESSION_GROUPS.tech, ...VOLCANO_HEAT], skills: [...SKILL_GROUPS.tech, 'Фильтрация воздуха', 'Обслуживание теплового контура'], facts: [...FACT_GROUPS.tech, 'Работал на геотермальной станции', 'Строил фильтры для шахт'], text: 'нужен техник' },
            inventory: [{ name: 'Новые фильтры', desc: 'Воздух снова становится чистым.', effects: [{ resource: 'power', delta: 1 }, { stability: 1 }] }] }
    ],

    thematic: {
        professions: {
            'Геотермальный энергетик': { power: 2, stability: 1 },
            'Вулканолог': { power: 1, defense: 1 },
            'Спелеолог': { power: 1, defense: 1 },
            'Горный спасатель': { medicine: 1, defense: 1, stability: 1 },
            'Агроном теплиц': { food: 2, water: 1 }
        },
        skills: {
            'Обслуживание теплового контура': { power: 2, water: 1 },
            'Фильтрация воздуха': { medicine: 1, power: 1 },
            'Выращивание в теплице': { food: 2 }
        },
        luggage: {
            'Респиратор с фильтрами': { medicine: 2 },
            'Тепловой насос': { power: 2 },
            'Защитные очки и маска': { medicine: 1, defense: 1 },
            'Тепличные семена': { food: 2 }
        },
        facts: {
            'Работал на геотермальной станции': { power: 2 },
            'Пережил извержение вулкана': { power: 1, stability: 1 },
            'Строил фильтры для шахт': { power: 1, medicine: 1 },
            'Выращивал овощи в теплице': { food: 2 }
        }
    },

    balance: {
        resourceWeights: { food: 0.10, water: 0.08, power: 0.23, medicine: 0.07, defense: 0.04 },
        resourceTargets: { food: 15, water: 14, power: 20, medicine: 14, defense: 12 },
        stabilityWeight: 0.06,
        roomsWeight: 0.15,
        keyTraits: [
            {
                id: 'engineers', label: 'Энергетики и ремонтники', weight: 0.14, need: 2,
                professions: [...PROFESSION_GROUPS.tech, ...VOLCANO_HEAT],
                skills: [...SKILL_GROUPS.tech, 'Обслуживание теплового контура', 'Фильтрация воздуха'],
                facts: [...FACT_GROUPS.tech, 'Работал на геотермальной станции', 'Строил фильтры для шахт', 'Пережил извержение вулкана']
            },
            {
                id: 'rescue', label: 'Спасатели и медики', weight: 0.07, need: 2,
                professions: [...PROFESSION_GROUPS.medical, ...VOLCANO_RESCUE],
                skills: [...SKILL_GROUPS.medical, 'Фильтрация воздуха'],
                facts: [...FACT_GROUPS.medical, 'Строил фильтры для шахт']
            },
            {
                id: 'food', label: 'Продовольствие', weight: 0.03, need: 2,
                professions: ['Фермер', 'Агроном', 'Повар', 'Охотник', 'Пчеловод', 'Агроном теплиц'],
                skills: ['Огородничество', 'Охота', 'Кулинария', 'Рыбалка', 'Выращивание в теплице'],
                facts: ['Работал на ферме', 'Ловил рыбу с детства', 'Выращивал овощи', 'Знает съедобные растения', 'Выращивал овощи в теплице']
            },
            {
                id: 'order', label: 'Охрана убежища', weight: 0.03, need: 2,
                professions: [...PROFESSION_GROUPS.security, 'Горный спасатель'],
                skills: SKILL_GROUPS.security,
                facts: FACT_GROUPS.security
            }
        ],
        thresholds: { good: 66, bad: 54 }
    },

    endings: {
        good: { title: 'Тепло под пеплом', text: 'Турбина работает, теплица зеленеет, фильтры держат пепел. Вы сохранили людей, которые умеют поддерживать жизнь под землёй. Когда небо снова станет синим, здесь будет дом.' },
        neutral: { title: 'Серый мир', text: 'Вы выжили, но «Гео-5» держится на резервах. Тепла хватает не везде, запасы тают, а пепел снаружи не думает оседать. Каждый день — борьба за ещё одну ночь.' },
        bad: { title: 'Холод', text: 'Турбина встала, фильтры забились, а те, кто мог починить контур, остались за гермодверью. Температура падала медленно, но неотвратимо. «Гео-5» стал ледяной могилой под слоем пепла.' }
    }
};
