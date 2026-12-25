# orchestrator-runners

Mod para Claude Code que lanzará varios subagentes ("runners") en paralelo desde la consola y mostrará en vivo su modelo, tokens, tiempo y costo estimado.

> **En desarrollo.** Todavía no hay una versión instalable.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `/runners 3 <tarea>` | Divide la tarea en hasta 3 partes y lanza un runner por parte |
| `/runners status` | Muestra estado, modelo, tokens, tiempo y costo estimado |
| `/runners panel` | Abre el panel en vivo |
| `/runners stop [id]` | Detiene un runner, o todos |

- Mientras hay runners, una banda sobre el prompt resume activos, tokens, tiempo y costo. El panel muestra cada runner y permite detenerlo; se abre solo cuando cabe al lado de la conversación.
- El panel lista cinco runners por página, con los botones **Anterior** y **Siguiente** (teclas `p` y `n` con el panel enfocado). Primero salen los fallos del último lanzamiento, luego los que trabajan y después los terminados. Azul es trabajando, verde es listo y rojo es un fallo; la línea de barras es el ritmo reciente de cada runner.
- Haz clic en un runner para ver su árbol de archivos: leídos, editados, nuevos y borrados, con las líneas agregadas y quitadas. `b` vuelve a la lista. Los cambios salen de git, así que incluyen los hechos con comandos; los leídos, solo los abiertos con la herramienta `Read`.
- Si dos runners cambian el mismo archivo, el panel y `status` lo avisan antes de que unas su trabajo.
- Cada runner trabaja en su propio worktree de git, a partir de tu **último commit**: los cambios sin commit no se incluyen.
- El mod no hace commit ni une nada a tu rama. Si un runner deja cambios, su worktree se conserva y `status` muestra la ruta; si no, se elimina.
- Los worktrees se crean en `.claude/worktrees/`. Agrega esa ruta a tu `.gitignore`.
- El panel también muestra el **quemado de tokens** de los últimos 5 minutos, por minuto y por modelo, y los **costos y límites**: el de sesión (5 horas) y el semanal, con un aviso si el ritmo actual agota un límite antes de que se reinicie. Son estimados de Claude Code, no tu factura; los límites solo aparecen si Claude Code los informa.
- Los textos salen en inglés por defecto. Cambia a español con el interruptor `EN | ES` del panel o con `/runners lang es`; la elección se recuerda.
- El máximo es de 10 runners a la vez. Se cambia con la opción `maxRunners` (de 1 a 32).
- Los runners heredan los permisos de tu sesión y consumen tokens de tu cuenta. Dividir la tarea usa una llamada adicional a Sonnet.

## Desarrollo

```sh
claude --plugin-dir .        # prueba el mod en una sesión
claude plugin validate . --strict
claude plugin test .
```

## Contribuir

`main` está protegida: todos los cambios entran por pull request. Los commits siguen [Conventional Commits](https://www.conventionalcommits.org), en inglés.

## Licencia

[MIT](LICENSE)

---

A Claude Code mod that will launch several subagents ("runners") in parallel from the console and show their model, tokens, time and estimated cost live. **Work in progress:** there is no installable version yet. `main` is protected, so every change goes through a pull request.
