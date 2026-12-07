# Sistema de caja para barbería

MVP en Next.js App Router, TypeScript, Tailwind y Supabase (Postgres, Auth y RLS). Incluye registro por email, turnos, cobros/caja, administración, estadísticas y venta de productos en mostrador. No incluye tienda online ni pagos online.

## Requisitos y ejecución local

- Node.js 20 o superior y npm.
- Proyecto Supabase con Postgres y Auth.

1. `npm install`.
2. Copiá `.env.example` a `.env.local` y cargá `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` desde **Supabase → Settings → API**.
3. Aplicá las migraciones indicadas abajo.
4. `npm run dev` y abrí `http://localhost:3000`.
5. Probá registro en `/registro` e inicio en `/ingresar`.

El registro público solo crea cuentas `client`. Los roles privilegiados se asignan desde administración o los scripts documentados. No se incluyen claves ni credenciales de ejemplo. `SUPABASE_SERVICE_ROLE_KEY` es solo para scripts locales, nunca la expongas al navegador ni la guardes en el repositorio.

## Base de datos y migraciones

Con Supabase CLI instalado:

```sh
supabase login
supabase link --project-ref TU_PROJECT_REF
supabase db push
```

Migraciones versionadas:

- `supabase/migrations/202612050001_initial_schema.sql`: esquema, perfiles, RLS, turnos y auditoría.
- `supabase/migrations/202612050002_business_flows.sql`: stock, snapshots, RPC de cobros, movimientos, cierre/reapertura y reglas financieras.
- `supabase/migrations/202612050003_guardrails_and_profiles.sql`: validación de horarios de reserva en base, transiciones de turno protegidas y teléfono del perfil desde el registro.

La primera migración usa `btree_gist` para impedir en Postgres turnos superpuestos. Para ajustar el plazo mínimo de cancelación (inicia en 2 horas), actualizá como admin desde SQL Editor:

```sql
update public.app_settings set cancellation_min_hours = 3 where id = true;
```

El valor admitido es de 0 a 48 horas. Las páginas de negocio presentan fechas y horarios en `America/Argentina/Buenos_Aires`.

## Primer admin y datos iniciales

1. Registrá una cuenta desde `/registro` y confirmá el email si el proyecto lo requiere.
2. Copiá el UUID desde **Authentication → Users**.
3. En `.env.local`, configurá `SUPABASE_SERVICE_ROLE_KEY` y `ADMIN_USER_ID`.
4. Ejecutá `npm run create-admin` e iniciá sesión con esa cuenta.

El seed de `supabase/seed.sql` carga seis servicios de ejemplo a precio `$0`; actualizalos con los precios reales antes de aceptar cobros. También podés usar `npm run seed`, que carga esos servicios y tres barberos si completás `SEED_BARBER_1_PROFILE_ID` / `SEED_BARBER_1_NAME` hasta `SEED_BARBER_3_PROFILE_ID` / `SEED_BARBER_3_NAME`. Registrá primero esas tres cuentas cliente; el seed las promueve a barberos. La comisión se configura en administración (o con `SEED_BARBER_N_COMMISSION`, cuyo default es 0). No se inventan identidades ni contraseñas.

Después del alta de barberos, configurá horarios semanales desde **Barberos y horarios**. Sin horarios cargados no se ofrecen turnos. Las ausencias se excluyen de la disponibilidad.

## Flujos disponibles

- **Cliente:** pedir turno eligiendo servicio, barbero o cualquiera, día y horario; consultar y cancelar los propios con el plazo configurado.
- **Barbero:** agenda diaria o semanal; confirmar/rechazar turnos; ver cobros propios; cobrar turnos confirmados que ya comenzaron o registrar cobros sin turno.
- **Administración:** altas/edición/desactivación de barberos y servicios; horarios y ausencias; productos y stock; cobros, movimientos, arqueo, cierre y reapertura auditada; estadísticas por período.
- **Caja:** efectivo esperado = fondo inicial + cobros en efectivo − movimientos de salida. Adelantos, gastos y retiros se descuentan porque todos son salidas de efectivo. Al cerrar el día se bloquean nuevos cobros y movimientos; para corregir, administración debe reabrir indicando el motivo.
- **Cobros:** cada artículo guarda nombre y precio de ese momento. La comisión también queda copiada al cobrar para que un cambio futuro no modifique estadísticas históricas. Anular un cobro requiere motivo; si incluye productos, restituye el stock.
- **Productos:** catálogo interno, stock y venta solo desde mostrador/caja. Los clientes no pueden consultar inventario ni comprar online.

RLS limita datos desde la base, no solo desde la interfaz: clientes no consultan pagos/caja/estadísticas; los barberos quedan limitados a su agenda, cobros, perfil y movimientos propios; administración tiene acceso total.

## Verificaciones y despliegue

```sh
npm run typecheck
npm test
npm run build
npm audit
```

Para Netlify o Cloudflare configurá el adaptador de Next.js correspondiente, `npm run build` y las variables públicas de Supabase. Verificá que el adaptador elegido soporte App Router, Server Actions y middleware. La aplicación no usa APIs exclusivas de un solo proveedor.

El proyecto compila y las pruebas locales cubren disponibilidad, zona horaria, arqueo y comisión. La aplicación debe conectarse a un proyecto Supabase y ejecutar las migraciones para probar Auth, RLS y RPC de extremo a extremo.
