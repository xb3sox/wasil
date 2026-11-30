import { assertProductionConfig } from "./production-config";

// The web app's production startup check: everything the server needs plus the
// web app's own public settings. Import it FIRST in the web env config.
assertProductionConfig(process.env, "web");
