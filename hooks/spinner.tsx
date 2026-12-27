import type { ClientModule } from 'claude-code'

const FRAMES = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'
const EVERY = 120

/**
 * The mark of a runner at work, moved on by the surface's own frame clock, so the
 * panel is not drawn again for it. Its timer ends when the runner's row goes.
 */
const Spinner: ClientModule<{ color: string }, number> = ({ color }, surface) => {
  const { Text } = surface.elements
  if (surface.state === undefined) {
    surface.every(EVERY, () => {
      // Still while nobody looks, or when less motion is asked for.
      if (surface.isMotionReduced || !surface.isWindowFocused) return
      surface.setState(((surface.state ?? 0) + 1) % FRAMES.length)
    })
    surface.setState(0)
  }
  return <Text color={color}>{surface.isMotionReduced ? '●' : FRAMES[surface.state ?? 0]}</Text>
}

export default Spinner
