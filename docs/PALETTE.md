# Paleta de interfaz

Revisión del 9 de septiembre de 2026 en `feat/caramel-gold-palette`, con los
matices calientes del 22 de octubre de 2026 (`feat/warm-palette`).
Esta distribución sustituye las propuestas de color de `DESIGN_DIRECTION.md`.

El envase inspira el rosa y el oro. La dirección vigente usa champagne y
espresso: una sombra del metal, aplicada como color plano, no reproduce su
brillo, por eso el collar se expresa con una superficie champán y un reflejo
dorado en interacción.

| Uso                                         | Token      | Color     |
| ------------------------------------------- | ---------- | --------- |
| Fondo principal                             | ivory      | `#f7f0ec` |
| Superficie clara                            | white-warm | `#fffaf8` |
| Rosa suave                                  | blush      | `#f5e6ea` |
| Franja de confianza y kits                  | powder     | `#ebc9d3` |
| Titulares                                   | ink        | `#3d2b26` |
| Cursiva del hero (lámina dorada)            | gold-deep  | `#6b4a1c` |
| Pie                                         | ivory      | `#f7f0ec` |
| Botones principales (degradado al centro `champagne-light` `#d9be72`) | champagne  | `#c9a44a` |
| Texto de botones principales                | ink        | `#3d2b26` |
| Hover y pulsación de botones principales    | gold       | `#ebdaaa` |
| Fondos editoriales oscuros                  | espresso   | `#3d2b26` |
| Profundidad de fondos oscuros               | espresso-deep | `#2b1d19` |
| Barra de anuncio y filetes                  | champagne  | `#c9a44a` |
| Detalles sobre oscuro                       | gold       | `#ebdaaa` |
| Antetítulos y detalles pequeños sobre claro | gold-deep  | `#6b4a1c` |
| Acentos sobre rosa y foco sobre claro       | gold-ink   | `#4a3903` |
| Filetes sobre crema                         | line       | `#ebe0dc` |
| Bordes de tarjeta y separadores             | line-strong | `#d9c7c0` |
| Avisos comerciales (reservado, sin uso aún) | promo      | `#9a4a32` |

La cursiva del hero no es un color plano: es un degradado de `gold-ink` a
`gold-deep` recortado sobre el texto (`background-clip: text`), con un barrido
que solo corre bajo `prefers-reduced-motion: no-preference`. `color` queda en
`gold-deep` como reserva para navegadores sin `background-clip: text`. Medido
sobre la crema del hero: 9.92:1 en el extremo oscuro y 7.11:1 en el claro.

El pie usa crema, con el panel del logo en blanco cálido y sombras discretas.
Sus enlaces y textos corridos usan `body`; los encabezados y estados hover
usan `gold-deep`, legible sobre crema. Los botones propios de formularios, catálogo y
administración siguen la misma combinación que el componente `Button`.
Los colores semánticos de éxito y error conservan su función.

El degradado rosa va de `blush` a `powder`, con una iluminación clara.
Se eliminó el extremo adicional `#dcb4d0`, que reducía a 4.03:1 el contraste
con `gold-deep`. Sobre `powder` y `blush`, usar `body` para texto secundario y
`gold-ink` para acentos; evitar `muted`.

Contrastes calculados para los colores sólidos:

| Texto / fondo          | Ratio   |
| ---------------------- | ------- |
| ink / champagne        | 5.66:1  |
| ink / gold             | 9.63:1  |
| white-warm / espresso  | 12.90:1 |
| gold / espresso        | 9.63:1  |
| gold-deep / powder     | 5.27:1  |
| gold-ink / powder      | 7.36:1  |
| body / powder          | 5.46:1  |
| muted / ivory          | 4.54:1  |
| ink / champagne-light  | 7.35:1  |
| white-warm / promo     | 5.97:1  |
| promo / ivory          | 5.48:1  |
| muted / blush          | 4.24:1 (no apto para texto) |
| promo / powder         | 4.07:1 (no apto para texto) |

Estos pares no equivalen a una auditoría de accesibilidad completa. Las
superposiciones, estados y superficies con imágenes se revisan en contexto.
Todo el pie usa el foco oscuro habitual de las superficies claras.

Los bloques editoriales y los correos usan espresso. La ciruela violeta se
eliminó de la implementación.

## Matices calientes (22 de octubre de 2026)

El orquídea de la etiqueta tiene subtono lila. Como superficie, junto a crema,
champán y espresso, se enfriaba, y los filetes lilas se leían ajenos a la
crema. `powder`, `blush`, `line` y `line-strong` giran hacia un rosa nude y un
beige rosado; `gold-deep` pasa de oliva a bronce. Ningún par de texto empeora.
El orquídea puro sigue en las fotos.

El botón primario (`Button variant="primary"`) lleva un degradado suave
champán → `champagne-light` → champán; en hover y pulsación vuelve al oro
plano. Los botones champán escritos a mano en login, checkout, error y 404
siguen planos hasta que migren al componente. "Añadir a la bolsa" (`ProductActions`)
ya lleva el mismo degradado.
