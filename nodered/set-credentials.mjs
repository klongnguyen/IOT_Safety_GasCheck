// Ghi HIVEMQ_USER / HIVEMQ_PASS vao file credential cua Node-RED (ma hoa AES-256-CTR, dung dinh dang Node-RED),
// de node mqtt-broker "mqtt_broker_hivemq" dang nhap duoc. Duoc goi boi start-nodered.ps1.
// Dung: node set-credentials.mjs <duong-dan-flows.json> [userDir]   (userDir mac dinh ~/.node-red)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const flowsFile = process.argv[2];
const userDir = process.argv[3] || path.join(os.homedir(), '.node-red');
const { HIVEMQ_USER: user, HIVEMQ_PASS: password } = process.env;
if (!flowsFile || !user || !password) { console.error('Thieu HIVEMQ_USER / HIVEMQ_PASS (dien trong nodered/.env)'); process.exit(1); }

// shortcut: chi ho tro khoa he thong cua Node-RED; neu settings.js tu dat credentialSecret thi nhap user/pass tay trong editor.
const settings = path.join(userDir, 'settings.js');
if (fs.existsSync(settings) && /^\s*credentialSecret\s*:/m.test(fs.readFileSync(settings, 'utf8'))) {
  console.error('settings.js dang dat credentialSecret rieng: nhap user/pass tay trong editor (node MQTT broker -> Security).'); process.exit(1);
}
const cfg = path.join(userDir, '.config.runtime.json');
fs.mkdirSync(userDir, { recursive: true });
const rt = fs.existsSync(cfg) ? JSON.parse(fs.readFileSync(cfg, 'utf8')) : {};
if (!rt._credentialSecret) { rt._credentialSecret = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(cfg, JSON.stringify(rt, null, 4)); }
const key = crypto.createHash('sha256').update(rt._credentialSecret).digest();

// Node-RED uu tien <userDir>/flows_cred.json neu file do da ton tai, neu khong moi dung file canh flows.json.
const credName = path.basename(flowsFile, path.extname(flowsFile)) + '_cred' + path.extname(flowsFile);
const credFile = fs.existsSync(path.join(userDir, credName)) ? path.join(userDir, credName) : path.join(path.dirname(flowsFile), credName);

let creds = {};
if (fs.existsSync(credFile)) {
  try {
    const enc = JSON.parse(fs.readFileSync(credFile, 'utf8'))['$'];
    const d = crypto.createDecipheriv('aes-256-ctr', key, Buffer.from(enc.slice(0, 32), 'hex'));
    creds = JSON.parse(d.update(enc.slice(32), 'base64', 'utf8') + d.final('utf8'));
  } catch { creds = {}; } // file cu ma bang khoa khac: ghi de
}
creds.mqtt_broker_hivemq = { user, password };
const iv = crypto.randomBytes(16);
const c = crypto.createCipheriv('aes-256-ctr', key, iv);
fs.writeFileSync(credFile, JSON.stringify({ $: iv.toString('hex') + c.update(JSON.stringify(creds), 'utf8', 'base64') + c.final('base64') }));
console.log(`[nodered] Da ghi credential HiveMQ (user '${user}') vao ${credFile}`);
