# Riesgo del proyecto

- **Problema:** saber cómo va un tablero secundario y qué atender.
- **Patrón:** reglas deterministas y, a pedido, reflexión con gate en código.
- **Código:** avance y señales (`progress.js`); nivel y hallazgos (`rules.js`).

| Nivel | Condición |
|---|---|
| alto | Compromiso vencido, o bloqueo de 3 días o más |
| medio | Otro bloqueo, desarrollo sin responsable o sin fecha, o 7 días o más en desarrollo |
| indeterminado | Sin tareas o con etapas sin clasificar |
| bajo | Lo demás |

- **Modelo (opcional):** diagnóstico que interpreta notas. `gate.js` exige citas existentes entre corchetes, ningún porcentaje distinto del calculado y el mismo nivel de riesgo. Si falla, una corrección; si vuelve a fallar, quedan las reglas.
- **Cupo:** una llamada, o dos si hay corrección.
- **Límites:** días naturales, no horas trabajadas; no garantiza fechas de entrega.
- **Ruta:** `POST /api/boards/:id/analyze` (ADMIN, tableros secundarios).
