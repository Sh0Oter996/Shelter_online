// Вторжение. Ключевые параметры — defense и энергия; исход решают
// биологи, инженеры, военные и те, кто сможет понять чужую технологию.

import { PROFESSION_GROUPS, SKILL_GROUPS, FACT_GROUPS } from '../config.js';

const ALIEN_SCIENTISTS = ['Ксенобиолог', 'Ксенолог', 'Астрофизик'];
const ALIEN_TECH = ['Специалист по трофейным технологиям'];
const ALIEN_ARMY = ['Оператор ПВО'];

export default {
    id: 'alien',
    title: "Вторжение: Бункер «Обсидиан»",
    apocalypse: "Над крупными городами появились корабли — без опознавательных знаков, без ответа на сигналы. Они не вступали в бой: только сканировали, забирали людей и исчезали в низких облаках. Военные успели загнать уцелевших в глубокие командные бункеры, но связь с поверхностью пропала уже неделю назад. Никто не знает, чего хотят пришельцы и сколько их ещё.",
    bunkerDesc: "«Обсидиан» — глубокий командный бункер, построенный на случай ядерной войны: четыре уровня, автономные системы, гермодвери. Планируемый срок — 20–30 лет; пришельцы пока не нашли вход. Здесь главное — защита: щиты, оружие и люди, готовые встретить врага. Энергия питает щиты и системы, а учёные и медики могут понять, с чем именно вы столкнулись.",
    bunkerSize: "Четыре уровня, 1 100 м², глубина 60 м. Автономность — до тридцати лет без выхода на поверхность, но реактор и щиты требуют постоянной нагрузки специалистов.",
    plannedStay: '20–30 лет',
    plannedYears: 25,
    startResources: { food: 4, water: 5, power: 4, medicine: 3, defense: 4 },
    rooms: [
        { id: 'command', name: 'Командный центр', desc: 'Экраны, карты и дальняя связь. Здесь пытаются понять, чего хотят пришельцы.', balanceValue: 1,
            inventory: [{ name: 'Станция слежения', desc: 'Можно засечь корабли раньше.', effects: [{ resource: 'defense', delta: 1 }] }] },
        { id: 'xenolab', name: 'Ксенолаборатория', desc: 'Странные образцы в колбах и записи на незнакомом языке.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.clinical, ...ALIEN_SCIENTISTS], skills: [...SKILL_GROUPS.medical, 'Анализ инопланетных сигналов'], facts: [...FACT_GROUPS.medical, 'Работал в закрытом НИИ', 'Изучал обломки корабля'], text: 'нужен биолог или медик' },
            inventory: [{ name: 'Сыворотка на основе образцов', desc: 'Может спасти от неизвестной инфекции.', effects: [{ resource: 'medicine', delta: 2 }, { stability: 1 }] }] },
        { id: 'generator', name: 'Генераторная', desc: 'Реактор и резервные батареи. Питает щиты и гермодвери.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.tech, ...ALIEN_TECH], skills: [...SKILL_GROUPS.tech, 'Дешифровка'], facts: [...FACT_GROUPS.tech, 'Работал в закрытом НИИ'], text: 'нужен техник' },
            inventory: [{ name: 'Резервный реактор', desc: 'Энергии хватит на десятилетия.', effects: [{ resource: 'power', delta: 2 }] }] },
        { id: 'armory', name: 'Оружейная', desc: 'Армейские шкафы и тяжёлое оружие. Замок с кодом.', balanceValue: 2, locked: true,
            unlock: { professions: [...PROFESSION_GROUPS.security, ...ALIEN_ARMY], skills: [...SKILL_GROUPS.security, 'Пилотирование дронов'], facts: [...FACT_GROUPS.security, 'Служил в войсках ПВО'], text: 'нужен силовик' },
            inventory: [{ name: 'Тяжёлое оружие', desc: 'Если пришельцы найдут вход, будет чем ответить.', effects: [{ resource: 'defense', delta: 2 }] }] },
        { id: 'hydro', name: 'Гидропоника', desc: 'В техническом отсеке — стеллажи с зеленью. О ней нет ни слова в плане.', balanceValue: 1, discoverRound: 3,
            inventory: [{ name: 'Семена и фитолампы', desc: 'Свежая еда и кислород.', effects: [{ resource: 'food', delta: 2 }] }] },
        { id: 'hangar', name: 'Ангар дронов', desc: 'Загерметизированный ангар с трофейным дроном пришельцев.', balanceValue: 2, discoverRound: 4,
            inventory: [{ name: 'Трофейный дрон', desc: 'Можно изучить его сеть и защитить бункер.', effects: [{ resource: 'defense', delta: 2 }] }] }
    ],

    thematic: {
        professions: {
            'Ксенобиолог': { medicine: 2, stability: 1 },
            'Ксенолог': { defense: 1, power: 1, stability: 1 },
            'Астрофизик': { power: 1, stability: 1 },
            'Оператор ПВО': { defense: 2, power: 1 },
            'Специалист по трофейным технологиям': { defense: 1, power: 2 }
        },
        skills: {
            'Анализ инопланетных сигналов': { power: 1, defense: 1 },
            'Дешифровка': { defense: 1, power: 1 },
            'Пилотирование дронов': { defense: 2 }
        },
        luggage: {
            'Обломок НЛО': { power: 2, defense: 1 },
            'Сканер аномалий': { defense: 2, power: 1 },
            'Записи контактов': { stability: 1, defense: 1 },
            'Энергоячейка пришельцев': { power: 2 }
        },
        facts: {
            'Служил в войсках ПВО': { defense: 2, power: 1 },
            'Работал в закрытом НИИ': { power: 1, defense: 1 },
            'Расшифровал первый сигнал': { defense: 1, power: 1 },
            'Изучал обломки корабля': { power: 2, defense: 1 }
        }
    },

    balance: {
        resourceWeights: { food: 0.05, water: 0.05, power: 0.12, medicine: 0.07, defense: 0.22 },
        resourceTargets: { food: 14, water: 14, power: 19, medicine: 14, defense: 20 },
        stabilityWeight: 0.06,
        roomsWeight: 0.15,
        keyTraits: [
            {
                id: 'xenobiologists', label: 'Ксенобиологи и медики', weight: 0.09, need: 2,
                professions: [...PROFESSION_GROUPS.clinical, ...ALIEN_SCIENTISTS],
                skills: [...SKILL_GROUPS.medical, 'Анализ инопланетных сигналов'],
                facts: [...FACT_GROUPS.medical, 'Работал в закрытом НИИ', 'Изучал обломки корабля']
            },
            {
                id: 'engineers', label: 'Инженеры и техники', weight: 0.08, need: 2,
                professions: [...PROFESSION_GROUPS.tech, ...ALIEN_TECH],
                skills: [...SKILL_GROUPS.tech, 'Пилотирование дронов'],
                facts: [...FACT_GROUPS.tech, 'Изучал обломки корабля']
            },
            {
                id: 'army', label: 'Оборона «Обсидиана»', weight: 0.08, need: 2,
                professions: [...PROFESSION_GROUPS.security, ...ALIEN_ARMY],
                skills: [...SKILL_GROUPS.security, 'Пилотирование дронов'],
                facts: [...FACT_GROUPS.security, 'Служил в войсках ПВО']
            },
            {
                id: 'science', label: 'Научная разведка', weight: 0.03, need: 2,
                professions: [...ALIEN_SCIENTISTS, 'Программист', 'Системный администратор', 'Радиоинженер', 'Криминалист'],
                skills: ['Анализ инопланетных сигналов', 'Дешифровка', 'Программирование', 'Радиосвязь'],
                facts: ['Работал в закрытом НИИ', 'Расшифровал первый сигнал', 'Работал в лаборатории']
            }
        ],
        thresholds: { good: 56, bad: 45 }
    },

    endings: {
        good: { title: 'Щит «Обсидиана»', text: 'Вы сохранили инженеров и биологов, запустили резервный реактор и разобрали трофейного дрона. Щиты «Обсидиана» держат, а на поверхность отправлены первые разведчики — пришельцы ушли или просто пока не вернулись. Впервые за много дней вы смотрите на звёзды не со страхом, а с надеждой. Если они вернутся, вы будете готовы.' },
        neutral: { title: 'Тишина под землёй', text: '«Обсидиан» держится, но связь с миром потеряна. Вы экономите энергию, считаете пайки и слушаете эфир, где сквозь помехи иногда пробиваются чужие сигналы. Пришельцы не нашли вход — пока. Каждый день похож на предыдущий, и только датчики на верхнем уровне напоминают: где-то там всё ещё кто-то есть.' },
        bad: { title: 'Контакт', text: 'Вы изгнали тех, кто мог разобраться в технологиях пришельцев и защитить бункер. Однажды ночью щиты отключились, и гермодверь открылась сама — тихо, будто её пригласили. Утром в «Обсидиане» не осталось ни одного человека; только на главном экране мигала новая строка на незнакомом языке.' }
    }
};
