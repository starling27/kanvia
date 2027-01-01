# Patrones agénticos

Casos de uso reales de Kanvia que también sirven para practicar. Regla de partida: **lo que se puede verificar con código no se le pregunta al modelo**; el modelo se usa donde hay que entender lo que escribió una persona. Referencia de los patrones: [agentic-patterns](https://github.com/starling27/agentic-patterns).

| Caso | Patrón | Sin IA | Con IA, a pedido |
|---|---|---|---|
| [tool-use-board-question](tool-use-board-question/README.md) | Uso de herramientas | — | Entiende la pregunta y elige los filtros |
| [react-stalled-card](react-stalled-card/README.md) | ReAct | — | Sigue las pistas de las notas hasta la causa raíz |
| [assignee-recommendation](assignee-recommendation/README.md) | Decisión determinista | Ordena candidatos y explica cada uno | Redacta la comparación |
| [project-risk](project-risk/README.md) | Determinista + reflexión con gate | Avance, hallazgos y nivel de riesgo | Interpreta notas y justificaciones |

## Laboratorio

Ejecuta los patrones en la terminal con datos de ejemplo, sin base de datos ni servidor. Usa el mismo `pattern.js` que la aplicación.

```bash
npm install
npm run lab              # lista los patrones
npm run lab react        # compara las variantes de uno
```

El modelo sale de `LAB_MODEL` en `.env` (por defecto `ollama:gemma4:e2b`; también `openai:...` o `google:...`, que sí consumen cuota). Los datos están en `lab/world.js` y los ejercicios en la ficha de cada caso.

Para verlos en la pantalla, `npm run lab:seed` carga esos mismos datos en una base vacía; si ya hay tableros, no hace nada.

Para empezar a leer: `pattern.js` del caso, luego `shared/board-tools.js` (lo que ve el modelo) y `shared/run.js` (el bucle).

## Formato de un caso

1. **Ficha** (`README.md`): problema, patrón, qué hace el código, qué hace el modelo y límites.
2. **Reglas** (`rules.js`): funciones puras, sin base de datos ni modelo, con contrato Zod de entrada y salida.
3. **Gate** (`gate.js`, si hay modelo): verifica la respuesta en código y dice exactamente qué corregir.
4. **Agente** (`agent.js`): recibe `call`, así se prueba con un modelo simulado. Como máximo una corrección.
5. **Ruta** (`routes.js`): el modelo solo se llama con `{ "explain": true }`; si falla, queda la respuesta de las reglas.
6. **Pruebas** (`*.test.js`): reglas, gate y bucle sin gastar cupo.

Los casos con herramientas usan `pattern.js` (patrón y validación juntos, para leerlo de corrido) y `lab.js` (variantes: sin patrón, con patrón y riesgo). Se llaman solo al pulsar su botón.

Común a todos (`shared/`): cada llamada reserva cupo antes de hacerse, no hay reintentos automáticos, hay tiempo límite, se devuelve una traza (`trace`) y el contenido escrito por usuarios se trata como dato no confiable.

## Proveedores

`shared/model.js` centraliza OpenAI, Gemini y Ollama con el SDK de Vercel. Ollama reutiliza `ollama-ai-provider-v2` de agentic-patterns, sin cambiar los agentes ni sus reglas. OLLAMA_BASE_URL configura el endpoint nativo (terminado en /api); en desarrollo el valor predeterminado es http://127.0.0.1:11434/api. En producción es obligatorio configurarlo explícitamente para evitar llamadas a un localhost inexistente en Render.

OLLAMA_TIMEOUT_MS define el plazo local por llamada (120000 ms por defecto, máximo 300000). La generación recibe options.num_predict para respetar el máximo de tokens autorizado. Ollama conserva la reserva atómica de llamadas, el gate y la respuesta determinista cuando no está disponible. No necesita claves de OpenAI ni de Google.

Referencias: [proveedor Ollama en AI SDK](https://ai-sdk.dev/providers/community-providers/ollama) y [API nativa de Ollama](https://docs.ollama.com/api/chat).
\nLos textos del modelo se muestran como Markdown (tablas, listas y negritas), sin HTML, imágenes ni enlaces activos.\n