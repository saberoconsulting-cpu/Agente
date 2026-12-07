from pathlib import Path
import sys

base = Path(sys.argv[1])
changes = {
    'platform/src/provisioner.mjs': [
        ('SELECT status FROM platform_access_requests WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', 'SELECT status,plan,reviewed_at FROM platform_access_requests WHERE id=$1 AND deleted_at IS NULL FOR UPDATE'),
        ("const trial = request.plan === 'trial';", "const trial = locked.plan === 'trial';"),
        ('const imagePlan = request.plan;', 'const imagePlan = locked.plan;'),
        ("ELSE greatest(coalesce(trial_expires_at,now()),now())+interval '30 days' END", "ELSE coalesce($3::timestamptz,now())+interval '720 hours' END"),
        ('[companyId, trial]);', '[companyId, trial, locked.reviewed_at]);'),
    ],
    'platform/src/access-notifications.mjs': [
        ('Los días que te queden se suman a tu nueva renovación.', 'Tu próximo período de 30 días empieza cuando se confirma el pago.'),
    ],
    'frontend/src/features/dashboard/my-plan.tsx': [
        ('Si renuevas antes de que venza, los días que te queden se suman al nuevo mes.', 'Cada pago inicia un período de 30 días desde su confirmación.'),
    ],
}
pending = []
for relative, replacements in changes.items():
    path = base / relative
    data = path.read_bytes()
    for old, new in replacements:
        old, new = old.encode(), new.encode()
        if data.count(old) == 1 and new not in data:
            data = data.replace(old, new, 1)
        elif old in data or data.count(new) != 1:
            raise SystemExit(f'No se reconoce el código de producción: {relative}')
    pending.append((path, data))
if '--check' not in sys.argv:
    for path, data in pending:
        path.write_bytes(data)
print('Verificados los tres archivos de planes.')
