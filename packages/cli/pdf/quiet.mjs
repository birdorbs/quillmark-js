/** Holds back pdf.js's notes on loading without @napi-rs/canvas until `loud.mjs` restores the log. */
export const warn = console.warn;
console.warn = (...args) => {
	if (!/^Warning: Cannot (load "@napi-rs\/canvas"|polyfill)/.test(String(args[0]))) warn(...args);
};
