from pathlib import Path
import difflib
import hashlib
import re
import subprocess
import tarfile
import tempfile

root = Path(__file__).resolve().parent
repository = root.parent.parent
package = root / 'sabero-wa.patch'
original = root / 'original-wa.patch'
if not original.exists():
    original.write_bytes(package.read_bytes())
names = re.findall(r'^--- a/(.+)$', original.read_text(encoding='utf-8'), re.MULTILINE)
with tempfile.TemporaryDirectory() as folder, tarfile.open(root / 'base-produccion.tar.gz') as snapshot:
    staging = Path(folder)
    base = {}
    remote = {}
    for name in names:
        base[name] = subprocess.check_output(['git','show',f'HEAD:{name}'],cwd=repository)
        item = snapshot.getmember(name)
        if not item.isfile():
            raise RuntimeError(f'Se esperaba un archivo regular: {name}')
        remote[name] = snapshot.extractfile(item).read()
        file = staging / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(base[name])
        print(f'{name}: {"misma base" if base[name] == remote[name] else "base distinta"}; CRLF={remote[name].count(bytes([13, 10]))}')
    subprocess.run(['git','apply',str(original)],cwd=staging,check=True)
    combined = []
    conflicts = []
    for idx, name in enumerate(names):
        local = (staging / name).read_bytes()
        current = remote[name].replace(b'\r\n', b'\n')
        initial = base[name].replace(b'\r\n', b'\n')
        work = [staging / f'prod-{idx}', staging / f'base-{idx}', staging / f'local-{idx}']
        for path, data in zip(work, [current, initial, local]):
            path.write_bytes(data)
        result = subprocess.run(['git','merge-file','-p','-L','produccion','-L','base','-L','whatsapp',*map(str,work)],capture_output=True)
        if result.returncode:
            conflict = root / (Path(name).name + '.merge')
            conflict.write_bytes(result.stdout)
            conflicts.append(conflict.name)
        merged = result.stdout
        if b'\r\n' in remote[name]:
            merged = merged.replace(b'\n', b'\r\n')
        combined.extend(difflib.diff_bytes(difflib.unified_diff,remote[name].splitlines(keepends=True),merged.splitlines(keepends=True),
                                           fromfile=f'a/{name}'.encode(),tofile=f'b/{name}'.encode(),n=3))
        (staging / name).write_bytes(remote[name])
    if conflicts:
        raise SystemExit('Resolver: ' + ', '.join(conflicts))
    package.write_bytes(b''.join(combined))
    subprocess.run(['git','-c','core.autocrlf=false','apply','--check',str(package)],cwd=staging,check=True)
(root / 'sabero-wa.patch.sha256').write_bytes((hashlib.sha256(package.read_bytes()).hexdigest() + '  sabero-wa.patch\n').encode())
