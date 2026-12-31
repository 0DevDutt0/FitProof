/** Where the parts of the test stack listen. All on this computer. */
export const APP_PORT = 3100;
export const GROQ_PORT = 3101;
export const MONGO_PORT = 3102;

export const APP_URL = `http://127.0.0.1:${APP_PORT}`;
export const GROQ_URL = `http://127.0.0.1:${GROQ_PORT}`;
export const MONGO_URI = `mongodb://127.0.0.1:${MONGO_PORT}/`;

/** Everything the app printed during the run. */
export const SERVER_LOG = "test-results/server.log";
