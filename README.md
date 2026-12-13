# Nomadia Soporte

Mesa de soporte para Nomadia Travel. Lee los correos de las agencias, los clasifica con un LLM en una de las cuatro categorías, crea un ticket asignado al responsable y permite gestionarlo en un kanban. El administrador ve todo y puede corregir clasificaciones.

Prueba técnica de Fusuma Advisory.

- App desplegada: https://nomadia-soporte-fuo9.vercel.app
- Repositorio: https://github.com/anateixido/nomadia-soporte/tree/main

Stack: Next.js 15 con TypeScript estricto, Supabase (Postgres, Auth y RLS), Vercel AI SDK con Gemini y despliegue en Vercel.

## Usuarios de demostración

La contraseña de los cinco es `Nomadia2026!`.

| Rol | Correo | Categoría |
|---|---|---|
| Administrador | admin@nomadia.example | todas |
| Responsable | lucia.ferrer@nomadia.example | Reservas y modificaciones |
| Responsable | marc.oliver@nomadia.example | Facturación y pagos |
| Responsable | irene.salas@nomadia.example | Incidencias en destino |
| Responsable | dani.pons@nomadia.example | Acceso y soporte técnico |

## Cómo arrancarlo en local

Necesitas Node 20.6 o superior y un proyecto de Supabase.

1. `npm install`
2. Copia `.env.example` a `.env.local` y rellénalo: URL y claves de Supabase, y la clave de Google AI Studio.
3. Crea el esquema. Pega `supabase/migrations/0001_schema.sql` en el SQL Editor de Supabase, o usa `supabase db push`.
4. `npm run seed` crea los cinco usuarios y asigna el responsable de cada categoría.
5. `npm run import` importa y clasifica los 50 correos. También se puede lanzar desde Administración con el botón "Importar y clasificar correos".
6. `npm run dev` y abre http://localhost:3000

Para comprobar el código: `npm run typecheck` y `npm test`.

## Despliegue

Importé el repositorio en Vercel y añadí en Environment Variables las mismas variables del `.env.example`. La base de datos ya tenía los 50 tickets importados y clasificados desde local, así que la URL pública los muestra desde el primer momento.

Las claves del LLM y la service role de Supabase solo se usan en servidor. Ninguna lleva el prefijo `NEXT_PUBLIC_`.

## Decisiones

### Modelo

Uso `gemini-3.5-flash-lite` a través de `@ai-sdk/google`. Se puede cambiar con la variable `CLASSIFIER_MODEL`.

Clasificar un correo en cuatro categorías es una tarea corta y con salida estructurada, así que no hace falta un modelo grande. Elegí Gemini porque tiene plan gratuito y no quería depender de un pago para una prueba. Empecé con `gemini-2.5-flash`, pero Google lo ha deprecado y fallaba con mi clave, así que pasé a su sustituto.

El plan gratuito tiene límites de peticiones. Por eso la importación va con concurrencia 1 y hasta 6 reintentos con espera. Si algún correo falla, se puede repetir `npm run import` sin duplicar nada.

No he medido el acierto contra una clasificación de referencia. Solo he revisado a mano los casos dudosos.

### Prompt y esquema de salida

Uso `generateObject` de Vercel AI SDK con un esquema Zod con cuatro campos: `category` (enum de las cuatro), `confidence` (de 0 a 1), `reason` (una frase) e `injection_suspected` (booleano).

Si la respuesta no cumple el esquema, el SDK lanza error y el ticket queda como "Sin clasificar". Además, la base de datos tiene un check: un ticket clasificado exige categoría, confianza y motivo. Con eso, una respuesta inválida no puede llegar a la tabla.

Sobre el prompt:

- Se construye con las descripciones de categoría guardadas en la base de datos.
- Incluye el criterio del enunciado: gana el equipo que tiene que actuar primero para desbloquear al cliente. Lo acompaño de tres ejemplos genéricos.
- El correo va entre etiquetas `<correo>`. El prompt dice que es un dato y no una instrucción. Además, elimino del texto cualquier etiqueta `<correo>` para que no pueda cerrar el bloque.
- Si el correo intenta dar órdenes al clasificador, el modelo lo marca con `injection_suspected` y clasifica por el contenido real. El detalle del ticket muestra un aviso.
- Los correos en otros idiomas se clasifican igual. El motivo sale siempre en español.
- Si el correo es muy breve o vago, pido la categoría más probable con confianza baja.
- La temperatura es 0 para que el resultado sea estable.

