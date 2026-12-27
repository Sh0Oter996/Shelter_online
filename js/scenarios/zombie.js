// Зомби-апокалипсис. Исход определяют защита периметра, медицина и
// присутствие бойцов, врачей и ремонтников.

import { PROFESSION_GROUPS, SKILL_GROUPS, FACT_GROUPS } from '../config.js';

const ZOMBIE_DEFENDERS = ['Снайпер', 'Охотник на заражённых', 'Инженер-фортификатор', 'Кинолог'];
const ZOMBIE_MEDICS = ['Военный фельдшер', 'Полевой эпидемиолог'];

export default {
    id: 'zombie',
    title: "Зомби-апокалипсис: Блокпост «Цитадель-9»",
    apocalypse: "Вирус «Гниль» вырвался из военной лаборатории и за считанные часы превратил людей в голодных хищников. Города пали один за другим, дороги перекрыты брошенной техникой, а по ночам воздух наполняет протяжный вой. Военные успели оборудовать под чашей стадиона блокпост — последний островок порядка. Но вирус умеет ждать, и один укус может стоить целого убежища.",
    bunkerDesc: "«Цитадель-9» — бетонный блокпост под чашей старого стадиона. Два уровня, узкие коридоры, стальные ставни и собственная дизельная установка. Планируемый срок — 12–20 лет; по ночам снаружи слышны стоны. Здесь всё решает защита: крепкие ставни, охрана и дисциплина не дадут заражённым прорваться внутрь. Медикаменты нужны, чтобы остановить инфекцию, если она всё-таки проникнет, а еда и энергия — чтобы просто дожить до рассвета.",
    bunkerSize: "Два уровня, 900 м², глубина 12 м. Рассчитан на 30 человек, укреплённые двери и запасы на десятилетия, но вентиляция и медпункт давно не знали настоящего ремонта.",
    plannedStay: '12–20 лет',
    plannedYears: 16,
    startResources: { food: 5, water: 4, power: 4, medicine: 4, defense: 5 },
    rooms: [
        { id: 'checkpoint', name: 'КПП', desc: 'Пуленепробиваемые ставни, рации и карты города. Отсюда следят за периметром.', balanceValue: 1,
            inventory: [{ name: 'Полевая рация', desc: 'Связь с патрулями и соседними блокпостами.', effects: [{ resource: 'defense', delta: 1 }] }] },
        { id: 'medpoint', name: 'Медпункт', desc: 'Кушетки, шкаф с антибиотиками и запас бинтов.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.clinical, ...ZOMBIE_MEDICS], skills: [...SKILL_GROUPS.medical, 'Полевая хирургия'], facts: [...FACT_GROUPS.medical, 'Работал в морге'], text: 'нужен медик' },
            inventory: [{ name: 'Полевая аптечка', desc: 'Антибиотики и обезболивающее.', effects: [{ resource: 'medicine', delta: 2 }] }] },
        { id: 'generator', name: 'Генераторная', desc: 'Дизель и канистры. Пока он работает, ставни и свет в порядке.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.tech, 'Инженер-фортификатор'], skills: SKILL_GROUPS.tech, facts: [...FACT_GROUPS.tech, 'Строил укрепления'], text: 'нужен техник' },
            inventory: [{ name: 'Запас солярки', desc: 'Топлива хватит на десятилетия.', effects: [{ resource: 'power', delta: 2 }] }] },
        { id: 'armory', name: 'Арсенал', desc: 'Оружейные шкафы и ящики с патронами. Замок армейский.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.security, ...ZOMBIE_DEFENDERS], skills: [...SKILL_GROUPS.security, 'Бой в ограниченном пространстве'], facts: [...FACT_GROUPS.security, 'Служил в горячих точках', 'Отбивался от орды'], text: 'нужен силовик' },
            inventory: [{ name: 'Автоматы и патроны', desc: 'Теперь есть чем держать периметр.', effects: [{ resource: 'defense', delta: 2 }] }] },
        { id: 'hydro', name: 'Гидропоника', desc: 'В подсобке обнаружились стеллажи с лампами и зеленью.', balanceValue: 1, discoverRound: 3,
            inventory: [{ name: 'Семена и удобрения', desc: 'Свежая зелень и немного зерна.', effects: [{ resource: 'food', delta: 2 }] }] },
        { id: 'vents', name: 'Вентиляция', desc: 'Фильтры забились пылью и гарью. Без ремонта воздух станет тяжёлым.', balanceValue: 2, broken: true,
            unlock: { professions: [...PROFESSION_GROUPS.tech, 'Инженер-фортификатор'], skills: SKILL_GROUPS.tech, facts: [...FACT_GROUPS.tech, 'Строил укрепления'], text: 'нужен техник' },
            inventory: [{ name: 'Комплект фильтров', desc: 'Воздух снова пригоден для дыхания.', effects: [{ resource: 'power', delta: 1 }, { stability: 1 }] }] }
    ],

    thematic: {
        professions: {
            'Сапёр': {defense: 2},
            'Снайпер': { defense: 2 },
            'Военный фельдшер': { medicine: 2, defense: 1 },
            'Инженер-фортификатор': { defense: 2, power: 1 },
            'Охотник на заражённых': { defense: 2, food: 1 },
            'Кинолог': { defense: 1, stability: 1 },
            'Полевой эпидемиолог': { medicine: 2, stability: 1 }
        },
        skills: {
            'Бой в ограниченном пространстве': { defense: 2 },
            'Полевая хирургия': { medicine: 2 },
            'Возведение баррикад': { defense: 1, power: 1 }
        },
        luggage: {
            'Мачете': { defense: 2 },
            'Запас антибиотиков': { medicine: 2 },
            'Колючая проволока': { defense: 1, power: 1 },
            'Аптечка военного образца': { medicine: 1, defense: 1 }
        },
        facts: {
            'Занимался хардболом': {defense: 2},
            'Служил в горячих точках': { defense: 2 },
            'Отбивался от орды': { defense: 2, stability: 1 },
            'Работал в морге': { medicine: 1, stability: 1 },
            'Строил укрепления': { defense: 1, power: 1 },
            'Укушен заражённым и скрывает это': { defense: -1 }
        }
    },

    catastrophic: {
        fact: ['Укушен заражённым и скрывает это']
    },

    balance: {
        resourceWeights: { food: 0.06, water: 0.05, power: 0.06, medicine: 0.13, defense: 0.24 },
        resourceTargets: { food: 15, water: 14, power: 15, medicine: 19, defense: 22 },
        stabilityWeight: 0.05,
        roomsWeight: 0.15,
        keyTraits: [
            {
                id: 'defenders', label: 'Защитники периметра', weight: 0.13, need: 2,
                professions: [...PROFESSION_GROUPS.security, ...ZOMBIE_DEFENDERS],
                skills: [...SKILL_GROUPS.security, 'Бой в ограниченном пространстве', 'Возведение баррикад'],
                facts: [...FACT_GROUPS.security, 'Служил в горячих точках', 'Отбивался от орды', 'Строил укрепления', 'Занимался хардболом']
            },
            {
                id: 'medics', label: 'Медицинская помощь', weight: 0.08, need: 2,
                professions: [...PROFESSION_GROUPS.medical, ...ZOMBIE_MEDICS],
                skills: [...SKILL_GROUPS.medical, 'Полевая хирургия'],
                facts: [...FACT_GROUPS.medical, 'Работал в морге']
            },
            {
                id: 'engineers', label: 'Техническая поддержка', weight: 0.05, need: 2,
                professions: [...PROFESSION_GROUPS.tech, 'Инженер-фортификатор'],
                skills: [...SKILL_GROUPS.tech, 'Возведение баррикад'],
                facts: [...FACT_GROUPS.tech, 'Строил укрепления']
            }
        ],
        thresholds: { good: 46.1, bad: 29.9 },
        normalization: {
            resourceScaleExponent: 1,
            stabilityOffsetPerExtra: -0.25,
            thresholdsBySurvivors: {
                1: { good: 53, bad: 39.5 },
                2: { good: 46.1, bad: 29.9 },
                3: { good: 48.5, bad: 31.8 },
                4: { good: 49.5, bad: 34.9 },
                5: { good: 50.3, bad: 38 },
                6: { good: 51, bad: 39.4 },
                7: { good: 51.5, bad: 41.5 },
                8: { good: 51.6, bad: 43.3 },
                9: { good: 51.8, bad: 44.3 },
                10: { good: 52.2, bad: 45.7 },
                11: { good: 52.3, bad: 46.1 },
                12: { good: 52.5, bad: 47.7 },
                13: { good: 52.6, bad: 48.2 },
                14: { good: 52.6, bad: 48.7 }
            }
        }
    },

    endings: {
        good: { title: 'Периметр держится', text: 'Ставни выдержали, генератор гудит, а в медпункте есть чем остановить инфекцию. Вы отбили блокпост, наладили связь с соседними выжившими и даже сумели очистить пару кварталов от заражённых. Впервые за долгое время снаружи слышны не стоны, а голоса людей. «Цитадель» перестала быть последним островком — теперь это плацдарм для возвращения.' },
        neutral: { title: 'Осада', text: '«Цитадель» держится, но каждый день — борьба. Патроны экономятся, пайки делятся на всех, а по ночам кто-то дежурит у ставней, вглядываясь в темноту. Вы живы, но за стенами по-прежнему только голод и темнота. Иногда в шуме ветра слышится шёпот: «Ещё один день. Только бы ещё один».' },
        bad: { title: 'Прорыв', text: 'Вы изгнали тех, кто держал оборону и латал ставни. Ночью «Гниль» нашла слабое место там, где уставший караул не заметил движения в тени. К утру в блокпосте остались только перевёрнутые койки и тишина. Стальные ставни всё ещё закрыты, но изнутри их уже некому открыть.' },
        critical: { title: 'Прорыв изнутри', text: 'Ставни выдержали осаду, патронов хватило бы ещё на недели, но одна роковая черта одного из прошедших решила исход быстрее любой орды. Врага не пришлось впускать дважды: он уже был в бункере. К утру «Цитадель» замолчала.' }
    }
};
