// Paired experiments should include all attempts, even ones that never pass.
export function compareCost(before, after, passedBefore, passedAfter) {
  if (
    ![before, after, passedBefore, passedAfter].every((n) => Number.isFinite(n) && n >= 0) ||
    !passedBefore ||
    !passedAfter ||
    !Number.isInteger(passedBefore) ||
    !Number.isInteger(passedAfter)
  )
    return null;
  const base = before / passedBefore;
  const candidate = after / passedAfter;
  return { base, candidate, difference: base - candidate };
}

export function setupCalculator(form) {
  if (!form) return;
  const update = () => {
    const values = [...form.querySelectorAll('input')].map((el) => el.valueAsNumber);
    const result = compareCost(...values);
    const display = form.querySelector('output');
    if (!result) {
      display.textContent = 'Enter costs and at least one verified task per run.';
      return;
    }
    const usd = (n) => '$' + n.toFixed(4);
    const { base, candidate, difference } = result;
    display.textContent =
      usd(base) +
      ' → ' +
      usd(candidate) +
      ' per verified task. ' +
      (difference === 0 ? 'Same cost.' : usd(Math.abs(difference)) + (difference > 0 ? ' less.' : ' more.'));
  };
  form.addEventListener('input', update);
  update();
}