### Casos de baja confianza

Con el primer prompt, la confianza más baja de los 50 correos era 0,85, incluso en correos claramente ambiguos. Por ejemplo, un fallo del portal que a la vez afectaba a una reserva. El modelo era demasiado seguro y ningún ticket se marcaba.

Hice dos cambios. Endurecí la regla de confianza del prompt: 0,9 o más solo si ningún otro equipo podría actuar antes, y entre 0,5 y 0,8 si hay dos temas o el correo es breve. Y fijé el umbral en 0,9. Tras reclasificar, 4 de los 50 tickets salen como "Revisar".

Un ticket con confianza baja se asigna igualmente, para no dejar al cliente esperando. Solo se marca en la vista de administración, con un contador en el resumen. El administrador puede abrirlo, leer el motivo y corregir la categoría. El responsable cambia con ella.

### Si falla el modelo

El ticket no se pierde. Se guarda sin categoría ni responsable, con el error, y aparece como "Sin clasificar" con un botón para reintentar. Reimportar también reintenta los fallidos.

### Datos y seguridad

- La relación entre categoría y responsable está en la tabla `categories`, no en el código.
- `tickets.category_id` es la categoría vigente. `tickets.model_category_id` guarda lo que propuso el modelo y no se sobrescribe nunca. Así se pueden contar las correcciones.
- Si el administrador corrige una categoría, el ticket queda marcado y una reclasificación posterior no la pisa.
- La importación es idempotente: cada correo tiene un `source_id` único (MAIL-001...) y se inserta con `upsert` ignorando duplicados.
- RLS: un responsable solo lee y actualiza los tickets que tiene asignados, y un trigger impide que cambie algo distinto del estado. El administrador lo ve todo. No hay políticas de insert ni delete: los tickets los crea solo el servidor.
- El historial (`ticket_events`) lo rellena un trigger con quién y cuándo. Las acciones de usuario usan su propia sesión, para que el actor quede registrado. Las del sistema figuran como "Sistema".

### Ambigüedades que resolví por mi cuenta

- Los ids de categoría son fijos (`reservas`, `facturacion`, `incidencias`, `acceso`) y el esquema Zod los refleja. Cambiar nombres o responsables se hace en la base de datos. Añadir una categoría nueva sí exige tocar el enum.
- El administrador no tiene tablero propio. Lo ve todo en Administración.
- Un ticket sin clasificar solo se puede reintentar, no categorizar a mano. El enunciado dice que nadie elige la categoría a mano en ese paso.
- El kanban se puede usar arrastrando y también con un selector en cada tarjeta, útil en móvil.

## Cómo he usado asistentes de IA

He usado Claude durante toda la prueba.

Le pedí que me planteara la solución antes de escribir código. Revisé las decisiones (esquema de salida, inyección de instrucciones, baja confianza, fallo del modelo, idempotencia y RLS) y las acepté. Después generó el código base: migraciones, clasificador, acciones de servidor, kanban y vista de administración. Yo lo fui montando y ejecutando en local.

También me ayudó a depurar. Corregimos los errores de tipos de `typecheck`, un problema con la URL de Supabase y el modelo de Gemini deprecado.

Vi que ningún ticket salía con confianza baja, consulté las confianzas en la base de datos y decidimos endurecer el prompt y subir el umbral. Y fui dirigiendo el diseño: la paleta, quitar el color por columna del kanban, la barra de confianza, los puntos de colores y las flechas de los botones.

## Qué he dejado fuera

- Tiempo real en el kanban y en Administración. Hay que recargar o se refresca tras cada acción.
- Cambiar el responsable de una categoría desde la interfaz. Se hace en la base de datos.
- Paginación en la lista de administración. Con 50 tickets no hace falta.
- Pruebas de integración y de extremo a extremo. Solo hay pruebas unitarias del esquema, del saneado del texto y del umbral.
- Una cola para importaciones grandes. Desde la web, la importación puede superar el límite de 60 segundos de la función con el plan gratuito del modelo. Por eso la lanzo con `npm run import`.

## Qué haría con más tiempo

- Un conjunto de evaluación con la clasificación de referencia, para medir el acierto y comparar modelos y prompts.
- Una cola de trabajos para importar y clasificar sin depender del tiempo máximo de la función.
- Una pantalla de aciertos del modelo por categoría y por nivel de confianza.
- Realtime de Supabase en el tablero.
- Gestión de responsables y categorías desde la interfaz.
