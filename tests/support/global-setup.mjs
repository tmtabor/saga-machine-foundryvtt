import { check_build } from './build-check.mjs';
import { FOUNDRY_APP, foundry_version } from './server.mjs';

export default async function global_setup() {
    console.log(`Testing with Foundry ${foundry_version().version} from ${FOUNDRY_APP}\n`);
    await check_build();
}
