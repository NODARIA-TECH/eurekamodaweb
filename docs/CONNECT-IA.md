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
   - Copia su clave pública (`pk_…`).

## 2. En el servidor de EUREKA (`/var/www/eureka-web/.env`)
```
CONNECT_IA_KEY=<una clave larga inventada: openssl rand -hex 24>
CONNECT_IA_SENAL_URL=<la URL de la fuente de señales>
CONNECT_IA_URL=https://<dirección de Connect IA>
CONNECT_IA_AGENTE_KEY=pk_…
```
Después: `pm2 restart eureka-web --update-env`.

## 3. En el n8n de EUREKA
Importa `n8n/flujo5-connect-ia-tarea.json`, cambia `PON_TU_CONNECT_IA_KEY` por la misma `CONNECT_IA_KEY` y actívalo.
Cada 20 minutos la web manda el recordatorio a quien se quedó a medias al pagar y, una vez al día, las visitas y los avisos.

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
