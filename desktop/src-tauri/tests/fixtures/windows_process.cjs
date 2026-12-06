// Disposable npm fixture only. Every Node process exits independently after
// 20 seconds; the Rust harness also encloses the entire chain in a separate
// emergency Job Object with a watchdog. No canonical site or network service.
const fs = require('node:fs');
const cp = require('node:child_process');
const path = require('node:path');
const mode = fs.readFileSync('mode.txt', 'utf8');
const role = ['leaf', 'late'].includes(process.argv[2]) ? process.argv[2] : 'root';
const write = (name, value) => fs.writeFileSync(name, JSON.stringify(value));
setTimeout(() => process.exit(124), 20_000);
process.on('SIGBREAK', () => {
  write(`break-${process.pid}.json`, { role });
  if (mode === 'fork-on-break' && role === 'root') {
    const child = cp.spawn(process.execPath, [__filename, 'late'], { stdio: 'ignore' });
    child.unref();
  }
  if (mode === 'graceful') process.exit(0);
});
if (role === 'root') {
  const child = cp.spawn(process.execPath, [__filename, 'leaf'], { stdio: 'ignore' });
  child.unref();
}
write(`process-${process.pid}.json`, {
  pid: process.pid, parent: process.ppid, role, args: process.argv.slice(2),
  studio: process.env.ATELIER_STUDIO, cwd: process.cwd()
});
