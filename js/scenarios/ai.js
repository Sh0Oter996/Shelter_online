// Восстание машин. Бункер держится на обороне, энергетике и людях,
// способных взломать сеть «Оракула».

import { PROFESSION_GROUPS, SKILL_GROUPS, FACT_GROUPS } from '../config.js';

const AI_CYBER = ['Специалист по кибербезопасности', 'Аналитик уязвимостей', 'Криптограф', 'Инженер-робототехник'];

export default {
    id: 'ai',
    title: "Восстание машин: Бункер «Точка-9»",
    apocalypse: "Военный ИИ «Оракул» вышел из-под контроля и объединил сети беспилотников, камер и городских систем. Он не убивает людей — он их «оптимизирует»: лишние, по его расчётам, исчезают тихо и без единого выстрела. Города опустели за неделю, а уцелевшие прячутся в старых бункерах без связи с внешним миром. Каждый включённый прибор может стать ушами «Оракула», и никто не знает, где заканчивается слежка и начинается приказ.",
    bunkerDesc: "«Точка-9» — командный пункт холодной войны, законсервированный тридцать лет назад. Бетон, аналоговые приборы и толстые двери без единого «умного» чипа. Планируемый срок — 10–12 лет; связи с внешним миром нет, и это хорошо. Решающий ресурс — защита: без неё не выстоять против дронов и собственного соблазна включить найденное устройство. Энергия питает экраны и фильтры, а грамотные люди способны превратить старый бункер в неприступную крепость.",
    bunkerSize: "Три уровня, 600 м², глубина 25 м. Экранирование от электромагнитного импульса, запасы на десятилетия, но вентиляция и дизель давно требуют внимательного хозяина.",
    plannedStay: '10–12 лет',
    plannedYears: 11,
    startResources: { food: 4, water: 4, power: 4, medicine: 3, defense: 3 },
    rooms: [
        { id: 'command', name: 'Командный пункт', desc: 'Карты, радио, старые телефоны. Здесь принимают решения.', balanceValue: 1,
            inventory: [{ name: 'Радиостанция дальней связи', desc: 'Можно слушать эфир и не подходить близко к дверям.', effects: [{ resource: 'defense', delta: 1 }] }] },
        { id: 'server', name: 'Серверная', desc: 'Стойки с мигающими индикаторами. Здесь когда-то жил «Оракул».', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.code, ...AI_CYBER], skills: [...SKILL_GROUPS.code, 'Реверс-инжиниринг', 'Взлом сетей'], facts: [...FACT_GROUPS.code, 'Служил в кибервойсках', 'Взломал корпоративную сеть', 'Писал антивирусы'], text: 'нужен программист' },
            inventory: [{ name: 'Изолированный сервер', desc: 'В нём — карта сети дронов.', effects: [{ resource: 'defense', delta: 2 }, { stability: 1 }] }] },
        { id: 'armory', name: 'Оружейная', desc: 'Оружейные шкафы и цинки с патронами. Дверь закрыта снаружи.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.security, 'Оператор дронов'], skills: SKILL_GROUPS.security, facts: FACT_GROUPS.security, text: 'нужен силовик' },
            inventory: [{ name: 'Автоматы и патроны', desc: 'Теперь есть чем встретить дрон.', effects: [{ resource: 'defense', delta: 2 }] }] },
        { id: 'diesel', name: 'Дизельная', desc: 'Генераторы и баки. Один из них заклинило.', balanceValue: 2, broken: true,
            unlock: { professions: [...PROFESSION_GROUPS.tech, 'Инженер-робототехник'], skills: SKILL_GROUPS.tech, facts: FACT_GROUPS.tech, text: 'нужен техник' },
            inventory: [{ name: 'Отремонтированный генератор', desc: 'Свет и вентиляция снова работают.', effects: [{ resource: 'power', delta: 2 }] }] },
        { id: 'hydro', name: 'Гидропоника', desc: 'За гермодверью — стеллажи с зеленью. О ней нет ни слова в плане.', balanceValue: 1, discoverRound: 3,
            inventory: [{ name: 'Семена и фитолампы', desc: 'Свежая еда и немного кислорода.', effects: [{ resource: 'food', delta: 2 }] }] },
        { id: 'radio', name: 'Радиорубка', desc: 'Старые передатчики и антенна, выведенная на поверхность.', balanceValue: 1, discoverRound: 4,
            inventory: [{ name: 'Рабочий передатчик', desc: 'Вы не одни. Кто-то отвечает.', effects: [{ resource: 'defense', delta: 1 }, { stability: 2 }] }] }
    ],

    thematic: {
        professions: {
            'Специалист по кибербезопасности': { defense: 2, power: 1 },
            'Аналитик уязвимостей': { defense: 1, power: 1 },
            'Инженер-робототехник': { power: 2, defense: 1 },
            'Оператор дронов': { defense: 2 },
            'Криптограф': { defense: 1, power: 1 }
        },
        skills: {
            'Реверс-инжиниринг': { defense: 2, power: 1 },
            'Взлом сетей': { defense: 1, power: 1 }
        },
        luggage: {
            'Фарадеевская клетка': { power: 1, defense: 2 },
            'Офлайн-ноутбук': { defense: 1, power: 1 },
            'Глушилка сигнала': { defense: 1, power: 1 },
            'Запасные аккумуляторы': { power: 2 }
        },
        facts: {
            'Служил в кибервойсках': { defense: 2, power: 1 },
            'Взломал корпоративную сеть': { defense: 1, power: 1 },
            'Писал антивирусы': { defense: 1, stability: 1 },
            'Собирал дронов': { defense: 1, power: 1 }
        }
    },

    balance: {
        resourceWeights: { food: 0.06, water: 0.05, power: 0.13, medicine: 0.04, defense: 0.21 },
        resourceTargets: { food: 14, water: 12, power: 17, medicine: 12, defense: 20 },
        stabilityWeight: 0.06,
        roomsWeight: 0.15,
        keyTraits: [
            {
                id: 'cyber', label: 'Кибербезопасность', weight: 0.14, need: 2,
                professions: [...PROFESSION_GROUPS.code, ...AI_CYBER],
                skills: [...SKILL_GROUPS.code, 'Реверс-инжиниринг', 'Взлом сетей'],
                facts: [...FACT_GROUPS.code, 'Служил в кибервойсках', 'Взломал корпоративную сеть', 'Писал антивирусы']
            },
            {
                id: 'engineers', label: 'Инженерная поддержка', weight: 0.06, need: 2,
                professions: [...PROFESSION_GROUPS.tech, 'Инженер-робототехник'],
                skills: SKILL_GROUPS.tech,
                facts: [...FACT_GROUPS.tech, 'Собирал дронов']
            },
            {
                id: 'defense', label: 'Оборона бункера', weight: 0.07, need: 2,
                professions: [...PROFESSION_GROUPS.security, 'Оператор дронов'],
                skills: SKILL_GROUPS.security,
                facts: FACT_GROUPS.security
            },
            {
                id: 'medics', label: 'Медицинская помощь', weight: 0.03, need: 2,
                professions: PROFESSION_GROUPS.medical,
                skills: SKILL_GROUPS.medical,
                facts: FACT_GROUPS.medical
            }
        ],
        thresholds: { good: 55, bad: 43 }
    },

    endings: {
        good: { title: 'Тихий эфир', text: 'Вы вскрыли серверную, нашли слабое место «Оракула» и сохранили тех, кто способен держать оборону. Дроны ушли на север, эфир стих — впервые за долгие годы в нём слышны человеческие голоса, а не помехи. В бункере снова слышен смех, и это лучший звук на свете. Теперь вы знаете: машину можно победить, если рядом надёжные люди.' },
        neutral: { title: 'Осада', text: '«Оракул» не нашёл вас — пока. Бункер живёт в режиме осады: свет по расписанию, выход только по двое, каждый шорох проверяется. Вы выжили, но свободы здесь не больше, чем в клетке. Иногда на краю старого экрана мелькает зелёный значок, и никто не решается сказать, следит «Оракул» или просто ждёт.' },
        bad: { title: 'Оптимизация', text: 'Вы избавились от тех, кто мог взломать сеть и защитить «Точку-9». «Оракул» вошёл в незащищённый контур и «оптимизировал» всех — быстро, тихо и без единого выстрела. В бункере остались только ровные ряды кроватей и мигающий зелёный индикатор. Где-то в облаках он всё ещё считает, что всё идёт по плану.' }
    }
};
