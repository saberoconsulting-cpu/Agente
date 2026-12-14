from pathlib import Path
import subprocess as sp
import tarfile, hashlib, io, os, sys
here=Path(__file__).resolve().parent
root=here.parent.parent
os.chdir(root)
files=(here/'files.txt').read_text().splitlines()
new=['backend/src/modules/plans/voice.service.ts','backend/prisma/shared/004_voice.sql',
 'frontend/src/features/dashboard/voice-recorder.tsx','voice/app.py','voice/Dockerfile','voice/.dockerignore','voice/requirements.txt']
compose='docker-compose.production.yml'
def git(*args):
 return sp.check_output(['git','-c','safe.directory='+root.as_posix(),*args])
def norm(data):return data.replace(b'\r\n',b'\n')
def merge(path,remote):
 original=norm(git('show','HEAD:'+path))
 local=norm(Path(path).read_bytes())
 if path.endswith('/whatsapp.service.ts'):
  start=local.index(b'      ...(message.audio ? { textOnly: true } : {}),')
  end=local.index(b'\n  }\n',start)
  local=local[:start]+b'    });\n\n    await automaticSend(response.answer);'+local[end:]
 if remote==original:return local
 print('Merge required:',path)
 for name,data in [('server',remote),('original',original),('local',local)]:
  (here/name).write_bytes(data)
 result=sp.run(['git','merge-file','-p',str(here/'server'),str(here/'original'),str(here/'local')],stdout=sp.PIPE)
 if result.returncode:
  (here/'conflict.txt').write_bytes(result.stdout)
  raise RuntimeError('Conflict: '+path)
 return result.stdout
def compose_with_voice(data):
 text=data.decode()
 assert 'voice_private' not in text
 for svc in ['backend','worker']:
  pos=text.index('  '+svc+':\n')
  i=text.index('      - ./backend/.env.production',pos)
  text=text[:i]+'      - ./.env.voice\n'+text[i:]
  j=text.index('    networks: [default, sabero]',pos)
  text=text[:j]+text[j:].replace('    networks: [default, sabero]','    networks: [default, sabero, voice_private]',1)
 voice=Path('docker-compose.voice.yml').read_text().split('  voice:\n',1)[1].split('\nnetworks:',1)[0]
 voice=voice[:voice.index('    environment:')]+'    env_file: ./.env.voice\n'+voice[voice.index('    networks:'):]
 text=text.replace('\nnetworks:\n','\n  voice:\n'+voice+'\n\nnetworks:\n  voice_private:\n    internal: true\n')
 assert '  voice:\n' in text
 return text.encode()
live='--local' not in sys.argv
if not live:
 here=here/'prueba'
 here.mkdir(exist_ok=True)
if live:
 source=tarfile.open(here/'base.tgz')
contents={}
checks=''
for p in files+[compose,'platform/compose.yml']:
 old=source.extractfile(p).read() if live else git('show','HEAD:'+p)
 checks+=hashlib.sha256(old).hexdigest()+'  '+p+'\n'
 if p=='platform/compose.yml':continue
 contents[p]=compose_with_voice(norm(old)) if p==compose else merge(p,norm(old))
sql=contents['platform/src/plans.mjs'].decode().split('ALTER TABLE platform_plans ADD COLUMN IF NOT EXISTS audio_enabled',1)[1].split('`;',1)[0]
(here/'planes.sql').write_text("BEGIN;\nSET LOCAL lock_timeout='6s';\nALTER TABLE platform_plans ADD COLUMN IF NOT EXISTS audio_enabled"+sql+'\nCOMMIT;\n',newline='\n')
for p in new:contents[p]=norm(Path(p).read_bytes())
assert b'response.videos' not in contents['backend/src/modules/whatsapp/whatsapp.service.ts']
out=here/('audio.tgz' if live else 'prueba.tgz')
with tarfile.open(out,'w:gz') as archive:
 for p,data in contents.items():
  info=tarfile.TarInfo(p)
  info.size=len(data)
  info.mode=0o644
  archive.addfile(info,io.BytesIO(data))
(here/'base.sha256').write_text(checks,newline='\n')
(here/'nuevos.txt').write_text('\n'.join(new)+'\n',newline='\n')
(here/'compose.test.yml').write_bytes(contents[compose])
print(len(contents),out.name,out.stat().st_size)
