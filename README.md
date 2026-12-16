# Potros GYM — Gestor de membresías (Frontend)

Gestor de socios de gimnasio con React + Vite y Tailwind CSS. El frontend consulta la API Express de `backend/`, que persiste socios, entradas, pagos y visitas rápidas en MongoDB.

Tecnologías:

- React + Vite
- Tailwind CSS
- Express + Mongoose + MongoDB

Rápido inicio:

1. Instala dependencias:

```bash
npm install
```

2. Si hace falta, instala Tailwind y autoprefixer (la plantilla ya los añadió en package.json):

```bash
npm install -D tailwindcss postcss autoprefixer
npm install react-icons
```

3. Arranca en modo desarrollo:

```bash
npm run dev
```

Qué incluye esta versión inicial:

- Configuración de Tailwind (`tailwind.config.cjs`, `postcss.config.cjs`).
- Componentes: `Header`, `MemberList`, `MemberCard`, `MemberForm`.
- Servicio `src/services/membersService.js` que consume la API REST y calcula la vista previa del vencimiento.

Próximos pasos sugeridos:

- Añadir autenticación (admins), roles y permisos.
- Mejorar validaciones de formulario y tests.

## Tarifas y descuento de aniversario

- Los nuevos pases diarios cuestan **$80 MXN** y las nuevas anualidades **$3,800 MXN**.
- La casilla **Aplicar descuento de aniversario** es opcional, comienza desmarcada y resta **$50 al total de una inscripción o renovación**, una sola vez aunque se contraten varios períodos. Aplica a todos los planes de membresía disponibles; el pase diario conserva su precio de $80.
- La anualidad con aniversario queda en $3,750. Al renovar sin registrar pago no se aplica descuento.
- `backend/src/pricing.js` contiene las tarifas y el cálculo compartido por frontend y backend. La API calcula el cobro; no acepta un importe arbitrario enviado por el navegador.
- Cada pago nuevo guarda su importe base, descuento e importe final. Los ingresos, gráficas y CSV suman el `amount` guardado, nunca recalculan el historial usando las tarifas actuales. **No hay migraciones ni actualizaciones masivas de registros anteriores.**

Para arrancar la API local, definir `MONGO_URI=mongodb://127.0.0.1:27017/potros_gym_manager_local_dev`, `HOST=127.0.0.1` y `PORT=4000` en el entorno del proceso antes de ejecutar `npm start` desde `backend/`. El frontend usa `VITE_API_URL=http://127.0.0.1:4000`.

`npm test` ejecuta las pruebas de precios y regresión de pagos. La integración requiere MongoDB en `127.0.0.1:27017`; crea una base exclusiva de pruebas y la elimina al terminar. Nunca utiliza el `MONGO_URI` de producción ni la base local de desarrollo.

## Integración de Biometría (Futuro)

El sistema está preparado para integrar lectores de huella dactilar o reconocimiento facial.

### Puntos de integración:

1. **Servicio:** `src/services/membersService.js`
   - Método placeholder: `registerVisitByBiometric(biometricData)`
   - Este método debe:
     - Comunicarse con el SDK del dispositivo biométrico
     - Recibir ID de usuario desde el dispositivo
     - Buscar miembro en la base de datos
     - Registrar visita con `method: 'biometric'`

2. **Componente UI:** Crear `BiometricCheckin.jsx`
   - Botón para activar lector
   - Animación de escaneo
   - Mostrar `MemberStatusModal` al identificar usuario

3. **Hardware sugerido:**
   - Lector de huella: ZKTeco, HID, eSSL
   - Reconocimiento facial: Hikvision, Dahua, dispositivos con SDK

4. **Consideraciones técnicas:**
   - Los SDK suelen proveer APIs WebSocket o HTTP
   - Almacenar hash biométrico (nunca datos raw) en MongoDB
   - Cumplir con regulaciones de privacidad (GDPR, LFPDPPP)

### Ejemplo de flujo:

```javascript
// Pseudocódigo de integración
const biometricDevice = new BiometricSDK(config)

biometricDevice.onScan(async (data) => {
  const result = await membersService.registerVisitByBiometric(data)
  if (result.success) {
    showMemberStatusModal(result.member)
  } else {
    showError(result.message)
  }
})
```
