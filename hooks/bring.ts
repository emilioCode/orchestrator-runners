/** The files `git apply` named when it refused, each once. */
export const refusedFiles = (stderr: string): string[] => {
  const found = stderr.split('\n').flatMap(line => {
    const failed = /^error: patch failed: (.+):\d+$/.exec(line)
    const other =
      /^error: (.+): (?:already exists in (?:working directory|index)|No such file or directory|does not (?:exist in index|match index)|patch does not apply|wrong type)$/.exec(line)
    const path = failed?.[1] ?? other?.[1]
    return path === undefined ? [] : [path]
  })
  return [...new Set(found)]
}
