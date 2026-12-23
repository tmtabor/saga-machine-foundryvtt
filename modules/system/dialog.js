/**
 * Open a dialog with a single button, which is also pressed by Enter. Escape closes it without doing anything.
 *
 * @param {object} config
 * @param {string} config.title
 * @param {string} config.content - The fields, as HTML without a <form> around it
 * @param {string} [config.label] - Text of the button
 * @param {string} [config.icon] - Icon of the button
 * @param {function(HTMLFormElement)} config.submit - Called when the button is pressed. The dialog doesn't wait for it.
 * @param {function(HTMLFormElement)} [config.render] - Called once the dialog is open, to set up its fields
 * @return {Promise<DialogV2>}
 */
export async function open_dialog({ title, content, label = 'OK', icon = 'fas fa-check', submit, render }) {
    const dialog = new foundry.applications.api.DialogV2({
        classes: ['saga-machine', 'themed', 'theme-light'],
        window: { title },
        position: { width: 400 },
        content,
        buttons: [{ action: 'submit', label, icon, default: true, callback: (event, button) => { submit(button.form); } }]
    });
    await dialog.render({ force: true });
    render?.(dialog.element.querySelector('form'));
    return dialog;
}
