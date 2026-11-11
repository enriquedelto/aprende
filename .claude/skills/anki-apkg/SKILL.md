---
name: anki-apkg
description: Formato de los paquetes de Anki (.apkg) y cómo los lee Aprende — zip con una colección SQLite (anki2, anki21 o anki21b comprimida con zstd), notas con campos separados por U+001F, mazos, notas de huecos (cloze). Úsala al tocar packages/core/src/apkg.ts, la importación o exportación de Anki, la ruta /api/import o la página de importar; si un .apkg no se importa, faltan tarjetas o salen mal agrupadas; o si se quiere importar multimedia o historial de repasos.
---

# Paquetes de Anki (.apkg)

Fuentes leídas el 2026-11-11: `rslib/src/import_export/package/meta.rs`, `rslib/src/storage/schema11.sql` y `rslib/src/storage/upgrades/schema15_upgrade.sql` del repositorio ankitects/anki (AGPL-3.0: se lee el formato, no se copia código), y la documentación de Node para `node:sqlite` y `zlib`.

## El formato

- Un `.apkg` es un zip. La colección es una base SQLite con uno de estos nombres:
  - `collection.anki21b`: formato actual, **comprimido con zstd**. Las exportaciones actuales incluyen además un `collection.anki2` de relleno con una sola nota que pide actualizar Anki, así que **gana siempre el más nuevo**.
  - `collection.anki21` o `collection.anki2`: formatos antiguos, SQLite sin comprimir.
- `meta` (protobuf) indica la versión. Si no está, el paquete es antiguo. Aprende no lo lee porque le basta con ver qué colección existe.
- `media` es JSON en los formatos antiguos y protobuf con zstd en el actual. Los archivos numerados son la multimedia. Aprende no los lee.
- Tablas que importan:
  - `notes(id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data)`: `flds` son los campos separados por **U+001F**; `tags` van separados por espacios, con espacios alrededor.
  - `cards(id, nid, did, ord, …)`: una nota da una o más tarjetas; `did` es el mazo.
  - Mazos: en el esquema antiguo, JSON en `col.decks` (`{id: {name}}`). Desde el esquema 15, tabla `decks(id, name, …)`, donde el nombre guarda el `::` de los submazos como **U+001F**.
  - Tipos de nota: `col.models` (JSON) en el antiguo, y tablas `notetypes` y `fields` en el nuevo. Aprende no los usa. La primera casilla es el anverso y la segunda el reverso. Una nota de huecos se reconoce por `{{cN::…}}` en el primer campo.

## Cómo lo lee Aprende (`packages/core/src/apkg.ts`)

- `fflate.unzipSync` con filtro: solo se descomprimen las colecciones (no la multimedia), y nunca una de más de 400 MB.
- zstd con `zlib.zstdDecompressSync` (Node ≥ 22.15). La API zstd de Node está marcada como experimental.
- SQLite con `node:sqlite`: `new DatabaseSync(":memory:")` y `db.deserialize(bytes)` (Node ≥ 26.1), sin archivos temporales. En Node 26 `DatabaseSync` es un alias obsoleto de `Database`, pero los tipos de `@types/node` 24 solo conocen `DatabaseSync`. **Un archivo que no es SQLite no falla al deserializar, falla en la primera consulta**: esa consulta va dentro del mismo `try`.
- HTML fuera con `stripHtml` (el mismo que el texto plano). Las imágenes y el `[sound:…]` desaparecen, y una nota que se queda sin texto en alguna cara cuenta como omitida.
- Huecos: una tarjeta por número, como en Anki. El hueco que se pregunta aparece como `[…]` o `[pista]` y los demás se muestran; el reverso es el texto completo más los campos extra.
- Agrupación: un concepto por mazo hoja (`Idiomas::Alemán` → «Alemán»). El mazo «Default» o «Predeterminado» cede ante la primera etiqueta.
- No se importa el historial de repasos: la memoria se mide desde cero con los intentos de Aprende (D04, D15).

## Web

- `POST /api/import` (route handler): admite el `.apkg` (se reconoce por la firma `PK\x03\x04`, no por la extensión), el `.txt` o texto pegado. No es una server action porque las actions cortan en 1 MB.
- El límite de 100 MB depende de `experimental.proxyClientMaxBodySize` en `next.config.ts` (105 MB). Con `proxy.ts`, Next corta sin avisar los cuerpos que pasan de ese tamaño. Si se sube uno de los dos límites, hay que subir también el otro.

## Pruebas

- `packages/core/test/io.test.ts` genera paquetes sintéticos en los dos esquemas (y el de relleno) con `node:sqlite` y `fflate.zipSync`.
- `e2e/flujo.spec.ts` sube un `.apkg` actual desde el formulario.
- **Anki guarda la colección en modo WAL** (bytes 18 y 19 de la cabecera = 2) y `deserialize` no la abre («unable to open database file»). `parseApkg` cambia esos bytes a 1 en la copia en memoria. Los tests sintéticos simulan WAL para que no se vuelva a escapar; antes de eso pasaban y el paquete real fallaba.
- Probado el 2026-11-11 con 8 paquetes reales (no están en el repo): los fixtures de `74Genesis/anki-apkg-parser` (`deck_media_new` en anki21b, `deck_media_old` en anki21, y dos dañados a propósito que dan error claro), `pylib/tests/support/{media,update1}.apkg` de Anki, el ejemplo de `VitoLin/anki-ts` y un mazo real de 12 MB con multimedia (`Berardinux/Anki.apkg`, Linux+, 416 tarjetas en 48 ms). Si uno nuevo falla, mira qué colección trae (`unzip -l`) y qué tablas tiene antes de tocar el código.

## Ampliaciones posibles

- Multimedia: leer `media` (JSON o protobuf con zstd), guardar las imágenes y referenciarlas desde el markdown.
- Exportar `.apkg`: obliga a escribir el esquema completo de Anki (col, notetypes, plantillas). El texto plano ya lo importa Anki.
