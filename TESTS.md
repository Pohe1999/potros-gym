Pruebas manuales - Flujos críticos

Objetivo: verificar que el sistema separa correctamente "Entradas" (socios) y "Visitas" (pase diario $40 para cobros nuevos).

1) Nuevo socio crea entrada automática
- Acción:
  - Ir al formulario de crear socio (frontend).
  - Crear socio con: Nombre: "Prueba Nuevo", Apellido Paterno: "Perez", Apellido Materno: "Lopez", Teléfono: "5512345678".
- Resultado esperado:
  - El endpoint `POST /members` devuelve el socio con `visits: []` en la respuesta (backend crea Visit internamente).
  - Ver en `Registro de Entrada` (CheckinPanel) que aparece una entrada con el nombre completo "PRUEBA NUEVO PEREZ LOPEZ" para la fecha actual.
  - No debe crearse ningún `Payment` por el registro del socio (solo la creación inicial del plan si aplica).

2) Registrar visita para NO-socio (pase diario)
- Acción:
  - Ir a "Registrar Visita" y escribir un nombre que NO coincida con ningún socio, por ejemplo: "Visitante Demo".
    - Enviar formulario (debe cobrar $40).
- Resultado esperado:
  - Se crea un registro en `quick-visits` con `amount: 40` y `at` con timestamp local.
  - Se crea una `Visit` con `memberId: 'visitor'`, método `quick-visit` y `paymentType: 'visita'`.
  - En `Registrar Visita` se debe listar esta visita en los movimientos de hoy.
    - En `Panel de Ingresos` y exportación, el pago aparece como tipo `visita` y suma +40 a ingresos.

3) Intentar registrar visita con nombre que coincide con socio
- Acción:
  - En "Registrar Visita" escribir exactamente el nombre completo de un socio (sistema hace comparación exacta, insensible a mayúsculas).
- Resultado esperado:
  - Frontend muestra advertencia y NO crea `quick-visit`.
  - Backend rechazará con 400 si se intenta por API directa.
  - Se debe usar `Registro de Entrada` para marcar la entrada del socio (no cobrarle $40 si es socio y no paga visita).

4) Registrar entrada de socio (Checkin)
- Acción:
  - En `Registro de Entrada` buscar un socio existente y abrir su modal.
  - Cerrar modal SIN registrar pago.
- Resultado esperado:
  - Se crea una `Visit` con `memberId` del socio, `method: 'manual'`, `paymentType: null`.
  - No se crea `Payment`.
  - El conteo de visitas de perfil incrementa en 1.

5) Registrar pago puntual para socio (renovación/plan)
- Acción:
  - En modal del socio, seleccionar plan (p. ej. `mensual`) y registrar pago.
- Resultado esperado:
  - Se crea `Payment` con tipo `mensual` y amount correspondiente.
  - Se actualiza `Member` con `joinDate` igual a la fecha de pago y `expiry` calculado desde esa fecha.
  - Se crea también una `Visit` si la lógica del front lo considera (opcional), pero lo importante es que el pago se registre correctamente.

6) Exportar pagos
- Acción:
  - Ir a `Panel de Ingresos` y click en `Exportar Base Completa a Excel`.
- Resultado esperado:
  - El CSV contiene solo registros de `payments` (miembros) y `quick-visits` con amount>0.
  - No incluye entradas gratuitas (visits con paymentType null).

Notas de depuración:
- Para inspeccionar colecciones en backend (si estás en dev): usar mongo shell o GUI para revisar `members`, `visits`, `payments`, `quickvisits`.
- Endpoints relevantes:
  - POST /members
  - POST /members/:id/visit
  - POST /members/:id/payment
  - GET /quick-visits
  - POST /quick-visits

7) Descuento de aniversario e historial
- Crear una membresía mensual sin marcar aniversario: $500; repetir marcándolo: $450.
- Elegir anualidad: $3,800 sin descuento, $3,750 con aniversario.
- Revisar ambos accesos a renovación: lista de socios y buscador de entrada. El total mostrado debe coincidir con el pago guardado.
- En la renovación desde la lista, desmarcar `Registrar pago` debe limpiar y deshabilitar aniversario.
- Confirmar que cada formulario nuevo inicia con aniversario desmarcado.
- Los pagos previos (por ejemplo una anualidad de $5,000 y visitas de $80) conservan exactamente su importe en ingresos y CSV.

Pruebas automatizadas: `npm test` desde la raíz. Requieren MongoDB local en `127.0.0.1:27017` y usan una base temporal exclusiva, nunca la base del gimnasio.
