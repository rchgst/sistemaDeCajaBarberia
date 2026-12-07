# Decisiones del MVP

- El alta pública siempre crea rol `client`. El primer admin se promueve desde una cuenta ya registrada; no hay credenciales iniciales inventadas.
- Los servicios de demostración tienen precio cero hasta que el negocio cargue sus precios. Los tres barberos del seed requieren perfiles y nombres reales configurados por variables de entorno.
- Si el cliente elige “Cualquiera”, se asigna el primer barbero disponible por nombre para ese horario; no se incorpora balanceo ni ranking.
- Las comisiones se calculan sobre líneas de servicios, sin propinas ni productos. El porcentaje se copia al cobro para que cambios posteriores no modifiquen períodos anteriores.
- Los adelantos se tratan como salida de efectivo y se descuentan en el arqueo junto con gastos y retiros.
- Anular un cobro requiere reabrir primero el cierre vigente de ese día. Una reapertura conserva el cierre anterior y registra usuario, fecha y motivo.
- La etapa de tienda solo habilita inventario y venta física desde caja; no incluye catálogo público para clientes ni compra/pago online.
- La aplicación se mantiene portable entre Netlify y Cloudflare mediante los adaptadores compatibles con Next.js App Router; no se agregan APIs exclusivas de un proveedor.
