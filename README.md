# FitLife · API

API de **FitLife**, una app de bienestar. Maneja el registro e inicio de sesión, el seguimiento de nutrición y las notificaciones push, incluidas las que se envían en horarios programados.

## Tecnologías

- **NestJS** con **TypeScript**
- **Supabase** como base de datos
- **Web Push** con llaves VAPID
- **@nestjs/schedule** para tareas programadas

## Módulos

| Módulo | Qué hace |
|---|---|
| `auth` | Registro, inicio de sesión y recuperación de contraseña |
| `nutrition` | Seguimiento de nutrición |
| `notifications` · `push-notifications` | Suscripciones y envío de notificaciones push, también en horarios programados |

## Cómo correrlo

```bash
npm install
npm run start:dev
```

Crea un archivo `.env` con estas variables:

```
PORT=3000
FRONTEND_URL=http://localhost:5173
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:tu-correo@ejemplo.com
```

Las llaves VAPID se generan con `npx web-push generate-vapid-keys`.

## Equipo

Proyecto hecho en equipo por [Gabriel García Osorio](https://github.com/Gabriel-Garcia69), [KEAGAN-HC](https://github.com/KEAGAN-HC) y [Mauhudzon](https://github.com/Mauhudzon).
