# orchestrator-runners

Mod para Claude Code que lanzará varios subagentes ("runners") en paralelo desde la consola y mostrará en vivo su modelo, tokens, tiempo y costo estimado.

> **En desarrollo.** Todavía no hay una versión instalable.

## Desarrollo

```sh
claude --plugin-dir .        # prueba el mod en una sesión
claude plugin validate . --strict
claude plugin test .
```

## Contribuir

`main` está protegida: todos los cambios entran por pull request.

## Licencia

[MIT](LICENSE)

---

A Claude Code mod that will launch several subagents ("runners") in parallel from the console and show their model, tokens, time and estimated cost live. **Work in progress:** there is no installable version yet. `main` is protected, so every change goes through a pull request.
