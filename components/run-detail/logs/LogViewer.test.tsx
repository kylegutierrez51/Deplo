import { render, screen } from '@testing-library/react';
import LogViewer from './LogViewer';
import type { JobLog, LogStatus } from '@/lib/data/run-detail';

/*
 * One property carries this file: the ion-icon's `class` attribute must not change when the
 * status does.
 *
 * ion-icon is a Stencil custom element. Its runtime adds `md` and `hydrated` to the host's
 * own class list when the element upgrades, and an un-hydrated host does not render. React
 * owns `class` through className, and rewrites the whole attribute whenever that string
 * changes value — taking those two runtime classes with it. The element stays in the DOM,
 * stops rendering, and never recovers, because a custom element upgrades exactly once.
 *
 * The symptom is nasty precisely because the first paint is fine: React writes className at
 * mount, the runtime appends its classes afterwards, and only the *second* render destroys
 * them. So the icon works until the reader switches stage, then is gone for the rest of the
 * page's life — including on the stage that had just rendered it.
 *
 * jsdom does not run Stencil, so no test here can observe `hydrated` directly. What it can
 * do is pin the cause: className stays constant and the status travels on a data attribute.
 */

const log = (status: LogStatus): JobLog => ({
  stageId: 'build',
  jobName: 'unit-tests-2',
  command: 'npm test',
  attempt: 1,
  status,
  duration: '12s',
  lines: [{ lineNumber: 1, content: 'output' }],
});

const icon = (container: HTMLElement) => container.querySelector('ion-icon')!;

describe('the status icon', () => {
  it.each<[LogStatus, string]>([
    ['succeeded', 'checkmark-circle-outline'],
    ['failed', 'close-circle-outline'],
    ['running', 'sync-outline'],
    ['cancelled', 'ban-outline'],
  ])('renders the %s glyph', (status, name) => {
    const { container } = render(<LogViewer log={log(status)} />);

    expect(icon(container)).toHaveAttribute('name', name);
  });

  it.each<LogStatus>(['succeeded', 'failed', 'running', 'cancelled'])(
    'reports %s on a data attribute rather than in the class', (status) => {
      const { container } = render(<LogViewer log={log(status)} />);

      expect(icon(container)).toHaveAttribute('data-status', status);
      expect(icon(container).getAttribute('class')).not.toContain(status);
    });

  /*
   * The regression test proper. Re-rendering with a different status must leave `class`
   * byte-identical — anything else means React is rewriting the attribute, which is what
   * strips the classes the Ionicons runtime put there.
   */
  it('keeps the class attribute untouched when the status changes', () => {
    const { container, rerender } = render(<LogViewer log={log('running')} />);
    const before = icon(container).getAttribute('class');

    rerender(<LogViewer log={log('cancelled')} />);

    expect(icon(container).getAttribute('class')).toBe(before);
    expect(icon(container)).toHaveAttribute('data-status', 'cancelled');
  });

  /*
   * And the same element throughout: a `key` on the icon would also dodge the bug, by
   * throwing the host away and letting a fresh one upgrade. That works, but it re-fetches
   * the glyph on every switch and quietly stops working if someone removes the key. This
   * pins the constant-className fix instead, so a later `key` cannot mask its removal.
   */
  it('reuses the same element rather than remounting it', () => {
    const { container, rerender } = render(<LogViewer log={log('running')} />);
    const before = icon(container);

    rerender(<LogViewer log={log('succeeded')} />);

    expect(icon(container)).toBe(before);
  });
});

describe('the footer', () => {
  // A plain span, so its className is free to carry the status — React rewriting class on
  // an ordinary element costs nothing.
  it.each<[LogStatus, string]>([
    ['succeeded', 'Process exited with code 0'],
    ['failed', 'Process exited with code 1'],
    ['running', 'Running...'],
    ['cancelled', 'Process cancelled.'],
  ])('reports %s', (status, text) => {
    render(<LogViewer log={log(status)} />);

    expect(screen.getByText(text)).toBeInTheDocument();
  });
});

describe('runner formatting', () => {
  function output(...lines: string[]): JobLog {
    return {
      ...log('running'),
      lines: lines.map((content, i) => ({ lineNumber: i + 1, content })),
    };
  }

  it('renders Vitest colors and resets without exposing escape codes', () => {
    const { container } = render(<LogViewer log={output(
      '\x1b[1m\x1b[46m RUN \x1b[49m\x1b[22m \x1b[36mv3.2.4\x1b[39m',
      ' \x1b[32m\u2713\x1b[39m money.test.ts \x1b[2m(4 tests)\x1b[22m',
    )} />);

    expect(container.textContent).not.toContain('\x1b');
    expect(screen.getByText('RUN')).toHaveStyle({ backgroundColor: '#39c5cf', fontWeight: '700' });
    expect(screen.getByText('v3.2.4')).toHaveStyle({ color: '#39c5cf' });
    expect(screen.getByText('\u2713')).toHaveStyle({ color: '#3fb950' });
    expect(screen.getByText('money.test.ts').style.color).toBe('');
    expect(screen.getByText('(4 tests)')).toHaveStyle({ opacity: '0.7' });
  });

  it('carries styles across rows but starts fresh for each snapshot', () => {
    const { rerender } = render(<LogViewer log={output('\x1b[1;31merror', '', 'details\x1b[0m done')} />);
    expect(screen.getByText('details')).toHaveStyle({ color: '#ff7b72', fontWeight: '700' });
    expect(screen.getByText('done').style.cssText).toBe('');
    rerender(<LogViewer log={output('plain')} />);
    expect(screen.getByText('plain').style.cssText).toBe('');
  });

  it('keeps literal text and discards cursor controls, link targets and pending codes', () => {
    const { container } = render(<LogViewer log={output(
      '\x1b[?25l\x1b]8;;https://example.org\x07<img>\x1b]8;;\x07\x1b[3',
    )} />);
    expect(screen.getByText('<img>')).toBeInTheDocument();
    expect(container.querySelector('img, a')).toBeNull();
    expect(container.textContent).not.toMatch(/example.org|\[3|\?25/);
  });
});
