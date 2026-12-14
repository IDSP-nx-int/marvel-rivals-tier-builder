# Rivals Studio — S11.5 (2026-12-14)

Inicio orientado a tareas: Matchup, Tier list, Héroes. Historial, metodología y herramientas avanzadas se agrupan en Más. Conserva la aplicación original en `clasico.html`, sin sobrescribir js/css/data existentes ni la clave de almacenamiento `mr_tier_builder_v1`. La edición Studio usa almacenamiento separado; no modifica el modelo de la interfaz clásica. Al elegir Mis tiers intenta leer el modelo personal previo o permite crear copia editable. Las nuevas ediciones no se sincronizan automáticamente con la interfaz clásica.

## Datos iniciales
- 56 héroes, 58 identidades de rol, 174 asignaciones (tres subroles por identidad). Todos tienen tres Likert centrales editoriales y tier funcional provisional, sin bloqueo. No son observaciones medidas ni rankings oficiales. Otras métricas quedan sin evaluar. Dentro de cada tier el WR global desempata el orden.
- RivalsHeroes S11.5, todos los rangos, 241,225 partidas declaradas, consulta 14-dic-2026: https://rivalsheroes.com/heroes/tier-list. La columna WR no es por subrol. Excluye espejos según la fuente.
- Shotcall Diamond+, publicada 13-dic-2026, combina datos S11 y ajustes editoriales: https://shotcall.gg/hero-shooters/marvel-rivals-tier-list/. No equivale al tier funcional. Dracula tiene evidencia inicial y divergencia entre fuentes.
- Dos alineaciones publicadas por Shotcall (Dive y Anti-dive); un conjunto de WR individuales Diamond de https://rivalsheroes.com/team-comps; dos escenarios editoriales (Poke y Triple DPS). Ninguno tiene WR empírico de esos seis héroes en esta aplicación.
- Parche oficial 11-dic-2026: https://www.marvelrivals.com/20261209/41525_1322474.html. Se mantiene catálogo de habilidades del HSFF anterior; no se certifica la exactitud del parche. Retratos nuevos no disponibles: iniciales para Dracula y Nightcrawler.

El motor HSFF original no cambia. Las prioridades son necesidades estructurales; las alternativas muestran ganancias y costes potenciales. No se calcula probabilidad de victoria. No se certifica la validación táctica.

## QA y privacidad
El HTML autónomo privado incluye el historial compacto de 22 Quick Play. No subirlo a GitHub. `studio_public.html` es el único que instala el script como index. Historial público vacío hasta importar archivo compacto local; la importación permanece en la sesión. Se conserva `hsff.html`, Snapshot, historial y el resto de los módulos clásicos. Solo se actualizan las referencias de las dos pruebas que examinaban el anterior index, que ahora es clasico.html; se agregan cuatro pruebas de Studio.

QA de navegador: Chromium headless con HTML cargado en memoria, navegación principal, 12 selecciones, 174 asignaciones, presets, foco, picker, deshacer, referencia/edición, catálogo, historial y ancho móvil. No se comprobó almacenamiento real persistente bajo GitHub Pages en este entorno. Ejecutar npm test tras instalar. No publicado por el asistente.
