# Pregúntale al tablero

- **Problema:** responder "¿qué tiene vencido Carmen?" sin armar filtros a mano.
- **Patrón:** uso de herramientas (Tool use).
- **Por qué un modelo:** la misma pregunta se escribe de mil formas; ninguna regla las traduce todas a filtros.
- **Por qué herramientas:** el modelo no conoce el tablero. Sin ellas, inventa o se niega.
- **Modelo:** elige herramienta y filtros, y redacta la respuesta.
- **Código:** filtra, cuenta y suma (`../shared/board-tools.js`). `answerGate` descarta respuestas sin consulta o con tarjetas que no se vieron.
- **Límites:** el gate no detecta una frase mal redactada; por eso la pantalla muestra también las tarjetas consultadas. Máximo 5 pasos; el último va sin herramientas para obligar a redactar, y cada paso descuenta una llamada.
- **Proyectos:** cada tarjeta principal indica su tablero secundario (mismo código JIRA) con tareas y terminadas; `buscar_tarjetas` filtra por `tieneTableroSecundario` y `consultar_tableros` lista los tableros. El cruce lo hace el código, no el modelo.
- **Ruta:** `POST /api/agentic/ask` con `{ "question": "..." }` (ADMIN).

## Practicar

```bash
npm run lab tool-use      # las tres variantes
npm run lab tool-use b    # solo una
```

Cambia una cosa, ejecuta varias veces y compara la traza. Un modelo no responde siempre igual: una sola corrida no demuestra nada.

1. **Descripciones.** En `board-tools.js`, deja `description` de `buscar_tarjetas` en "Busca tarjetas". ¿Sigue eligiendo bien los filtros?
2. **Errores mudos.** Ejecuta la variante `c` y busca en la traza un `total: 0` que sea mentira.
3. **Nombre mal escrito.** Cambia `QUESTION` en `lab.js` por "¿Qué tiene vencido Carmen Vidales?" y compara `b` con `c`.
4. **Sin fecha.** Quita "Hoy es…" en `pattern.js` y pregunta qué vence esta semana.
5. **Suma del modelo.** Quita `consultar_carga` de las herramientas. ¿Suma bien las horas?
6. **Herramienta nueva.** Agrega `tarjetas_por_cliente` con su prueba. ¿Hacía falta, o bastaba un filtro?
