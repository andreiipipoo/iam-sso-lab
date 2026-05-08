// Simple logger with timestamps – replace console.* in codebase
function format(level, msg) {
  const ts = new Date().toISOString();
  return `[${ts}] ${level}: ${msg}`;
}

module.exports = {
  info: (msg) => console.log(format('INFO', msg)),
  warn: (msg) => console.warn(format('WARN', msg)),
  error: (msg) => console.error(format('ERROR', msg)),
};
