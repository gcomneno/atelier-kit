// Disposable client only. No imports from or writes to the canonical site.
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const mode = fs.readFileSync('http-mode', 'utf8');
const args = process.argv.slice(2);
const port = Number(args[args.indexOf('--port') + 1]);
if (process.env.ATELIER_STUDIO !== '1' || !args.includes('--strictPort') || args[args.indexOf('--host') + 1] !== '127.0.0.1') process.exit(91);
// Independent emergency deadline. Harnesses additionally retain pidfds or an
// outer Job Object, so cleanup never depends solely on the tested manager.
setTimeout(() => process.exit(124), 20_000);
if (process.platform === 'linux') {
  let pid = process.pid;
  for (let depth = 0; depth < 128; depth++) {
    const text = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(/\) /).at(-1).split(' ');
    fs.appendFileSync('identities', `${pid} ${text[19]}\n`);
    if (Number(text[2]) === pid) break;
    pid = Number(text[1]);
  }
}
fs.writeFileSync('http-process', String(process.pid));
if (mode === 'refuse') process.on('SIGTERM', () => {});
const respond = (req, res) => {
  fs.writeFileSync('http-observed', req.url);
  res.writeHead(200); res.end('disposable owned Studio');
};
const server = mode === 'tcp-only' ? net.createServer(() => {}) : http.createServer(respond);
if (mode !== 'no-http') server.listen(port, '127.0.0.1', () => fs.writeFileSync('http-listening', String(port)));
setInterval(() => {
  if (fs.existsSync('exit-launcher')) process.exit(92);
  if (fs.existsSync('close-listener')) server.close();
}, 25);
