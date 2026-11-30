import { assertProductionConfig } from "./production-config";

// Importing this module is the production startup check. Import it FIRST in each
// entry point (api env, web env.config, worker cli): the presets validate on
// import and stop at the first broken group, so this must run before them to
// report every problem at once.
assertProductionConfig();
