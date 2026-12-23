import { saga_machine_path } from "./utils.js";

/**
 * Register the Handlebars helper used by every sheet: Hooks.once('init')
 */
Hooks.once('init', () => Handlebars.registerHelper('rich_text', rich_text));

/**
 * A field with formatted text, which has a button for opening its editor: {{rich_text "system.description"}}
 *
 * @param {string} name - The field's path, which must be listed in the sheet's RICH_TEXT
 * @param {{data: {root: object}}} options - Given by Handlebars
 * @return {Handlebars.SafeString}
 */
function rich_text(name, { data: { root } }) {
    const { document, data, enriched, editable } = root;
    const config = { name, value: foundry.utils.getProperty(data, name) ?? '', enriched: enriched[name], toggled: true,
        disabled: !editable };
    // Actions stored inside of an item can't be looked up
    if (document.collection?.has(document.id)) config.documentUUID = document.uuid;
    return new Handlebars.SafeString(foundry.applications.elements.HTMLProseMirrorElement.create(config).outerHTML);
}

/**
 * Show or hide an element, by sliding it open or closed
 *
 * @param {HTMLElement} element
 * @param {boolean} open
 */
export function slide(element, open) {
    for (const animation of element.getAnimations()) animation.cancel();
    element.style.display = 'block';
    const steps = [{ height: 0, overflow: 'hidden' }, { height: `${element.offsetHeight}px`, overflow: 'hidden' }];
    const animation = element.animate(open ? steps : steps.reverse(), 200);
    if (!open) animation.onfinish = () => element.style.display = 'none';
}

/**
 * What the sheets of actors and items have in common
 *
 * A sheet's template is a single <form>. It is given a copy of the document's data in "data", so subclasses can add
 * values for display to that copy in _prepareContext(). They add what happens when things are clicked or changed in
 * activate_listeners(), which is only called if the user may edit the document.
 *
 * Tabs are links in a <nav class="sheet-tabs tabs"> with data-action="tab", data-group="primary" and data-tab. Images
 * are changed with data-action="editImage" and data-edit="img".
 *
 * @param {typeof DocumentSheetV2} Base - ActorSheetV2 or ItemSheetV2
 */
