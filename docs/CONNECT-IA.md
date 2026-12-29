# EUREKA conectada a Nodaria Connect IA

La web de EUREKA ya habla con Connect IA. Para activarlo, una sola vez:

## 1. En Connect IA
1. **Señales → Nueva fuente**: cliente «EUREKA», nombre «Web eurekamoda.com». Copia la URL que te da (`…/v1/hooks/<token>`).
2. **Webs y APIs → Añadir**: `https://eurekamoda.com` (texto que debe aparecer: `EUREKA`).
3. **Pulso**: lanza el análisis de `https://eurekamoda.com`.
4. **n8n**: si aún no está, da de alta el n8n de EUREKA (su URL y una clave de API) para ver sus flujos y ejecuciones.
5. **Agente Connect → Crear agente** (cliente EUREKA):
   - Catálogo: `https://eurekamoda.com/api/connect/catalogo`
   - Estado de pedidos: `https://eurekamoda.com/api/connect/pedido`
   - Webs donde puede funcionar: `https://eurekamoda.com`
   - Información de la tienda: envíos (24–48 h, gratis desde 50 €), recogida gratis en C/ La Victoria 2A (Écija), cambios y devoluciones en 14 días, pago con tarjeta, horario.
   - Su clave pública ya está puesta en la web (`pk_ZcpIK68oG-S9QzJjMxhr`, en `app/(shop)/layout.tsx`).

## 2. En el servidor de EUREKA (`/var/www/eureka-web/.env`)
```
CONNECT_IA_KEY=<una clave larga inventada: openssl rand -hex 24>
CONNECT_IA_SENAL_URL=<la URL de la fuente de señales>
```
Después: `pm2 restart eureka-web --update-env`.

## 3. Tareas cada 20 minutos (automático)
La propia web, al arrancar, hace cada 20 minutos: el recordatorio por email a quien se quedó a medias al pagar
(una sola vez), renovar la conexión con Instagram y, una vez al día, las visitas y los avisos para Connect IA.
No hace falta n8n ni cron (para apagarlo: `EUREKA_TAREAS=off` en el .env).
Opcional: si además quieres ver las ejecuciones en n8n/Connect IA, importa `n8n/flujo5-connect-ia-tarea.json` con la
`CONNECT_IA_KEY`; un cerrojo evita que se ejecute dos veces a la vez, así que nunca sale un email repetido.

## 4. Bandeja «💬 Mensajes» en el panel de EUREKA

Mónica lee y contesta las conversaciones del chat de la web desde su propio panel (`/admin/mensajes`), sin entrar en Connect IA. Solo ve las de EUREKA.

1. **Connect IA → Agente Connect → EUREKA → Configuración**: en «Aviso a la web de la tienda» pon `https://eurekamoda.com/api/connect/aviso-chat` y guarda.
2. En la misma página, **«Bandeja en la web de la tienda» → Crear clave de bandeja** y cópiala (empieza por `inb_`; solo se enseña una vez).
3. En `/var/www/eureka-web/.env`: `CONNECT_IA_BANDEJA_TOKEN=inb_…` y `npm run actualizar`.

Cómo funciona:
- Cuando una clienta pide hablar con una persona, la tienda recibe un **email** (a `SHOP_NOTIFY_EMAIL`, si no `MAIL_REPLY_TO`) con el botón «Contestar en el panel», y en el menú sale un globo rojo con las que esperan.
- Si sigue escribiendo, como mucho otro email cada 15 min por conversación.
- Lo que contesta Mónica le aparece a la clienta en el mismo chat («Tienda · …»). Mientras la conversación la lleva una persona, el asistente no se mete: solo dice que se lo pasa a la tienda.
- «Dar por atendida» la cierra; si la clienta vuelve a escribir, el asistente retoma.
- Si la clienta dejó email o teléfono en el chat, salen como botones (email / WhatsApp) por si ya se fue de la web.
- Los avisos de Connect IA llegan firmados (HMAC con la huella de la clave): la web rechaza cualquier aviso sin firma válida.

## 5. Página «Mantenimiento» en el panel de EUREKA

Mónica activa y paga la cuota mensual de Nodaria desde `/admin/mantenimiento`. Cobra la cuenta de Stripe de **Nodaria** (en Connect IA), no la de la tienda.

1. **Connect IA → Cobros → Nuevo plan**: cliente «EUREKA», importe con IVA incluido, fecha del primer cobro tras los meses gratis y página de vuelta `https://eurekamoda.com/admin/mantenimiento`.
2. **Crear clave** y cópiala (empieza por `mnt_`; solo se enseña una vez).
3. En `/var/www/eureka-web/.env`: `CONNECT_MNT_TOKEN=mnt_…` y `pm2 restart eureka-web --update-env`.

Sin la clave, el enlace no sale en el menú. Si un cobro falla o Connect IA no responde, la tienda sigue funcionando igual.

## Qué llega a Connect IA (señales)
| Evento | Número | Etiqueta |
|---|---|---|
| `pedido` | importe pagado (€) | referencia del pedido |
| `pago_a_medias` | importe (€) | referencia · recordatorio enviado |
| `recordatorio_abierto` | 1 | referencia (la clienta pulsó «Terminar mi compra») |
| `error_pago` | 1 | mensaje del error |
| `visitas` | personas de ayer | fecha |
| `aviso` | 3 crítico / 2 alto | texto del aviso |

Nunca se envían nombres, emails ni direcciones.

## Para Connect IA / Claude (MCP)
`GET https://eurekamoda.com/api/connect/resumen?dias=30` con la cabecera `X-Connect-Key`: visitas, embudo, conversión,
ventas, pagos a medias, recuperados, fuentes y avisos de salud.
