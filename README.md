# Sistema de Caja para Barbería

Aplicación web para gestionar turnos, cobros en mostrador, comisiones y cierre de caja diario de una barbería desde un solo lugar.

## ¿Qué problema resuelve?


En muchas barberías, la agenda se coordina por mensajes y los cobros, gastos y comisiones se anotan a mano o en planillas sueltas. Eso suele generar turnos superpuestos, diferencias al cerrar la caja y poca claridad sobre cuánto generó cada servicio, producto o barbero.

Este sistema centraliza toda la operación diaria con accesos separados según cada rol:

- **Clientes:** reservan turnos eligiendo servicio, barbero (o cualquiera disponible), día y horario, y pueden consultar o cancelar sus reservas.
- **Barberos:** ven su agenda diaria o semanal, confirman o rechazan turnos, registran cobros y consultan sus comisiones.
- **Administración:** gestiona barberos, horarios, ausencias, servicios e inventario de productos; registra movimientos y cobros de mostrador, realiza el cierre de caja diario y consulta estadísticas por período.

## Requisitos

- [Node.js](https://nodejs.org/) 20 o superior
- Una cuenta y proyecto en [Supabase](https://supabase.com/)

## Instalación

1. **Clonar el repositorio e instalar dependencias**

   ```sh
   git clone https://github.com/rchgst/sistemaDeCajaBarberia.git
   cd sistemaDeCajaBarberia
   npm install
   ```

2. **Configurar las variables de entorno**

   Copiá el archivo de ejemplo y completá los datos de tu proyecto de Supabase (`Project URL` y `anon key` en **Settings → API**):

   ```sh
   cp .env.example .env.local
   ```

3. **Cargar la base de datos**

   Con [Supabase CLI](https://supabase.com/docs/guides/cli) instalado, vinculá tu proyecto y aplicá las migraciones:

   ```sh
   supabase login
   supabase link --project-ref TU_PROJECT_REF
   supabase db push
   ```

4. **Ejecutar en desarrollo**

   ```sh
   npm run dev
   ```

   Luego abrí `http://localhost:3000` en el navegador.

## Configuración inicial

- **Primer administrador:** registrá una cuenta desde `/registro`, cargá la clave heredada `service_role` de Supabase en `SUPABASE_SERVICE_ROLE_KEY` y `ADMIN_USER_ID` en `.env.local`, y ejecutá `npm run create-admin`. La eliminación de cuentas mediante Auth Admin también requiere esta clave JWT heredada; la clave nueva `sb_secret_` no es compatible con ese endpoint.
- **Servicios de ejemplo (opcional):** podés cargar un catálogo inicial ejecutando `npm run seed`.
