// Ядерная зима. Основной вклад в исход дают медицина, энергия и еда,
// а также наличие медиков, ремонтников и людей, способных наладить быт.

import { PROFESSION_GROUPS, SKILL_GROUPS, FACT_GROUPS } from '../config.js';

export default {
    id: 'nuclear',
    title: "Ядерная зима: Бункер «Ковчег-7»",
    apocalypse: "Третья мировая началась с ложной тревоги. Через сорок минут города превратились в стекло. Небо затянуло пеплом, температура упала до минус двадцати. На поверхности — радиация, мародёры и вечная зима.",
    bunkerDesc: "«Ковчег-7» — списанный военный объект под бывшим полигоном. Бетонные стены, три уровня, ручная система шлюзов. Планируемый срок — 15–20 лет под землёй: запасы и фильтры рассчитаны на десятилетия, но многое зависит от специалистов.",
    bunkerSize: "Три уровня, 1 200 м², глубина 18 м. Рассчитан на 40 человек, сейчас в нём вы. Автономные системы спроектированы на длительное пребывание.",
    plannedStay: '15–20 лет',
    plannedYears: 18,
    startResources: { food: 3, water: 3, power: 1, medicine: 2, defense: 1 },
    rooms: [
        { id: 'hall', name: 'Главный зал', desc: 'Карты, старые мониторы и радиостанция. Здесь решают, кому жить дальше.', balanceValue: 1, inventory: [{ name: 'Армейская радиостанция', desc: 'Позволяет ловить сигналы выживших.', effects: [{ resource: 'defense', delta: 1 }] }] },
        { id: 'medbay', name: 'Медицинский блок', desc: 'Кушетка, шкаф с лекарствами и автоклав. Пахнет спиртом и страхом.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.medical, 'Радиобиолог', 'Дозиметрист'], skills: [...SKILL_GROUPS.medical, 'Дозиметрия'], facts: [...FACT_GROUPS.medical, 'Прошёл курсы радиационной безопасности'], text: 'нужен медик' },
            inventory: [{ name: 'Аптечка бункера', desc: 'Обезболивающее, антибиотики, бинты.', effects: [{ resource: 'medicine', delta: 2 }] }, { name: 'Автоклав', desc: 'Стерильные инструменты продлевают жизнь.', effects: [{ stability: 1 }] }] },
        { id: 'generator', name: 'Генераторная', desc: 'Дизель-генератор и баки с топливом. Если он встанет, бункер превратится в склеп.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.tech, 'Инженер-ядерщик'], skills: [...SKILL_GROUPS.tech, 'Обслуживание фильтров'], facts: [...FACT_GROUPS.tech, 'Работал на АЭС', 'Служил на атомной подлодке'], text: 'нужен техник' },
            inventory: [{ name: 'Канистры с соляркой', desc: 'Топлива хватит на десятилетия.', effects: [{ resource: 'power', delta: 2 }] }] },
        { id: 'armory', name: 'Оружейная', desc: 'Заблокированная стальная дверь. На ней табличка: «Только по приказу».', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.security, 'Специалист по гражданской обороне'], skills: SKILL_GROUPS.security, facts: FACT_GROUPS.security, text: 'нужен силовик' },
            inventory: [{ name: 'Сейф с оружием', desc: 'Пистолеты и пара автоматов.', effects: [{ resource: 'defense', delta: 2 }] }] },
        { id: 'hydro', name: 'Гидропонная ферма', desc: 'За гермодверью — стеллажи с лампами и зеленью. О ней знали не все.', balanceValue: 1, discoverRound: 5,
            inventory: [{ name: 'Семена и удобрения', desc: 'Свежая зелень и немного зерна.', effects: [{ resource: 'food', delta: 2 }] }, { name: 'УФ-лампы', desc: 'Растения растут даже под землёй.', effects: [{ stability: 1 }] }] },
        { id: 'vents', name: 'Вентиляционная шахта', desc: 'Фильтры забиты пеплом, вентилятор гудит. Без ремонта воздуха хватит ненадолго.', balanceValue: 2, broken: true,
            unlock: { professions: [...PROFESSION_GROUPS.tech, 'Инженер-ядерщик'], skills: [...SKILL_GROUPS.tech, 'Обслуживание фильтров'], facts: [...FACT_GROUPS.tech, 'Работал на АЭС'], text: 'нужен техник, чтобы починить фильтры' },
            inventory: [{ name: 'Комплект фильтров', desc: 'Воздух снова становится пригодным.', effects: [{ resource: 'power', delta: 1 }, { stability: 1 }] }] }
    ],

    // Тематические характеристики появляются в раздаче только в этом сценарии.
    thematic: {
        professions: {
            'Дозиметрист': { medicine: 1, defense: 1 },
            'Инженер-ядерщик': { power: 2, defense: 1 },
            'Радиобиолог': { medicine: 2, food: 1 },
            'Специалист по гражданской обороне': { defense: 2, stability: 1 }
        },
        skills: {
            'Радиационная разведка': { defense: 1, medicine: 1 },
            'Обслуживание фильтров': { power: 1, medicine: 1 },
            'Дозиметрия': { medicine: 1, power: 1 }
        },
        luggage: {
            'Полевой дозиметр': { medicine: 1, defense: 1 },
            'Таблетки йода': { medicine: 2 },
            'Свинцовый фартук': { medicine: 1, defense: 1 },
            'Респиратор с угольным фильтром': { medicine: 2 }
        },
        facts: {
            'Работал на АЭС': { power: 2 },
            'Служил на атомной подлодке': { power: 1, defense: 1 },
            'Прошёл курсы радиационной безопасности': { medicine: 1, stability: 1 },
            'Знает, как очищать воду от радиации': { water: 2 },
            'Пережил техногенную катастрофу': { defense: 1, stability: 1 }
        }
    },

    // Интегральный балл 0–100: сумма нормализованных параметров,
    // умноженных на веса. Сумма всех весов равна 1.
    balance: {
        resourceWeights: { food: 0.10, water: 0.08, power: 0.17, medicine: 0.14, defense: 0.05 },
        resourceTargets: { food: 15, water: 14, power: 10, medicine: 15, defense: 12 },
        stabilityWeight: 0.07,
        roomsWeight: 0.13,
        keyTraits: [
            {
                id: 'medics', label: 'Медицинская команда', weight: 0.09, need: 2,
                professions: [...PROFESSION_GROUPS.medical, 'Радиобиолог', 'Дозиметрист'],
                skills: [...SKILL_GROUPS.medical, 'Дозиметрия'],
                facts: [...FACT_GROUPS.medical, 'Прошёл курсы радиационной безопасности']
            },
            {
                id: 'engineers', label: 'Инженеры и ремонтники', weight: 0.08, need: 2,
                professions: [...PROFESSION_GROUPS.tech, 'Инженер-ядерщик'],
                skills: [...SKILL_GROUPS.tech, 'Обслуживание фильтров'],
                facts: [...FACT_GROUPS.tech, 'Работал на АЭС', 'Служил на атомной подлодке']
            },
            {
                id: 'security', label: 'Охрана периметра', weight: 0.04, need: 2,
                professions: [...PROFESSION_GROUPS.security, 'Специалист по гражданской обороне'],
                skills: SKILL_GROUPS.security,
                facts: FACT_GROUPS.security
            },
            {
                id: 'sustain', label: 'Люди, наладившие быт', weight: 0.05, need: 2,
                professions: ['Фермер', 'Агроном', 'Охотник', 'Повар', 'Пчеловод'],
                skills: ['Охота', 'Огородничество', 'Кулинария', 'Рыбалка', 'Очистка воды'],
                facts: ['Работал на ферме', 'Ловил рыбу с детства', 'Выращивал овощи', 'Знает съедобные растения', 'Умеет разводить огонь']
            }
        ],
        thresholds: { good: 61, bad: 48 }
    },

    endings: {
        good: { title: 'Новый рассвет', text: 'Вы сохранили тех, кто умеет лечить, чинить и защищать. Генератор гудит ровно, фильтры дышат, а в гидропонной снова зеленеет рассада. Когда пепел осядет, здесь будет кому начать всё заново.' },
        neutral: { title: 'Суровое выживание', text: 'Вы дожили до этого дня, но бункер держится на честном слове. Запасы тают, кто-то из нужных людей остался за гермодверью. Каждое утро начинается с подсчёта банок и молитвы, чтобы генератор не заглох.' },
        bad: { title: 'Тишина в «Ковчеге-7»', text: 'Вы изгнали слишком многих, кто мог держать бункер в порядке. Свет погас, воздух стал тяжёлым, а еда закончилась раньше, чем пришла помощь. В зале остались только записи на стенах — и последняя из них: «Мы сами выбрали этот путь».' }
    }
};
