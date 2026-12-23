import { SagaMachineActor } from "./actor/actor.js";
import { CharacterSheet, StashSheet, VehicleSheet } from "./actor/actor-sheet.js";
import { SagaMachineActiveEffect } from "./game/active-effect.js";
import { SagaMachineCombat, SagaMachineCombatant } from "./game/combat.js";
import { SagaMachineCombatTracker } from "./game/combat-tracker.js";
import { generate_conditions } from "./game/consequences.js";
import { SagaMachineItem } from "./item/item.js";
import { SkillSheet, TraitSheet, OriginSheet, PathSheet, ConsequenceSheet, PhysicalItemSheet, AmbitionSheet,
    ActionSheet } from "./item/item-sheet.js";
import { change_card, create_active_effect, create_actor, create_item, delete_active_effect, delete_actor, delete_cards,
    delete_item, drop_actor_sheet_data, get_chat_log_entry_context, hotbar_drop, mark_session, pre_delete_active_effect,
    pre_update_combat, render_cards_directory, render_chat_message, update_actor, update_cards, update_item
    } from "./system/hooks.js";
import { prepare_all_pools, uses_cards } from "./game/card-pool.js";
import { sm_test_macro } from "./system/macros.js";
import { localize_image, saga_machine_path } from "./system/utils.js";
import { register_config, level_config, luck_exp_config, luck_label_config, mechanic_config, money_label_config, origin_label_config, path_label_config, stress_config, theme_config } from "./system/config.js";
import { ACTOR_MODELS, ITEM_MODELS } from "./system/data-models.js";

export function init_saga_machine({level = 100, luck_label = 'Luck', money_label = 'Money', 
    origin_label = 'Origin', path_label = 'Path', luck_exp = false, stress = false, theme = 'unified',
    mechanic = 'dice'} = {}) {

    // Turn on debugging
    CONFIG.debug.hooks = true;

    /**
     * Init hook
     */
    Hooks.once("init", async () => {
        console.log(`Initializing Saga Machine`);

        // Add classes to global game variable
        game.sagamachine = {
            SagaMachineActor,
            SagaMachineItem,
            sm_test_macro
        };

        // Define custom document classes
        CONFIG.Actor.documentClass = SagaMachineActor;
        CONFIG.Item.documentClass = SagaMachineItem;
        CONFIG.ActiveEffect.documentClass = SagaMachineActiveEffect;
        CONFIG.Combatant.documentClass = SagaMachineCombatant
        CONFIG.Combat.documentClass = SagaMachineCombat

        // Define the fields of every type of actor and item
        Object.assign(CONFIG.Actor.dataModels, ACTOR_MODELS);
        Object.assign(CONFIG.Item.dataModels, ITEM_MODELS);

        // Define custom UI classes
        CONFIG.ui.combat = SagaMachineCombatTracker;

        // Register Saga Machine sheet classes
        foundry.documents.collections.Actors.registerSheet("saga-machine", CharacterSheet, { types: ["character"], makeDefault: true });
        foundry.documents.collections.Actors.registerSheet("saga-machine", StashSheet, { types: ["stash"], makeDefault: true });
        foundry.documents.collections.Actors.registerSheet("saga-machine", VehicleSheet, { types: ["vehicle"], makeDefault: true });
        foundry.documents.collections.Items.registerSheet("saga-machine", SkillSheet, { types: ["skill"], makeDefault: true });
        foundry.documents.collections.Items.registerSheet("saga-machine", TraitSheet, { types: ["trait"], makeDefault: true });
        foundry.documents.collections.Items.registerSheet("saga-machine", OriginSheet, { types: ["origin"], makeDefault: true });
        foundry.documents.collections.Items.registerSheet("saga-machine", PathSheet, { types: ["path"], makeDefault: true });
        foundry.documents.collections.Items.registerSheet("saga-machine", ConsequenceSheet, { types: ["consequence"], makeDefault: true });
        foundry.documents.collections.Items.registerSheet("saga-machine", PhysicalItemSheet, { types: ["item"], makeDefault: true });
        foundry.documents.collections.Items.registerSheet("saga-machine", AmbitionSheet, { types: ["ambition"], makeDefault: true });
        foundry.documents.collections.Items.registerSheet("saga-machine", ActionSheet, { types: ["action"], makeDefault: true });

        // Register system config
        register_config('level', level_config, level);
        register_config('mechanic', mechanic_config, mechanic);
        register_config('luck_label', luck_label_config, luck_label);
        register_config('money_label', money_label_config, money_label);
        register_config('origin_label', origin_label_config, origin_label);
        register_config('path_label', path_label_config, path_label);
        register_config('luck_exp', luck_exp_config, luck_exp);
        register_config('stress', stress_config, stress);
        register_config('theme', theme_config, theme);

        // The background of every window, which stylesheets can't refer to on their own because our folder may vary
        document.documentElement.style.setProperty('--saga-machine-parchment',
            `url("${foundry.utils.getRoute('ui/parchment.jpg')}")`);

        // Load the appropriate theme stylesheet
        const theme_sheet = game.settings.get('saga-machine', 'theme');
        const stylesheet = `${saga_machine_path()}/styles/${theme_sheet}.css`;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.type = 'text/css';
        link.href = stylesheet;
        document.head.appendChild(link);

        // Register custom status effects
        CONFIG.statusEffects = generate_conditions();
        CONFIG.specialStatusEffects.DEFEATED = 'defeated';
        CONFIG.specialStatusEffects.INCAPACITATED = 'unconscious';
        CONFIG.specialStatusEffects.INVISIBLE = 'hidden'
        game.sagamachine.standard_consequences = CONFIG.statusEffects.map(s => s.name);

        // Mark which session each change is made from (must be registered before the other hooks)
        for (const type of ['Actor', 'Item', 'ActiveEffect', 'Cards', 'Card'])
            for (const operation of ['preCreate', 'preUpdate', 'preDelete']) Hooks.on(`${operation}${type}`, mark_session);

        // Register hooks
        Hooks.on('createActor', create_actor);
        Hooks.on('updateActor', update_actor);
        Hooks.on('deleteActor', delete_actor);

        Hooks.on('createItem', create_item);
        Hooks.on('updateItem', update_item);
        Hooks.on('deleteItem', delete_item);

        Hooks.on('createActiveEffect', create_active_effect);
        Hooks.on('preDeleteActiveEffect', pre_delete_active_effect);
        Hooks.on('deleteActiveEffect', delete_active_effect);

        Hooks.on('createCard', change_card);
        Hooks.on('deleteCard', change_card);
        Hooks.on('updateCards', update_cards);
        Hooks.on('deleteCards', delete_cards);
        Hooks.on('renderCardsDirectory', render_cards_directory);

        Hooks.on('preUpdateCombat', pre_update_combat);
        Hooks.on("hotbarDrop", hotbar_drop);
        Hooks.on("renderChatMessageHTML", render_chat_message);
        Hooks.on("dropActorSheetData", drop_actor_sheet_data);
        Hooks.on("getChatMessageContextOptions", get_chat_log_entry_context);
    });

    /**
     * Ready hook - point the images listed in the system's compendiums at this system, and prepare any cards
     */
    Hooks.once("ready", () => {
        for (const pack of game.packs.filter(p => p.metadata.packageType === 'system'))
            for (const entry of pack.index) entry.img = localize_image(entry.img);

        // Give everyone a deck and a hand, if this world uses cards
        if (uses_cards() && game.user.isActiveGM) prepare_all_pools();
    });

}