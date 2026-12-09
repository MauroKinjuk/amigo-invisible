# Amigo invisible

[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-e65f73)](LICENSE)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-f4b860?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-backend-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)

Aplicación web en español para organizar un sorteo de amigo invisible. Está pensada para funcionar sobre Cloudflare Workers y Cloudflare D1.

![Captura de la pantalla principal de Amigo Invisible](docs/screenshot-home.jpg)

## Funcionalidades

- Crear un sorteo con nombre, fecha límite, precio mínimo y precio máximo.
- Cargar participantes y exclusiones entre parejas.
- Compartir un link de invitación o un mensaje preparado para WhatsApp.
- Cada participante elige su nombre, carga su lista de deseos y recibe su asignación.
- Link personal para volver a entrar y ver el resultado.
- Evento de calendario descargable con la asignación.
- Panel del organizador para ver quiénes entraron y las listas de deseos sin revelar las asignaciones.
- Edición del sorteo por parte del organizador.
- Formato de precios con separador de miles estilo `2.000,00`.

## Seguridad y privacidad

No hay cuentas ni contraseñas. Los links de administrador, invitación y participante funcionan como credenciales bearer: quien tenga el link puede usar ese acceso. No se exponen las asignaciones en el panel del organizador.

## Stack

- Cloudflare Workers
- Cloudflare D1
- TypeScript
- Vite/`vite-plus`
- Vitest

## Desarrollo

Requisitos: Node.js 22 o superior y una cuenta de Cloudflare.

```sh
npm install
npm run dev
```

Comandos útiles:

```sh
npm run check      # formato, lint y typecheck
npm test           # tests
npm run build      # build de producción
npm run deploy     # deploy con cf CLI
```

El proyecto usa `cloudflare.config.ts` y una base D1 llamada `amigo-invisible-db`. Para deployar en otra cuenta, revisá la configuración en `cloudflare.config.ts` y autenticá la CLI de Cloudflare con `cf auth login` o `CLOUDFLARE_API_TOKEN`.

## Estructura

- `src/index.ts`: API y Worker.
- `src/schema.ts`: esquema de D1.
- `src/draw.ts`: algoritmo de sorteo y exclusiones.
- `public/app.js`: frontend.
- `public/styles.css`: estilos.
- `test/index.test.ts`: tests de API y asignaciones.

## Licencia

MIT. Ver `LICENSE`.
