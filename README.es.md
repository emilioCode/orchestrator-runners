# orchestrator-runners

![orchestrator-runners: un nodo que se abre en tres runners](docs/banner.png)

[![Versión](https://img.shields.io/github/v/release/emilioCode/orchestrator-runners?color=4a9eff&label=versi%C3%B3n)](https://github.com/emilioCode/orchestrator-runners/releases) [![CI](https://github.com/emilioCode/orchestrator-runners/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/emilioCode/orchestrator-runners/actions/workflows/ci.yml) [![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-50c98a)](LICENSE) [![Mod para Claude Code](https://img.shields.io/badge/Claude_Code-mod-d97757)](https://claude.com/claude-code)

🌐 [English](README.md) · **Español**

Mod para Claude Code que hace que Claude reparta tus tareas en subagentes ("runners"), o divide una entre varios en paralelo, y muestra en vivo sus tokens, tiempo, costo estimado y archivos.

![Lanzar tres runners, abrir uno junto a la lista y ver los cambios de uno de sus archivos](docs/demo-es.gif)

*Una sesión real, acelerada; la ruta y los porcentajes de límite son de ejemplo.*

## ✨ Lo principal

| Función | Qué te da |
| --- | --- |
| 🤖 **Modo automático** | Escribes como siempre: Claude reparte su trabajo en subagentes y el panel los muestra |
| 🚀 **Runners en paralelo** | Un comando divide la tarea y lanza un runner por parte |
| 📊 **Progreso en vivo** | Barra de progreso, modelo, effort, tokens, tiempo y costo de cada runner |
| 📂 **Archivos y cambios** | Haz clic en un runner para ver sus archivos, y en un archivo para ver sus líneas |
| 🌿 **Trabajo aislado** | Cada runner de `/runners` tiene su propio worktree de git; nada se une por ti |
| 💰 **Costos y límites** | Costo de sesión, quemado de tokens y tus límites de 5 horas y 7 días |
| 🛑 **Freno de comandos** | Claude Code te pregunta antes de un comando peligroso de un runner, en tu carpeta o en un worktree |

## 📦 Instalación

En Claude Code:

```
/plugin install orchestrator-runners --marketplace emilioCode/orchestrator-runners
```

Comprobado con Claude Code 2.1.358 en terminal. Los runners necesitan un repositorio git con al menos un commit.

## ⌨️ Comandos

| Comando | Qué hace |
| --- | --- |
| 🚀 `/runners 3 <tarea>` | Divide la tarea en hasta 3 partes y lanza un runner por parte |
| 📋 `/runners status` | Muestra estado, modelo, tokens, tiempo y costo estimado |
| 💰 `/runners panel` | Abre el panel de costos |
| ⏹️ `/runners stop [id]` | Detiene un runner, o todos |
| 🧹 `/runners clean` | Elimina los worktrees sin nada que perder, y dice por qué conserva los demás |
| 🌐 `/runners lang <en\|es>` | Cambia el idioma |
| 🤖 `/runners auto <on\|off>` | Activa o desactiva el modo automático (activado por defecto) |

### Teclas y botones

Las teclas funcionan con el panel enfocado.

| Tecla | Botón | Qué hace |
| --- | --- | --- |
| `v` | **Árbol** / **Lista** | Cambia entre las dos vistas; tu elección se recuerda |
| `c` | **Costos** | Abre el panel de costos |
| `p` `n` | **Anterior** / **Siguiente** | Cambia de página cuando hay muchos runners |
| `b` | **Volver** | Vuelve de un archivo a su runner |
| `x` | **Cerrar** | Cierra el panel abierto |
| | `[-]` | Pliega el panel principal |
| | `EN \| ES` | Cambia el idioma |

## 📂 Archivos de un runner

![Un runner abierto en su propio panel, junto a la lista](docs/files-es.png)

Haz clic en un archivo cambiado para ver sus líneas:

![Las líneas que un runner agregó y quitó en un archivo](docs/changes-es.png)

*Los porcentajes de límite son de ejemplo. En el panel, en amarillo, los archivos que también cambió otro runner.*

## 🔍 Cómo funciona

### 📨 Enviar tareas desde otra sesión

El panel muestra el nombre de su sesión. En otra sesión de Claude Code del mismo equipo, di algo como "envía esta tarea a la sesión <nombre>". El mensaje llega aquí y, en modo automático, Claude lo reparte en subagentes. Con `/rename` le das un nombre que no cambia. Un mensaje de otra sesión no trae tus permisos: esta sesión puede preguntarte antes de actuar.

### 🤖 Modo automático

- Escribes como siempre. Claude recibe la instrucción de delegar cada tarea en subagentes, con el contexto de la conversación, y de responder él mismo las preguntas cortas. Es una instrucción, no un bloqueo: alguna vez puede hacer algo él mismo.
- Todo subagente que Claude lanza aparece en el panel, también con el modo desactivado.
- Estos subagentes trabajan **directamente en tu carpeta**, no en un worktree: sus cambios están ahí al momento, y dos de ellos pueden pisarse.
- La excepción: si pides **ramas o PRs separados en paralelo**, o aislamiento, Claude recibe la instrucción de dar a cada uno de esos subagentes su propio worktree en `.claude/worktrees/`, con su propia rama. Lo crea Claude Code, a partir del commit que diga su ajuste `worktree.baseRef` (por defecto, la rama principal más reciente), sin tus cambios sin commit. Claude Code lo elimina si el subagente no deja cambios; si los deja, se queda. El mod nunca lo elimina por su cuenta.
- En tu carpeta, los archivos de un subagente son los que usó con `Read`, `Edit` y `Write`: los cambios hechos con comandos de shell no se listan, y las líneas de un archivo pueden incluir tus cambios sin commit. Un subagente en su propio worktree lista todos los cambios de ahí, commits incluidos, y `status` y su panel muestran la ruta.
- Delegar gasta más tokens que hacer el trabajo en la conversación principal. `maxRunners` no limita estos subagentes.

### 📊 El panel principal

🔵 trabajando · 🟢 listo · 🔴 falló

En la lista y el árbol, un runner trabajando tiene una marca azul en movimiento (`⠋`) en la terminal y la app de escritorio, y un `●` fijo en los demás sitios o si pides menos movimiento. Al terminar muestra `✓`, `✗` o `■`.

- Está siempre sobre el prompt, incluso antes de lanzar nada. Resume los runners, sus tokens, tiempo y costo, y tus límites de uso (5 horas y 7 días). Tiene un borde de color, los runners van en otro dentro, y arriba sale el nombre de la sesión. En una terminal baja los bordes se quitan para que quepan los runners.
- Lista hasta cinco runners por página, menos en una terminal baja. Primero salen los fallos del último lanzamiento, luego los que trabajan y después los terminados.
- La **barra de progreso** cuenta pasos, no tiempo: cada runner planifica sus pasos y avisa cuando termina uno, con una pequeña herramienta oculta en tu conversación principal. Si su parte es un solo archivo largo, la barra puede llenarse de golpe, y si no avisa, queda vacía hasta que termine. Los avisos gastan algunos tokens más.
- Cada fila muestra los tokens, el tiempo y el costo estimado del runner en columnas alineadas. En una terminal angosta el tiempo desaparece de todas las filas, para que los títulos conserven su espacio; el tiempo total de arriba y el runner abierto lo mantienen.
- Cada runner muestra su **modelo, con su versión** (`sonnet 5.6`, `haiku 3.5`), **y su effort** (`low`, `med`, `high`, `xhigh`, `max`). El effort es el que llevó su última petición: aparece unos segundos después de arrancar, y queda vacío si el modelo no lo usa.
- **Árbol** muestra los runners como ramas del orquestador, con el último archivo que cada uno leyó o escribió. `▸` despliega ahí los archivos de un runner.

### 🖱️ El panel de un runner

- Haz clic en un runner para abrirlo: al lado de la conversación en una terminal ancha, encima de la lista en una angosta.
- Muestra sus pasos, su quemado de tokens reciente y sus archivos leídos, editados, nuevos y borrados, con las líneas agregadas y quitadas.
- Haz clic en un archivo cambiado para ver sus líneas, las agregadas en verde y las quitadas en rojo, al día mientras el runner trabaja.
- Los cambios salen de git, así que incluyen los hechos con comandos; los leídos, solo los abiertos con la herramienta `Read`.

### 🌿 Tu código

- Cada runner lanzado con `/runners` trabaja en su propio worktree de git, a partir de tu **último commit**: los cambios sin commit no se incluyen.
- El mod no hace commit ni une nada a tu rama. Cuando termina un runner de `/runners`, su worktree se conserva si tiene cambios, y `status` muestra la ruta; si no tiene, se elimina. Aparte de eso, el mod solo elimina un worktree cuando ejecutas `/runners clean`.
- ⚠️ Si dos runners cambian el mismo archivo, el panel y `status` lo avisan antes de que unas su trabajo.
- Los worktrees se crean en `.claude/worktrees/`. Agrega esa ruta a tu `.gitignore`.

### 🧹 Limpiar worktrees

`/runners clean` revisa los worktrees de la carpeta `.claude/worktrees/` del repositorio, los haya creado quien sea, y lista cada uno con su rama y por qué se eliminó o se conservó. No hay un paso de vista previa: lo que cumple todas las condiciones se elimina en el momento. Necesita git 2.31 o posterior; con uno anterior, todo se conserva.

Elimina un worktree, y luego su rama local, solo cuando se cumple **todo** esto:

- Su ruta real está dentro de `.claude/worktrees/` y no contiene otro worktree.
- No tiene cambios, ni archivos sin seguimiento, ni submódulos, ni archivos marcados `assume-unchanged` o `skip-worktree`.
- No tiene archivos ignorados, salvo `node_modules/`, `__pycache__/` y `.DS_Store`, que **se borran con él**. Git borraría cualquier archivo ignorado sin avisar, así que un worktree con un `.env` o cualquier otro se queda.
- Todos sus commits están en la rama principal: la que indica `origin/HEAD` o, si no, la única que haya entre `main` y `master`; en la copia local o en la de `origin`, según el último fetch. Una rama unida con squash o con rebase no cuenta, así que se queda.
- Está en una rama distinta de la principal, no está bloqueado, esta sesión no está dentro y ningún runner ni subagente de esta sesión trabaja en él.
- Tiene algún commit propio, o más de **24 horas**. Un worktree limpio y sin commits puede ser de otra sesión que acaba de empezar.

Nunca usa `--force` ni `git branch -D`, y nunca toca ramas remotas, tu carpeta principal ni otros worktrees. Si git falla o algo no se puede saber, el worktree se queda. Si `git branch -d` rechaza la rama (compara con su upstream o, si no tiene, con la rama que esté activa), la rama se queda y se te avisa.

No puede ver a otra sesión o programa que trabaje en un worktree sin bloquear: ciérralos antes.

### 💰 Costos y límites

- **Costos** muestra el costo de sesión, el **quemado de tokens** de los últimos 5 minutos y cuándo se reinicia cada límite.
- El panel principal avisa si el ritmo actual agota un límite antes de que se reinicie.
- Son estimados de Claude Code, no tu factura; los límites solo aparecen si Claude Code los informa.
- Los runners consumen tokens de tu cuenta. Dividir la tarea usa una llamada adicional a Sonnet, o dos si la primera división deja trabajo fuera.

### 🛑 Freno de comandos

- Claude Code te pregunta antes, y dice qué runner es, cuando un runner quiere ejecutar un comando de consola que borra archivos de forma definitiva, descarta trabajo de git, publica, corre como administrador o actúa sobre el sistema, aunque hayas permitido `Bash`.
- **Recuerda tres comandos durante la sesión**: cuando un `git push`, `gh pr create` o `gh pr edit` se permite, y la línea en la que está termina sin error, los comandos iguales no vuelven a preguntar, para ningún runner. Cada uno de los tres se recuerda por separado, y la pregunta te avisa cuando es así.
  - «Se permite» significa que Claude Code dejó ejecutar ese mismo comando tras la pregunta del freno. **Puede que no fueras tú**: también pueden contestar un hook de permisos tuyo, otro mod o el programa que aloja la sesión, y Claude Code no le dice al mod quién fue. Tampoco significa que el push funcionara: en `git push origin mi-rama; echo $?` la línea acaba bien aunque el push falle.
  - Un push debe nombrar su remoto y su rama, como `git push origin mi-rama`, e ir al mismo remoto. Pregunta siempre si va a `main`, a `master` o a la rama principal del remoto, si fuerza, borra o envía etiquetas o varias ramas, o si la configuración de git pudiera llevarlo a otro sitio.
  - El mod lee la rama principal del remoto en tu copia del repositorio, sin usar la red. Si git no la tiene anotada ahí (`<remoto>/HEAD`), la principal es `main` o `master` del remoto, la que exista de las dos; entonces también preguntan los push a `develop`, `development`, `dev`, `trunk`, `production`, `prod`, `release` o `staging`. Si están las dos, o ninguna, todos los push preguntan; `git remote set-head origin -a` lo resuelve.
  - `gh pr create` y `gh pr edit` vuelven a preguntar con `--repo`, con el texto en un archivo (`--body-file`) o en otro repositorio.
  - **Todo lo demás pregunta cada vez**: borrar, descartar, `sudo`, fusionar o cerrar un PR, releases, paquetes, bases de datos, la nube. También una línea con variables, `$(…)`, tuberías, redirecciones o `cd`, con dos excepciones: `$?` en un `echo`, y un texto largo escrito como `"$(cat <<'EOF' … EOF )"` para el título o el cuerpo de un PR o el mensaje de un commit. Ese texto pregunta si tiene una barra invertida, o una comilla, un acento grave o un paréntesis sin cerrar, como el apóstrofo de `don't`: el bash de macOS puede ejecutar una parte.
  - Varios comandos en una línea se saltan la pregunta solo si cada uno está recordado o es inofensivo a su lado (`echo`, `ls`, `pwd`, `true`, `git status`, `git add`, `git commit`). Permitir una línea así se recuerda solo si contiene uno solo de los tres.
  - **No se comprueban** las variables `GH_REPO`, `GH_HOST` o `GIT_*` definidas donde abriste Claude Code. Pueden cambiar adónde va un comando, y en el comando no se ven.
  - Se olvida al terminar la sesión, con `/clear`, al reanudar otra sesión y al recargar el mod. Nunca se guarda. El mod sigue sin permitir nada por su cuenta: tus reglas de Claude Code se aplican como siempre.
  - Se apaga con `brakeRemember`.
- A los runners se les pide usar comandos simples, uno por llamada, para que cada pregunta trate de una sola cosa.
- Las carpetas que se regeneran al compilar, como `node_modules` o `dist`, no preguntan.
- Detecta lo que un agente escribe a la vista; **no es una barrera de seguridad**, y un comando disfrazado o un archivo de script puede pasar.
- Los runners heredan los permisos de tu sesión.

## 🔒 Qué ejecuta y qué envía

El mod no tiene servidor, ni telemetría, ni conexiones de red propias. Todo pasa por Claude Code, con tu cuenta.

| Qué | Detalle |
| --- | --- |
| 🖥️ **Programas** | Solo `git`. Para saber cuál es tu último commit y leer qué cambió cada runner: `status`, `ls-files`, `rev-parse`, `diff` y `grep`. Para el freno de comandos, adónde iría un push: `config`, `remote get-url`, `symbolic-ref` y `for-each-ref`, que solo leen. Para `/runners clean`, además, `worktree list`, `symbolic-ref`, `rev-list` y `log`, y los dos únicos que borran: `worktree remove` y `branch -d`. Claude Code crea el worktree de cada runner y lo elimina, a petición del mod, si no tiene cambios |
| 📁 **Archivos** | Para `/runners clean`, pregunta a Claude Code adónde lleva de verdad la ruta de cada worktree. No lee el contenido de ningún archivo |
| 📤 **Lo que se envía a Claude para dividir la tarea** | Tu tarea y los nombres de hasta 400 archivos registrados en git, no su contenido. Con un solo runner no hay división ni esa llamada |
| 🤖 **Lo que recibe cada runner** | Su parte, tu tarea completa, los títulos de las otras partes, las reglas para trabajar en su worktree, que use comandos simples, uno por llamada, y cómo avisar de su progreso. Desde ahí trabaja como cualquier subagente de Claude Code: lo que lee va a Claude |
| 🧰 **Herramientas** | Agrega una, `progress`, que solo ven los runners y solo actualiza el panel. Usa una por su cuenta, `TaskStop`, cuando detienes un runner. También llama a `ListAgents` para leer el nombre de tu sesión |
| 👀 **Hooks en `Read`, `Edit` y `Write`** | Anotan qué archivo usó un runner, para mostrarlo en el panel. No cambian ni la llamada ni su resultado |
| 🛑 **Hook en los permisos de `Bash` y `Monitor`** | Es el freno de comandos. Solo puede convertir el comando de un runner en una pregunta para ti, o rechazarlo si falla la propia comprobación; nunca permite uno. También anota cuáles de sus preguntas acabaron en un comando ejecutado, para recordarlo durante la sesión. Además de los casos de arriba, pregunta por cambios de permisos recursivos, descargas que pasan directo a una consola y comandos que borran bases de datos o recursos en la nube |
| 🤖 **Hooks en el prompt de sistema y al arrancar un subagente** | En modo automático añaden la instrucción de delegar. A cada subagente que Claude lanza se le pide además que informe su progreso; Claude Code dice en qué carpeta trabaja y `git rev-parse` encuentra su commit |
| 🌿 **Hook al crear un worktree** | Anota el worktree que Claude Code crea para un subagente, para mostrar sus cambios. No cambia nada |
| 🔄 **Hook al iniciar la sesión** | Recupera tu idioma, tu vista y tu modo, también después de `/clear`. No envía ningún mensaje |
| 💾 **Lo que guarda en tu máquina** | Tu idioma, tu vista y tu modo. No pide claves ni contraseñas, ni las busca |

## ⚙️ Opciones

| Opción | Por defecto | Qué hace |
| --- | --- | --- |
| `maxRunners` | `10` | Cuántos runners pueden trabajar a la vez (de 1 a 32) |
| `brake` | activado | Pregunta antes de los comandos peligrosos de un runner |
| `brakeRemember` | activado | No vuelve a preguntar en la sesión por un `git push`, `gh pr create` o `gh pr edit` igual a uno ya permitido. Apagada, pregunta cada vez |

Los textos salen en inglés por defecto. Cambia a español en el panel o con `/runners lang es`; la elección se recuerda.

## 💡 Bueno saber

- Mientras un runner pide permiso, las teclas del panel no responden hasta que contestes.
- En una terminal baja (28 filas en nuestra prueba), un panel abierto no deja sitio para la lista y Claude Code la oculta. Con 44 filas caben los dos.
- Todavía no se ha probado en la app de escritorio.

## 🛠️ Desarrollo

```sh
claude --plugin-dir .        # prueba el mod en una sesión
claude plugin validate . --strict
claude plugin test .
```

## 🤝 Contribuir

`main` está protegida: todos los cambios entran por pull request. Los commits siguen [Conventional Commits](https://www.conventionalcommits.org), en inglés.

## 📄 Licencia

[MIT](LICENSE)
