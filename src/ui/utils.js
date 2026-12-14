export function messageOf(problem) {
  if (problem !== null && typeof problem === 'object' && typeof problem.message === 'string' && problem.message !== '') return problem.message
  return String(problem)
}

export function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`request timed out after ${ms}ms`)), ms)
    promise.then(
      (value) => { clearTimeout(timer); resolve(value) },
      (problem) => { clearTimeout(timer); reject(problem) },
    )
  })
}

export function sameList(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index])
}
