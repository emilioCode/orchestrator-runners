import type { Language, RunnerStatus } from '../types'

const en = {
  decimal: '.',
  description: 'Run N subagents in parallel, each in its own worktree',
  help: [
    '/runners <N> <task>   split the task and launch N runners',
    '/runners status       show every runner',
    '/runners panel        open the live panel',
    '/runners stop [id]    stop one runner, or all of them',
    '/runners lang <en|es> change the language',
  ].join('\n'),
  status: {
    starting: '… starting',
    running: '● running',
    done: '✓ done',
    failed: '✗ failed',
    stopped: '■ stopped',
  } as Record<RunnerStatus, string>,
  usage: {
    count: 'Start with how many runners you want.',
    zero: 'Use at least 1 runner.',
    task: 'Say what the runners should do.',
    id: 'That is not a runner number.',
    language: 'The languages are en and es.',
  },
  counts: (active: number, ended: number) => `${active} active · ${ended} ended`,
  none: 'No runners yet. Try /runners 3 <task>.',
  stop: 'Stop',
  stopAll: 'Stop all',
  hide: 'Hide',
  burn: 'Token burn',
  perMinute: (tokens: string) => `${tokens}/min`,
  chartEnds: ['last 5 min', 'now'] as [string, string],
  costParts: (runners: string, rest: string) => `Runners ${runners} · Conversation ${rest}`,
  session: (usd: string) => `Session ${usd}`,
  perHour: (usd: string) => `runners ${usd}/h`,
  shortLimits: { five_hour: '5 h', seven_day: '7 d', spend_limit: 'spend' } as Record<string, string>,
  limits: { five_hour: '5-hour limit', seven_day: '7-day limit', spend_limit: 'Spend limit' } as Record<string, string>,
  limit: (name: string, percent: number, resets?: string) =>
    `${name}: ${percent}%${resets === undefined ? '' : ` (resets in ${resets})`}`,
  noLimits: 'Claude Code has reported no limits in this session.',
  runsOut: (limit: string, time: string) => `At this pace the ${limit} runs out in about ${time}`,
  language: 'Runners now speak English.',
  panelOpened: 'Runners panel opened.',
  panelMissing: 'This app cannot show the panel. Use /runners status.',
  noBackground: 'This session cannot run subagents in the background.',
  tooMany: (limit: number, active: number) =>
    `The limit is ${limit} runners at once and ${active} are active.`,
  noGit: 'Runners need a git repository: each one works in its own worktree.',
  splitFailed: (reason: string) => `Could not split the task (${reason}).`,
  splitUnusable: 'Could not split the task: the reply was not usable.',
  notStarted: 'The subagent did not start.',
  fewerParts: (count: number) => `The task divided into fewer parts, so ${count} runners started.`,
  uncommitted:
    "Your uncommitted changes are not in the runners' copies: they start from the last commit.",
  noRunner: (id: number) => `There is no runner ${id}.`,
  noneRunning: 'No runner is running.',
  notRunning: (id: number) => `Runner ${id} is not running.`,
  stopFailed: (id: number, reason: string) => `Runner ${id} could not be stopped: ${reason}`,
  stopped: (id: number, path?: string) =>
    `Runner ${id} stopped.${path === undefined ? '' : ` Its changes are in ${path}`}`,
}

export type Text = typeof en

const es: Text = {
  decimal: ',',
  description: 'Lanza N subagentes en paralelo, cada uno en su propio worktree',
  help: [
    '/runners <N> <tarea>  divide la tarea y lanza N runners',
    '/runners status       muestra todos los runners',
    '/runners panel        abre el panel en vivo',
    '/runners stop [id]    detiene un runner, o todos',
    '/runners lang <en|es> cambia el idioma',
  ].join('\n'),
  status: {
    starting: '… iniciando',
    running: '● trabajando',
    done: '✓ listo',
    failed: '✗ falló',
    stopped: '■ detenido',
  },
  usage: {
    count: 'Empieza con cuántos runners quieres.',
    zero: 'Usa al menos 1 runner.',
    task: 'Indica qué deben hacer los runners.',
    id: 'Ese no es un número de runner.',
    language: 'Los idiomas son en y es.',
  },
  counts: (active, ended) =>
    `${active} ${active === 1 ? 'activo' : 'activos'} · ${ended} ${ended === 1 ? 'terminado' : 'terminados'}`,
  none: 'Todavía no hay runners. Prueba /runners 3 <tarea>.',
  stop: 'Detener',
  stopAll: 'Detener todos',
  hide: 'Ocultar',
  burn: 'Quemado de tokens',
  perMinute: tokens => `${tokens}/min`,
  chartEnds: ['últimos 5 min', 'ahora'],
  costParts: (runners, rest) => `Runners ${runners} · Conversación ${rest}`,
  session: usd => `Sesión ${usd}`,
  perHour: usd => `runners ${usd}/h`,
  shortLimits: { five_hour: '5 h', seven_day: '7 d', spend_limit: 'gasto' },
  limits: { five_hour: 'límite de 5 horas', seven_day: 'límite de 7 días', spend_limit: 'límite de gasto' },
  limit: (name, percent, resets) =>
    `${name}: ${percent}%${resets === undefined ? '' : ` (reinicia en ${resets})`}`,
  noLimits: 'Claude Code no ha informado límites en esta sesión.',
  runsOut: (limit, time) => `A este ritmo, el ${limit} se agota en unos ${time}`,
  language: 'Los runners ahora hablan español.',
  panelOpened: 'Panel de runners abierto.',
  panelMissing: 'Esta app no puede mostrar el panel. Usa /runners status.',
  noBackground: 'Esta sesión no puede ejecutar subagentes en segundo plano.',
  tooMany: (limit, active) => `El límite es de ${limit} runners a la vez y hay ${active} en curso.`,
  noGit: 'Los runners necesitan un repositorio git: cada uno trabaja en su propio worktree.',
  splitFailed: reason => `No se pudo dividir la tarea (${reason}).`,
  splitUnusable: 'No se pudo dividir la tarea: la respuesta no sirvió.',
  notStarted: 'El subagente no arrancó.',
  fewerParts: count =>
    `La tarea se dividió en menos partes: runners lanzados, ${count}.`,
  uncommitted:
    'Tus cambios sin commit no están en las copias de los runners: parten del último commit.',
  noRunner: id => `No existe el runner ${id}.`,
  noneRunning: 'No hay runners trabajando.',
  notRunning: id => `El runner ${id} no está trabajando.`,
  stopFailed: (id, reason) => `No se pudo detener el runner ${id}: ${reason}`,
  stopped: (id, path) =>
    `Runner ${id} detenido.${path === undefined ? '' : ` Sus cambios están en ${path}`}`,
}

export const textFor = (language: Language): Text => (language === 'es' ? es : en)
