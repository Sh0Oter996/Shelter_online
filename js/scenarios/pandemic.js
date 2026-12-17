// Пандемия. Исход сильнее всего зависит от медикаментов и присутствия
// медиков, способных работать со штаммом и поддерживать лабораторию.

import { PROFESSION_GROUPS, SKILL_GROUPS, FACT_GROUPS } from '../config.js';

const PANDEMIC_MEDICS = ['Эпидемиолог', 'Вирусолог', 'Инфекционист', 'Биотехнолог', 'Дезинфектор'];

export default {
    id: 'pandemic',
    title: "Пандемия: Лаборатория «Гидра»",
    apocalypse: "Штамм «Гидра-9» вырвался из лаборатории в Мельбурне. За три недели он прошёл по всем континентам. Вакцины нет, смертность — девяносто процентов. Выжившие носят маски даже во сне.",
    bunkerDesc: "«Гидра» — бывшая вирусологическая лаборатория, переоборудованная в убежище. Два уровня, герметичные шлюзы, собственный генератор и морозильные камеры. Планируемый срок — 10–15 лет; снаружи — карантинная зона.",
    bunkerSize: "Два уровня, 800 м², глубина 12 м. Полная герметизация, системы рециркуляции воздуха рассчитаны на десятилетия.",
    plannedStay: '10–15 лет',
    plannedYears: 12,
    startResources: { food: 4, water: 4, power: 4, medicine: 5, defense: 2 },
    rooms: [
        { id: 'airlock', name: 'Шлюз и дезактивация', desc: 'Костюмы, распылители и журнал температуры. Первый барьер между вами и заражением.', balanceValue: 1,
            inventory: [{ name: 'Запас защитных костюмов', desc: 'Защиты хватит на первые годы.', effects: [{ resource: 'medicine', delta: 1 }] }, { name: 'Журнал наблюдений', desc: 'Кто-то уже болел — и выжил.', effects: [{ stability: 1 }] }] },
        { id: 'lab', name: 'Вирусологическая лаборатория', desc: 'Пробирки, центрифуги, записи. Здесь пытались создать вакцину.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.clinical, ...PANDEMIC_MEDICS], skills: [...SKILL_GROUPS.medical, 'ПЦР-диагностика', 'Работа в биолаборатории'], facts: [...FACT_GROUPS.medical, 'Работал в эпидемиологической службе', 'Испытывал вакцины'], text: 'нужен медик' },
            inventory: [{ name: 'Образцы штамма', desc: 'Рискованно, но это ключ к вакцине.', effects: [{ resource: 'medicine', delta: 2 }, { stability: 1 }] }] },
        { id: 'generator', name: 'Генераторная', desc: 'Реактор и резервные батареи. Гудят ровно, пока есть топливо.', balanceValue: 2, locked: true,
            unlock: { professions: PROFESSION_GROUPS.tech, skills: SKILL_GROUPS.tech, facts: FACT_GROUPS.tech, text: 'нужен техник' },
            inventory: [{ name: 'Резервные батареи', desc: 'Энергии хватит на морозильники.', effects: [{ resource: 'power', delta: 2 }] }] },
        { id: 'kitchen', name: 'Кухня-склад', desc: 'Сухие пайки, крупы, консервы. Всё посчитано на десятилетия вперёд.', balanceValue: 1,
            inventory: [{ name: 'Ящик консервов', desc: 'Скучно, зато питательно.', effects: [{ resource: 'food', delta: 2 }] }] },
        { id: 'cryo', name: 'Криокамера', desc: 'Морозильные капсулы с образцами и оборудованием. Дверь опечатана.', balanceValue: 1, discoverRound: 3,
            inventory: [{ name: 'Криообразцы', desc: 'Редкие штаммы и сыворотки.', effects: [{ resource: 'medicine', delta: 1 }, { resource: 'power', delta: 1 }] }] },
        { id: 'quarantine', name: 'Карантинный блок', desc: 'Изолированные боксы, система фильтрации. Часть оборудования неисправна.', balanceValue: 2, broken: true,
            unlock: { professions: [...PROFESSION_GROUPS.medical, ...PANDEMIC_MEDICS], skills: [...SKILL_GROUPS.medical, 'Дезинфекция'], facts: [...FACT_GROUPS.medical, 'Знает протоколы карантина'], text: 'нужен медик или психолог' },
            inventory: [{ name: 'Изоляторы и успокоительное', desc: 'Меньше паники — меньше ошибок.', effects: [{ resource: 'medicine', delta: 1 }, { stability: 2 }] }] }
    ],

    thematic: {
        professions: {
            'Эпидемиолог': { medicine: 2, stability: 1 },
            'Вирусолог': { medicine: 2, power: 1 },
            'Инфекционист': { medicine: 2 },
            'Биотехнолог': { medicine: 1, power: 1 },
            'Дезинфектор': { medicine: 1, defense: 1 }
        },
        skills: {
            'ПЦР-диагностика': { medicine: 2 },
            'Работа в биолаборатории': { medicine: 1, power: 1 },
            'Дезинфекция': { medicine: 1, defense: 1 }
        },
        luggage: {
            'Коробка респираторов': { medicine: 2 },
            'Портативный автоклав': { medicine: 1, stability: 1 },
            'Запас антисептиков': { medicine: 1, defense: 1 },
            'Экспресс-тесты': { medicine: 1, stability: 1 }
        },
        facts: {
            'Переболел «Гидрой» и выжил': { medicine: 1, stability: 1 },
            'Работал в эпидемиологической службе': { medicine: 2 },
            'Испытывал вакцины': { medicine: 1, power: 1 },
            'Знает протоколы карантина': { medicine: 1, stability: 1 }
        }
    },

    balance: {
        resourceWeights: { food: 0.06, water: 0.05, power: 0.06, medicine: 0.30, defense: 0.03 },
        resourceTargets: { food: 12, water: 12, power: 14, medicine: 22, defense: 10 },
        stabilityWeight: 0.07,
        roomsWeight: 0.15,
        keyTraits: [
            {
                id: 'medics', label: 'Медицинская команда', weight: 0.12, need: 2,
                professions: [...PROFESSION_GROUPS.medical, ...PANDEMIC_MEDICS],
                skills: [...SKILL_GROUPS.medical, 'ПЦР-диагностика', 'Работа в биолаборатории', 'Дезинфекция'],
                facts: [...FACT_GROUPS.medical, 'Переболел «Гидрой» и выжил', 'Работал в эпидемиологической службе', 'Знает протоколы карантина']
            },
            {
                id: 'researchers', label: 'Исследователи вакцины', weight: 0.07, need: 2,
                professions: ['Хирург', 'Биолог', 'Химик', 'Биоинженер', 'Ветеринар', 'Эпидемиолог', 'Вирусолог', 'Инфекционист', 'Биотехнолог'],
                skills: ['Медицинская практика', 'ПЦР-диагностика', 'Работа в биолаборатории'],
                facts: ['Работал в лаборатории', 'Испытывал вакцины', 'Работал в эпидемиологической службе']
            },
            {
                id: 'engineers', label: 'Техническое обеспечение', weight: 0.05, need: 2,
                professions: PROFESSION_GROUPS.tech,
                skills: SKILL_GROUPS.tech,
                facts: FACT_GROUPS.tech
            },
            {
                id: 'security', label: 'Охрана карантина', weight: 0.04, need: 2,
                professions: [...PROFESSION_GROUPS.security, 'Дезинфектор'],
                skills: SKILL_GROUPS.security,
                facts: FACT_GROUPS.security
            }
        ],
        thresholds: { good: 65, bad: 51 }
    },

    endings: {
        good: { title: 'Вакцина', text: 'В лаборатории «Гидры» вы нашли образцы и не потеряли тех, кто умеет с ними работать. Вакцина ещё не готова, но у вас есть время, оборудование и люди. Впервые за долгие годы вы позволяете себе снять маску.' },
        neutral: { title: 'Карантин', text: 'Вы выжили, но штамм всё ещё здесь — в вентиляции, в крови, в страхе. Изоляторы переполнены, лекарства на исходе. Бункер держит карантин, но каждый кашель звучит как приговор.' },
        bad: { title: 'Последний штамм', text: 'Медики ушли, лекарства закончились, а система фильтрации так и не была починена. Вирус не пощадил никого. «Гидра» осталась герметичной — тихой капсулой на дне мира, в которой больше нет жизни.' }
    }
};
