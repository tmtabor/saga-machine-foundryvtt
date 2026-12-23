/**
 * The fields that are saved for every type of actor and item. plans/DATA_MODELS.md explains what each one is for.
 *
 * Foundry only keeps the fields listed here. The types are also listed under documentTypes in system.json, and in that of
 * any other system that includes this one.
 */
const { ArrayField, BooleanField, HTMLField, NumberField, ObjectField, SchemaField, StringField } = foundry.data.fields;

const STATS = ['strength', 'dexterity', 'speed', 'endurance', 'intelligence', 'perception', 'charisma', 'determination'];

/****************
 * FIELD TYPES  *
 ****************/

/** A number. Text from older versions is converted, and an empty field counts as 0, unless it may be empty. */
class Amount extends NumberField {
    static get _defaults() { return Object.assign(super._defaults, { required: true, nullable: false, initial: 0 }); }

    /** @override */
    clean(value, ...options) {
        if (value === null || value === '') value = this.nullable ? null : 0;
        else if (typeof value === 'string') value = Number.isFinite(Number(value)) ? Number(value) : parseFloat(value);
        return super.clean(Number.isNaN(value) ? undefined : value, ...options);
    }
}

/** Text on one line. Older versions sometimes saved a list instead. */
class Text extends StringField {
    static get _defaults() { return Object.assign(super._defaults, { required: true, initial: '' }); }

    /** @override */
    _cast(value) { return Array.isArray(value) ? value.join(', ') : super._cast(value); }
}

/** A list of short texts, such as properties. Can be given as text, with commas between them. */
class TextList extends ArrayField {
    constructor(options, context) { super(new StringField({ required: true }), options, context); }

    /** @override */
    _cast(value) {
        return typeof value === 'string' ? value.split(',').map(text => text.trim()).filter(text => text) : super._cast(value);
    }
}

const amount = (initial = 0) => new Amount({ initial });
const text = (initial = '') => new Text({ initial });
const flag = (initial = false) => new BooleanField({ initial });
const formatted_text = () => new HTMLField({ required: true, initial: '' });
const group = fields => new SchemaField(fields);

/** One field of the same kind for each name */
const each = (names, field) => Object.fromEntries(names.map(name => [name, field()]));

/****************
 * ACTORS       *
 ****************/

const armor = () => group({ value: amount(), properties: new ObjectField(), custom: flag() });

const defense = () => group({ value: amount(), tn: amount(), roll: amount(), custom: flag(), test: text(),
    round_tn: amount(), dodge_on: flag(), parry_on: flag() });

const health = () => group({ value: amount(), max: amount(), fatigue: amount(), custom: flag() });

export class CharacterModel extends foundry.abstract.TypeDataModel {
    /** @override */
    static defineSchema() {
        return {
            stats: group(each(STATS, () => group({ value: amount(5) }))),
            scores: group({
                armor: armor(),
                defense: defense(),
                encumbrance: group({ value: amount(), max: amount(), custom: flag() }),
                health: health(),
                luck: group({ value: amount(5), max: amount(5), custom: flag() }),
                move: group({ value: amount(5), custom: flag() }),
                willpower: group({ value: amount(), tn: amount(), roll: amount(), custom: flag(), round_tn: amount(),
                    resist_on: flag() })
            }),
            fast_turn: flag(),
            wealth: group({ lifestyle: text('Average'), money: amount() }),
            experiences: group({ total: amount(), spent: amount(), unspent: amount(), level: text('Novice') }),
            modifiers: group({
                stats: group(each(STATS, () => new TextList())),
                scores: group(each(['move', 'defense', 'willpower', 'health', 'armor', 'luck', 'encumbrance'], () => new TextList())),
                other: group(each(['attack', 'defense', 'bulky'], () => new TextList()))
            }),
            npc: flag(),
            gmnotes: formatted_text(),
            notes: formatted_text()
        };
    }
}

export class StashModel extends foundry.abstract.TypeDataModel {
    /** @override */
    static defineSchema() {
        return {
            type: text('Stash'),
            wealth: group({ money: amount(), total: amount() }),
            encumbrance: group({ value: amount(), max: amount() }),
            notes: formatted_text()
        };
    }
}

