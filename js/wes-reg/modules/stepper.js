/**
 * Multi-step form controller.
 * Steps are elements with [data-step]; the progress bar items have [data-step-indicator].
 * validate(index) must return true to allow moving forward.
 */
export function createStepper(form, { validate = () => true, onChange } = {}) {
  const steps = Array.from(form.querySelectorAll('[data-step]'));
  const indicators = Array.from(document.querySelectorAll('[data-step-indicator]'));
  let index = 0;

  function render() {
    steps.forEach((s, i) => { s.hidden = i !== index; });
    indicators.forEach((el, i) => {
      el.classList.toggle('is-active', i === index);
      el.classList.toggle('is-done', i < index);
      if (i === index) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current');
    });
    const heading = steps[index].querySelector('h2, legend');
    if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }); }
    form.closest('main')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    onChange?.(index);
  }

  async function next() {
    if (!(await validate(index))) return false;
    if (index < steps.length - 1) { index++; render(); }
    return true;
  }
  function back() { if (index > 0) { index--; render(); } }
  function goTo(i) { index = Math.max(0, Math.min(steps.length - 1, i)); render(); }
  /** Index of the step that contains a field, or -1. */
  function stepOf(fieldName) {
    return steps.findIndex((s) => s.querySelector(`[name="${fieldName}"], [data-field="${fieldName}"]`));
  }

  form.addEventListener('click', (e) => {
    if (e.target.closest('[data-next]')) { e.preventDefault(); next(); }
    if (e.target.closest('[data-back]')) { e.preventDefault(); back(); }
  });

  steps.forEach((s, i) => { s.hidden = i !== 0; });
  indicators[0]?.classList.add('is-active');
  return { next, back, goTo, stepOf, get index() { return index; }, get count() { return steps.length; } };
}
