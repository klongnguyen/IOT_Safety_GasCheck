"""Patch only command feedback nodes in a running local Node-RED instance.
Keep all other flows, broker settings and Telegram settings unchanged.
"""
import json
from pathlib import Path
from datetime import datetime
from urllib.request import Request, urlopen

base='http://localhost:1880'
request=Request(base+'/flows',headers={'Node-RED-API-Version':'v2'})
with urlopen(request,timeout=5) as r: snapshot=json.load(r)
backup_dir=Path('E:/CodexBuildCache/nodered');backup_dir.mkdir(parents=True,exist_ok=True)
backup=backup_dir/('flows-before-command-feedback-'+datetime.now().strftime('%Y%m%d-%H%M%S')+'.json')
backup.write_text(json.dumps(snapshot,ensure_ascii=False,indent=2),encoding='utf-8')
source=json.loads((Path(__file__).parent/'flows.json').read_text(encoding='utf-8'))
source_by_id={n['id']:n for n in source}
flows=snapshot['flows']; existing={n['id']:n for n in flows}
required=['node_fn_safety_interlock_check','ui_btn_test_alarm','node_json_event','node_fn_telemetry_processor','ui_group_control']
if not all(i in existing for i in required): raise SystemExit('Flow IDs differ; no deployment performed.')
existing['node_fn_safety_interlock_check']['func']=source_by_id['node_fn_safety_interlock_check']['func']
existing['node_fn_safety_interlock_check']['name']=source_by_id['node_fn_safety_interlock_check']['name']
existing['node_fn_safety_interlock_check']['wires'][1]=['ui_text_command_result','ui_toast_command']
existing['ui_btn_test_alarm']['wires']=[['node_fn_safety_interlock_check']]
expected_event_wires=source_by_id['node_json_event']['wires']
if any(target not in existing for wire in expected_event_wires for target in wire):
 raise SystemExit('Runtime layout differs; prepare the current runtime before patching command feedback.')
existing['node_json_event']['wires']=expected_event_wires
processor=existing['node_fn_telemetry_processor']['func']
marker="flow.set('currentAir', data.air_raw);"
if "flow.set('currentAirQuality'" not in processor:
 if marker not in processor:raise SystemExit('Telemetry context differs; no deployment performed.')
 processor=processor.replace(marker,marker+"\nflow.set('currentAirQuality', data.air_quality || 'UNKNOWN');")
existing['node_fn_telemetry_processor']['func']=processor
for nid in ['node_fn_command_feedback','ui_text_command_result','ui_toast_command']:
 if nid in existing:existing[nid].update(source_by_id[nid])
 else: flows.append(source_by_id[nid])
payload=json.dumps({'rev':snapshot['rev'],'flows':flows}).encode('utf-8')
request=Request(base+'/flows',data=payload,method='POST',headers={'Content-Type':'application/json','Node-RED-API-Version':'v2','Node-RED-Deployment-Type':'nodes'})
with urlopen(request,timeout=15) as r: result=json.load(r)
print('Deployed command feedback only; revision:',result.get('rev'))
print('Backup:',backup)
