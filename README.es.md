# orchestrator-runners

![orchestrator-runners: un nodo que se abre en tres runners](docs/banner.png)

[![Versión](https://img.shields.io/github/v/release/emilioCode/orchestrator-runners?color=4a9eff&label=versi%C3%B3n)](https://github.com/emilioCode/orchestrator-runners/releases) [![CI](https://github.com/emilioCode/orchestrator-runners/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/emilioCode/orchestrator-runners/actions/workflows/ci.yml) [![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-50c98a)](LICENSE) [![Mod para Claude Code](https://img.shields.io/badge/Claude_Code-mod-d97757)](https://claude.com/claude-code)

🌐 [English](README.md) · **Español**

Mod para Claude Code que divide una tarea entre varios subagentes ("runners"), los lanza en paralelo y muestra en vivo sus tokens, tiempo, costo estimado y archivos.

![Lanzar tres runners, abrir uno junto a la lista y ver los cambios de uno de sus archivos](docs/demo-es.gif)

*Una sesión real, acelerada; la ruta y los porcentajes de límite son de ejemplo.*

## ✨ Lo principal

| Función | Qué te da |
| --- | --- |
| 🚀 **Runners en paralelo** | Un comando divide la tarea y lanza un runner por parte |
| 📊 **Progreso en vivo** | Barra de progreso, modelo, effort, tokens, tiempo y costo de cada runner |
| 📂 **Archivos y cambios** | Haz clic en un runner para ver sus archivos, y en un archivo para ver sus líneas |
| 🌿 **Trabajo aislado** | Cada runner tiene su propio worktree de git; nada se une por ti |
| 💰 **Costos y límites** | Costo de sesión, quemado de tokens y tus límites de 5 horas y 7 días |
| 🛑 **Freno de comandos** | Claude Code te pregunta antes de un comando peligroso de un runner |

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
| 🌐 `/runners lang <en\|es>` | Cambia el idioma |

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

*La ruta y los porcentajes de límite son de ejemplo. En el panel, en amarillo, los archivos que también cambió otro runner.*

## 🔍 Cómo funciona

### 📊 El panel principal

🔵 trabajando · 🟢 listo · 🔴 falló

- Está siempre sobre el prompt, incluso antes de lanzar nada. Resume los runners, sus tokens, tiempo y costo, y tus límites de uso (5 horas y 7 días).
- Lista hasta cinco runners por página, menos en una terminal baja. Primero salen los fallos del último lanzamiento, luego los que trabajan y después los terminados.
- La **barra de progreso** cuenta pasos, no tiempo: cada runner planifica sus pasos y avisa cuando termina uno, con una pequeña herramienta oculta en tu conversación principal. Si su parte es un solo archivo largo, la barra puede llenarse de golpe, y si no avisa, queda vacía hasta que termine. Los avisos gastan algunos tokens más.
- Cada runner muestra su **modelo y su effort** (`low`, `med`, `high`, `xhigh`, `max`). El effort es el que llevó su última petición: aparece unos segundos después de arrancar, y queda vacío si el modelo no lo usa.
- **Árbol** muestra los runners como ramas del orquestador, con el último archivo que cada uno leyó o escribió. `▸` despliega ahí los archivos de un runner.

### 🖱️ El panel de un runner

- Haz clic en un runner para abrirlo: al lado de la conversación en una terminal ancha, encima de la lista en una angosta.
- Muestra sus pasos, su quemado de tokens reciente y sus archivos leídos, editados, nuevos y borrados, con las líneas agregadas y quitadas.
- Haz clic en un archivo cambiado para ver sus líneas, las agregadas en verde y las quitadas en rojo, al día mientras el runner trabaja.
- Los cambios salen de git, así que incluyen los hechos con comandos; los leídos, solo los abiertos con la herramienta `Read`.

### 🌿 Tu código

- Cada runner trabaja en su propio worktree de git, a partir de tu **último commit**: los cambios sin commit no se incluyen.
- El mod no hace commit ni une nada a tu rama. Si un runner deja cambios, su worktree se conserva y `status` muestra la ruta; si no, se elimina.
- ⚠️ Si dos runners cambian el mismo archivo, el panel y `status` lo avisan antes de que unas su trabajo.
- Los worktrees se crean en `.claude/worktrees/`. Agrega esa ruta a tu `.gitignore`.

### 💰 Costos y límites

- **Costos** muestra el costo de sesión, el **quemado de tokens** de los últimos 5 minutos y cuándo se reinicia cada límite.
- El panel principal avisa si el ritmo actual agota un límite antes de que se reinicie.
- Son estimados de Claude Code, no tu factura; los límites solo aparecen si Claude Code los informa.
- Los runners consumen tokens de tu cuenta. Dividir la tarea usa una llamada adicional a Sonnet, o dos si la primera división deja trabajo fuera.

### 🛑 Freno de comandos

- Claude Code te pregunta antes, y dice qué runner es, cuando un runner quiere ejecutar un comando de consola que borra archivos de forma definitiva, descarta trabajo de git, publica, corre como administrador o actúa sobre el sistema, aunque hayas permitido `Bash`.
- Las carpetas que se regeneran al compilar, como `node_modules` o `dist`, no preguntan.
- Detecta lo que un agente escribe a la vista; **no es una barrera de seguridad**, y un comando disfrazado o un archivo de script puede pasar.
- Los runners heredan los permisos de tu sesión.

## ⚙️ Opciones

| Opción | Por defecto | Qué hace |
| --- | --- | --- |
| `maxRunners` | `10` | Cuántos runners pueden trabajar a la vez (de 1 a 32) |
| `brake` | activado | Pregunta antes de los comandos peligrosos de un runner |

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
