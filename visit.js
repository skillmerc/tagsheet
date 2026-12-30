import config from "./app/config.js";
import { createCounter } from "./app/count.js";
createCounter(config, "landing").view();