export class VehicleModel extends foundry.abstract.TypeDataModel {
    /** @override */
    static defineSchema() {
        return {
            scores: group({
                armor: armor(),
                crew: group({ value: new Amount({ nullable: true, initial: null }), crewmen: amount(), passengers: amount(),
                    positions: new ArrayField(group({ position: text('Captain'), character: text() })) }),
                defense: defense(),
                handling: group({ banes: amount(), boons: amount(), label: text(), custom: flag() }),
                health: health(),
                move: group({ value: amount(), custom: flag() }),
                size: group({ value: amount(), custom: flag() }),
                space: group({ value: amount(), max: amount(), custom: flag() })
            }),
            fast_turn: flag(),
            cost: amount(),
            availability: text(),
            modifiers: group({
                scores: group(each(['move', 'defense', 'health', 'armor', 'encumbrance'], () => new TextList())),
                other: group(each(['attack', 'defense'], () => new TextList()))
            }),
            notes: formatted_text()
        };
    }
}

/****************
 * ITEMS        *
 ****************/

const specialized = () => ({ specialization: text(), specialized: flag() });

/** Actions that an item provides. Each is the data of a whole action, instead of a document of its own. */
const actions = () => new ArrayField(new ObjectField());

export class ActionModel extends foundry.abstract.TypeDataModel {
    /** @override */
    static defineSchema() {
        return {
            group: text('Actions'),
            stat: text('strength'),
            skill: text(),
            tn: text(),
            modifiers: new TextList(),
            properties: new TextList(),
            attack_option: flag(),
            action_effects: new ArrayField(new ObjectField()),
            description: formatted_text()
        };
    }
}

export class AmbitionModel extends foundry.abstract.TypeDataModel {
    /** @override */
    static defineSchema() { return { type: text(), description: formatted_text() }; }
}

export class SkillModel extends foundry.abstract.TypeDataModel {
    /** @override */
    static defineSchema() {
        return { group: text('General Skills'), default: text(), ranked: flag(true), rank: amount(), free_ranks: amount(),
            ...specialized(), actions: actions(), description: formatted_text() };
    }
}

export class TraitModel extends foundry.abstract.TypeDataModel {
    /** @override */
    static defineSchema() {
        return { group: text('General Traits'), ranked: flag(), rank: amount(1), free_ranks: amount(), cost: amount(),
            requirements: text(), ...specialized(), actions: actions(), description: formatted_text() };
    }
}

export class OriginModel extends foundry.abstract.TypeDataModel {
    /** @override */
    static defineSchema() {
        return { rank: amount(1), cost: amount(), requirements: text(), stats: text(), skills: text(), traits: text(),
            equipment: text(), description: formatted_text() };
    }
}

export class PathModel extends foundry.abstract.TypeDataModel {
    /** @override */
    static defineSchema() {
        return { requirements: text(), stats: text(), skills: text(), traits: text(), equipment: text(),
            description: formatted_text() };
    }
}

export class ConsequenceModel extends foundry.abstract.TypeDataModel {
    /** @override */
    static defineSchema() {
        return { ranked: flag(), rank: amount(1), free_ranks: amount(), ...specialized(), description: formatted_text() };
    }
}

export class PhysicalItemModel extends foundry.abstract.TypeDataModel {
    /** @override */
    static defineSchema() {
        return {
            container_id: new StringField({ required: true, nullable: true, blank: false, initial: null }),
            quantity: amount(1),
            uses: new Amount({ nullable: true, initial: null }),
            properties: new TextList(),
            group: text(),
            carried: flag(true),
            equipped: flag(),
            load: flag(),
            tl: amount(),
            availability: text('common'),
            cost: amount(),
            actions: actions(),
            description: formatted_text()
        };
    }

    /**
     * The ID of an item's container was called "parent", which in a data model always means the document it belongs to
     *
     * @inheritDoc
     * @override
     */
    static migrateData(source, options) {
        if (source.parent !== undefined && source.container_id === undefined) source.container_id = source.parent;
        return super.migrateData(source, options);
    }
}

/** By type, for CONFIG.Actor.dataModels */
export const ACTOR_MODELS = { character: CharacterModel, stash: StashModel, vehicle: VehicleModel };

/** By type, for CONFIG.Item.dataModels */
export const ITEM_MODELS = { skill: SkillModel, trait: TraitModel, origin: OriginModel, path: PathModel,
    consequence: ConsequenceModel, item: PhysicalItemModel, ambition: AmbitionModel, action: ActionModel };
