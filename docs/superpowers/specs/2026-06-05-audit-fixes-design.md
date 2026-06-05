# Diseño — Corrección de hallazgos de auditoría (Críticos + Seguridad)

**Fecha:** 2026-06-05
**Branch:** `beta-oee`
**Alcance acordado:** Hallazgos Críticos C1–C5 + endurecimiento de Seguridad (roles + gate de endpoint, **sin** aislamiento multi-compañía).

## Contexto

La app OEE tiene dos partes: el módulo Odoo `pulsar_oee` (Python) y un frontend
React/TypeScript (`frontend`). Una auditoría detectó que el módulo no instala
limpiamente, el frontend no compila ni se estila, y el modelo de seguridad está
invertido (filas ACL "manager" sin grupo → acceso total para todos los usuarios).

Este spec cubre solo el subconjunto acordado. Quedan **fuera de alcance** (para
rondas futuras): fórmulas OEE estándar, manejo UTC de fechas, multi-compañía,
bugs menores de UI (toggle de periodo, tabla de causas), capa API frontend,
lockfile, constraints, accesibilidad, demo data en `data`.

## Objetivos / criterios de éxito

1. El módulo `pulsar_oee` carga sin errores de registro de modelo ni de ACL.
2. El menú "Dashboard" abre un dashboard real (client action OWL).
3. El modelo de seguridad es correcto: usuarios = solo lectura; managers = CRUD;
   el endpoint mutador `/status` solo lo usan managers y valida su entrada.
4. `frontend`: `npm run build` (tsc estricto + vite) pasa, y Tailwind se aplica.

## Cambios por hallazgo

### Backend Odoo

**C1 — Registrar `pulsar.defect`**
- `pulsar_oee/models/__init__.py`: añadir `from . import defect`.
- Desbloquea: ACLs de `model_pulsar_defect`, el One2many `defect_ids` en
  `production_order`, y la vista de defectos.

**C2 — Dashboard OWL (client action `tag="dashboard"`)**
- Nuevos archivos bajo `pulsar_oee/static/src/dashboard/`:
  - `dashboard.js` — componente OWL. Usa `useService("orm")` para `searchRead`
    sobre `pulsar.machine` (campos: name, status, availability, oee_percentage,
    performance, current_speed). Calcula resumen en cliente (total, produciendo,
    detenidas, OEE promedio). Se registra en
    `registry.category("actions").add("dashboard", OeeDashboard)`.
  - `dashboard.xml` — plantilla OWL: fila de tarjetas resumen + grid de tarjetas
    por máquina con OEE/disponibilidad/estado. Botón "Actualizar" (re-fetch).
  - `dashboard.scss` — estilos básicos de las tarjetas.
- `__manifest__.py`: añadir bloque `'assets': {'web.assets_backend': [
  'pulsar_oee/static/src/dashboard/dashboard.js',
  'pulsar_oee/static/src/dashboard/dashboard.xml',
  'pulsar_oee/static/src/dashboard/dashboard.scss']}`.
- **Decisión de enfoque:** lectura vía servicio ORM (no vía endpoints REST),
  para respetar ACL/record rules automáticamente y evitar capa fetch interna.

**C4 — `web_icon` faltante**
- Añadir `pulsar_oee/static/description/icon.png` (icono simple). Se aprovecha
  que `static/` ya se crea para C2. El `web_icon` del menú ya apunta ahí.

### Seguridad (roles + gate, sin multi-compañía)

**Grupos**
- Nuevo `pulsar_oee/security/security_groups.xml`:
  - Categoría `module_category_pulsar_oee`.
  - `group_pulsar_manager` con `implied_ids` → `base.group_user` (un manager es
    también usuario interno, por lo que hereda la lectura de las filas `*_user`).
- Cargar **antes** de `ir.model.access.csv` en `__manifest__.py` (orden de `data`).

**ACL — `ir.model.access.csv`**
- Filas `*_user`: se **mantienen en `base.group_user`** con solo `perm_read=1`
  (preserva la lectura para todos los usuarios internos, como hoy).
- Filas `*_manager`: `group_id` vacío → `pulsar_oee.group_pulsar_manager`
  (read/write/create/unlink = 1). **Esto cierra el agujero del grupo en blanco**
  (antes, sin grupo, aplicaban a todos los usuarios).

**Record rules — `security_rules.xml`**
- Sin cambios: la regla de lectura sobre `base.group_user` se mantiene. El control
  CRUD efectivo queda en las ACL por grupo.

**Endpoint mutador — `api_controller.py :: update_machine_status`**
- (a) Gate: si `not request.env.user.has_group('pulsar_oee.group_pulsar_manager')`
  → devolver `{'success': False, 'error': 'Forbidden'}` (403 semántico).
- (b) Leer `status`/`reason` de `**kwargs` (params ya parseados por `type='json'`),
  eliminar el `json.loads(request.httprequest.data)` manual.
- (c) Validar `status` contra allowlist `{'producing', 'stopped'}`; si no, error.
- (d) Corregir el bug del campo `reason` inexistente en `stop_production` (pasar
  la razón al campo correcto del `pulsar.machine_stop`, verificando el modelo).

### Frontend

**C3 — Directivas Tailwind**
- `frontend/src/index.css`: añadir al inicio (tras el `@import` de fuentes):
  `@tailwind base; @tailwind components; @tailwind utilities;`

**C5 — Build estricto pasa**
- Quitar imports muertos: `SimpleChart` y `Calendar` (DashboardPage), `Menu/X`
  (Layout), `AlertCircle` (MetricPanel), `Cube` (StatusBar).
- `frontend/src/types/index.ts`: `oee: number | null`, `performance: number | null`.
- `frontend/src/data/mockMachines.ts`: anotar `export const mockMachines: Machine[]`
  para que el compilador valide el contrato.

## Verificación

- **Backend:** no hay runner de tests de Odoo en este entorno. Validación por
  revisión: todas las refs (`model_*`, `group_*`, assets) resuelven; orden de
  carga correcto; el client action queda registrado con el tag del menú.
- **Frontend:** `cd frontend && npm install && npm run build` debe completar
  (compila `tsc` estricto + `vite build`).

## Fuera de alcance (explícito)

Fórmulas OEE estándar, UTC, multi-compañía (`company_id`), toggle de periodo,
tabla de causas, capa API (timeout/auth/errores), lockfile, `@api.constrains`,
`ondelete`, accesibilidad, demo data en `data`, `.gitignore`.
