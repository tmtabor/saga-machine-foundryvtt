/**
 * Capitalize the first letter of the string
 *
 * @param {string} word
 * @returns {string}
 * @private
 */
export function capitalize(word) {
	return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Get the actor from the specified IDs, return null if none found
 *
 * @param {string} uuid
 * @param {string} scene_id
 * @param {string} token_id
 * @param {string} actor_id
 * @returns {SagaMachineActor|null}
 */
export function token_actor({uuid=null, scene_id=null, token_id=null, actor_id=null}) {
	if (uuid) return fromUuidSync(uuid) || null;
	else if (scene_id && token_id) return game.scenes.get(scene_id)?.tokens.get(token_id)?.actor || null;
	else if (actor_id) return game.actors.get(actor_id) || null;
	else return null;
}

/**
 * Returns the median value from an array of numbers
 *
 * @param {number[]} arr
 * @returns {number}
 */
export function median(arr) {
	const mid = Math.floor(arr.length / 2), nums = [...arr].sort((a, b) => a - b);
	return arr.length % 2 !== 0 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

/**
 * Returns a random member of the provided list
 *
 * @param {*[]} member_list
 * @returns {*}
 */
export function random_member(member_list) {
	return member_list[Math.floor(Math.random() * member_list.length)];
}

/**
 * Take the long-form stat name and return the standard capitalized abbreviation
 *
 * @param stat
 * @return {string}
 */
export function stat_abbreviation(stat) {
	if      (stat.toLowerCase() === 'strength')		 return 'Str';
	else if (stat.toLowerCase() === 'dexterity') 	 return 'Dex';
	else if (stat.toLowerCase() === 'speed') 		 return 'Spd';
	else if (stat.toLowerCase() === 'endurance') 	 return 'End';
	else if (stat.toLowerCase() === 'intelligence')  return 'Int';
	else if (stat.toLowerCase() === 'perception') 	 return 'Per';
	else if (stat.toLowerCase() === 'charisma') 	 return 'Chr';
	else if (stat.toLowerCase() === 'determination') return 'Det';
	else return capitalize(stat);
}

/**
 * Generates a standard test label
 *
 * @param stat
 * @param skill
 * @param tn
 * @return {string}
 */
export function test_label(stat, skill, tn) {
	const stat_label = stat ? stat_abbreviation(stat) : '';
	const skill_label = skill ? `/${skill}` : '';
	const tn_label = tn ? (isNaN(tn) ? ` vs. ${tn}` : `-${tn}`) : '';
	return stat_label + skill_label + tn_label;
}

/**
 * Generate an ID for a Document that does not get persisted in the database
 *
 * @return {string}
 */
export function mock_id() {
	return btoa(Number(Math.random()*10000).toString()).substring(1, 17)
}

/**
 * Get the config value from the world's specified key, returning the default value if not found
 *
 * @param {string} key
 * @param {*} default_value
 * @return {*}
 */
export function system_setting(key, default_value=null) {
	try { return game.settings.get('saga-machine', key); }
	catch (e) { return default_value; }
}

/**
 * Load the template partials with the specified names
 * 
 * @param {Object[]} partials - An array of objects with name and path properties
 */
export async function load_template_partials(partials) {
	for (const partial of partials) {
		const template = await foundry.applications.handlebars.getTemplate(partial.path);
		Handlebars.registerPartial(partial.name, template);
	}
}

/**
 * Returns the path to the Saga Machine system implementation 
 * 
 * @return {string}
 */
export function saga_machine_path() {
	if (game.system.id === 'saga-machine') return 'systems/saga-machine';
	else return `systems/${game.system.id}/saga-machine`;
}


/**
 * Returns the scope under which Saga Machine document flags are stored
 *
 * Foundry only accepts the active system's ID as a system flag scope, and child systems have their own ID
 *
 * @return {string}
 */
export function flag_scope() {
	return game.system.id;
}

/**
 * Point a Saga Machine image at the running system. Compendium data always uses the paths of the standalone system,
 * which are different when Saga Machine is embedded in a child system.
 *
 * @param {string} src
 * @return {string}
 */
export function localize_image(src) {
	const standalone = 'systems/saga-machine/';
	return src?.startsWith(standalone) ? `${saga_machine_path()}/${src.slice(standalone.length)}` : src;
}

/**
 * Run a task after all earlier tasks with the same key have finished, whether or not they succeeded
 *
 * @param {Map<string, Promise<*>>} queue - The last task for each key
 * @param {string} key
 * @param {function(): Promise<*>} task
 * @return {Promise<*>} - The result of the task
 */
export async function run_in_order(queue, key, task) {
	const previous = queue.get(key) ?? Promise.resolve();
	const current = previous.catch(() => {}).then(task);
	queue.set(key, current);
	try { return await current; }
	finally { if (queue.get(key) === current) queue.delete(key); }
}

/**
 * Separate a skill's name from its specialization, which is the last part in parentheses
 *
 * Ex: "Alternate Form (Wolf)" is the skill "Alternate Form" with the specialization "Wolf"
 *
 * @param {string} full_name
 * @return {{skill: string, specialization: string|null}}
 */
export function parse_skill(full_name) {
	const match = full_name.match(/^(.*\S)\s*\(([^()]+)\)\s*$/);
	return match ? { skill: match[1], specialization: match[2] } : { skill: full_name, specialization: null };
}