export const SagaMachineSheet = Base => class extends foundry.applications.api.HandlebarsApplicationMixin(Base) {
    static DEFAULT_OPTIONS = {
        tag: 'div',         // The form is in the template instead
        classes: ['saga-machine', 'themed', 'theme-light'],     // Our styles have dark text on a light background
        window: { resizable: true },
        form: { submitOnChange: true, closeOnSubmit: false }
    };

    /**
     * Where the scroll position should be kept when the sheet is drawn again
     *
     * @type {string[]}
     */
    static SCROLLABLE = [];

    /**
     * The paths of the fields with formatted text
     *
     * @type {string[]}
     */
    static RICH_TEXT = ['system.description'];

    tabGroups = { primary: 'basics' };

    /** Whether something changed while an editor was open, so the sheet needs to be drawn again */
    #out_of_date = false;

    /**
     * The path of the template, inside of the system's folder
     *
     * @return {string}
     */
    get template() { throw new Error('Not implemented'); }

    /** @override */
    get title() { return this.document.name; }

    /** @override */
    get form() { return this.element?.querySelector('form') ?? null; }

    /**
     * Class names are changed by bundlers (like Parcel), so don't use them in the ID
     *
     * @inheritDoc
     * @override
     */
    _initializeApplicationOptions(options) {
        options = super._initializeApplicationOptions(options);
        const { documentName, uuid } = options.document;
        options.uniqueId = `saga-machine-${documentName.toLowerCase()}-${uuid.replaceAll('.', '-')}`;
        return options;
    }

    /***********
     * DRAWING *
     ***********/

    /** @override */
    _configureRenderParts() {
        return { sheet: { template: `${saga_machine_path()}/${this.template}`, templates: [],
            scrollable: this.constructor.SCROLLABLE } };
    }

    /**
     * Don't draw the sheet again while an editor is open, since that would lose what has been written
     *
     * @inheritDoc
     * @override
     */
    _canRender(options) {
        if (super._canRender(options) === false) return false;
        if (!this.element?.querySelector('prose-mirror.active')) return;
        this.#out_of_date = true;
        if (options.force) this.bringToFront();
        return false;
    }

    /**
     * @inheritDoc
     * @override
     */
    async _prepareContext(options) {
        const { document, isEditable } = this;
        const data = document.toObject(false);
        data.system = foundry.utils.deepClone({ ...document.system });      // With the calculated values too
        const enriched = {};
        for (const path of this.constructor.RICH_TEXT)
            enriched[path] = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
                foundry.utils.getProperty(data, path) ?? '', { secrets: document.isOwner, relativeTo: document });

        return Object.assign(await super._prepareContext(options), { data, enriched, owner: document.isOwner,
            cssClass: isEditable ? 'editable' : 'locked' });
    }

    /**
     * Show the open tab before the new version replaces the old one, or else its scroll position can't be kept
     *
     * @inheritDoc
     * @override
     */
    async _renderHTML(context, options) {
        const rendered = await super._renderHTML(context, options);
        const tabs = [...rendered.sheet.querySelectorAll('.sheet-tabs [data-tab]')];
        if (tabs.length && !tabs.some(tab => tab.dataset.tab === this.tabGroups.primary))
            this.tabGroups.primary = tabs[0].dataset.tab;
        for (const element of [...tabs, ...rendered.sheet.querySelectorAll('.tab[data-group=primary]')])
            element.classList.toggle('active', element.dataset.tab === this.tabGroups.primary);
        return rendered;
    }

    /**
     * Set up the form as soon as it is on the page, so that nothing done to it can be missed
     *
     * @inheritDoc
     * @override
     */
    _attachPartListeners(part_id, form, options) {
        super._attachPartListeners(part_id, form, options);
        this.#out_of_date = false;
        form.addEventListener('submit', event => this._onSubmitForm(this.options.form, event));
        form.addEventListener('change', event => this._onChangeForm(this.options.form, event));
        form.addEventListener('close', () => { if (this.#out_of_date) this.render(); }, { capture: true });    // An editor
        if (this.isEditable) this.activate_listeners(form);
    }

    /** @override */
    _toggleDisabled(disabled) {
        for (const element of this.form.elements) element.disabled = disabled;
        for (const block of this.form.querySelectorAll('secret-block')) block.revealable = !disabled;
    }

    /****************
     * INTERACTIONS *
     ****************/

    /**
     * Set what happens when things on the sheet are clicked or changed. Only called if the user may edit the document.
     *
     * @param {HTMLFormElement} form
     */
    activate_listeners(form) {}

    /**
     * Handle an event on every matching element
     *
     * @param {string} selector
     * @param {string} type - Such as click or change
     * @param {function(Event): *} handler - Called with the sheet as "this"
     */
    listen(selector, type, handler) {
        for (const element of this.form.querySelectorAll(selector)) element.addEventListener(type, handler.bind(this));
    }

    /**
     * Save any change, even one made just as the sheet is being drawn again, which Foundry would ignore
     *
     * @inheritDoc
     * @override
     */
    _onChangeForm(config, event) {
        if (!event.currentTarget.isConnected) return;
        if (event.target.closest('secret-block')) return super._onChangeForm(config, event);
        if (config.submitOnChange) this._onSubmitForm(config, event);
    }

    /**
     * When formatted text is saved, leave out the other fields. They may be out of date, since the sheet isn't drawn again
     * while an editor is open.
     *
     * @inheritDoc
     * @override
     */
    _processFormData(event, form, form_data) {
        const { tagName, name, value } = event?.target ?? {};
        if (tagName === 'PROSE-MIRROR') return foundry.utils.expandObject({ [name]: value });
        return super._processFormData(event, form, form_data);
    }

    /**
     * Save anything still being written when the sheet is closed
     *
     * @inheritDoc
     * @override
     */
    async _preClose(options) {
        await super._preClose(options);
        if (!this.isEditable || options.submit === false) return;

        // Other fields may be out of date, so only save what is being edited. Leaving a field and closing an editor do that.
        if (this.#out_of_date) {
            if (this.form.contains(document.activeElement)) document.activeElement.blur();
            for (const editor of this.form.querySelectorAll('prose-mirror.active')) editor.save();
            return;
        }
        try { await this.submit(); }
        catch (error) { ui.notifications.error(error, { console: true }); }
    }
};
