# La Cripta · sistema en la nube

Este código corre solo en GitHub Actions (`.github/workflows/la-cripta.yml`), sin necesidad de una PC encendida.

- **Producción:** 08:00, 12:00, 16:00 y 20:00 (La Paz). Vigía → Cuervo → Eco → Sombra → Custodio, y el video llega a Telegram.
- **Decisiones:** cada 5 minutos se leen los botones Aprobar/Rechazar; lo aprobado se publica en TikTok vía Buffer.
- **Cierre:** 21:00, resumen del día en Telegram.
- **Estado:** la base de datos y `estado.json` (lo que muestra la página) viven en la rama `datos`.
- **Claves:** en Settings → Secrets and variables → Actions: `ANTHROPIC_API_KEY`, `ELEVEN_API_KEY`, `TELEGRAM_BOT_TOKEN`, `BUFFER_API_KEY`. Nunca en el código.

Para lanzar una tarea a mano: pestaña **Actions → La Cripta → Run workflow** y elige `produce`, `inbox`, `publish` o `close`.
