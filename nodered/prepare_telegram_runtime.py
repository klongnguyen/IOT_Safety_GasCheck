"""Back up and prepare Telegram runtime; never stop processes or send messages."""
import argparse
import json
import re
from datetime import datetime
from pathlib import Path
from urllib.request import Request, urlopen

parser = argparse.ArgumentParser()
parser.add_argument('--runtime-dir', default='E:/CodexBuildCache/nodered/telegram-runtime')
args = parser.parse_args()
root = Path(__file__).resolve().parent
with urlopen(Request('http://localhost:1880/flows', headers={'Node-RED-API-Version': 'v2'}), timeout=5) as response:
    snapshot = json.load(response)
source = json.loads((root / 'flows.json').read_text(encoding='utf-8'))
current = {n['id']: n for n in snapshot['flows']}
expected = {n['id']: n for n in source}
for nid in ['node_fn_alert_dispatcher', 'node_http_telegram', 'mqtt_broker_hivemq', 'tls_hivemq']:
    if nid not in current:
        raise SystemExit('Different runtime node IDs; no changes made: ' + nid)
for key in ['broker', 'port', 'usetls']:
    if current['mqtt_broker_hivemq'].get(key) != expected['mqtt_broker_hivemq'].get(key):
        raise SystemExit('Runtime Cloud broker differs; no changes made.')
target = Path(args.runtime_dir).resolve()
target.mkdir(parents=True, exist_ok=True)
backup = target / ('before-telegram-' + datetime.now().strftime('%Y%m%d-%H%M%S') + '.json')
backup.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2), encoding='utf-8')
# Copy project-owned nodes, including layout groups and links. Keep unrelated nodes.
changed = list(expected)
new = []
for nid in ['node_fn_air_alert','node_debug_blocked']:
    incoming=any(nid in wire for n in snapshot['flows'] for wire in n.get('wires',[]))
    if nid in current and not incoming:
        snapshot['flows']=[n for n in snapshot['flows'] if n['id']!=nid]
        del current[nid]
for nid in changed:
    item = dict(expected[nid])
    if nid in current:
        old=current[nid]
        if nid in ['mqtt_broker_hivemq','tls_hivemq']:
            old['name']=item['name'] # Preserve connection and credential configuration verbatim.
        else:
            old.update(item)
    else:
        snapshot['flows'].append(item)
        current[nid]=item
flow_file = target / 'flows.json'
flow_file.write_text(json.dumps(snapshot['flows'], ensure_ascii=False, indent=2), encoding='utf-8')
envfile = root / '.env'
text = envfile.read_text(encoding='utf-8-sig') if envfile.exists() else ''
line = 'NODERED_FLOW_FILE="' + flow_file.as_posix() + '"'
if re.search(r'^NODERED_FLOW_FILE\s*=', text, re.M):
    text = re.sub(r'^NODERED_FLOW_FILE\s*=.*$', lambda m: line, text, flags=re.M)
else:
    text += '\n' + line + '\n'
envfile.write_text(text, encoding='utf-8')
print('Backup:', backup)
print('Prepared runtime:', flow_file)
print('Preserved unrelated node IDs:', len([n for n in snapshot['flows'] if n['id'] not in changed + new]))
print('Only nodered/.env now selects the runtime. Restart only Node-RED to apply; web 3000 is untouched.')
