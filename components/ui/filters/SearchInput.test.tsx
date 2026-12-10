import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SearchInput from '@/components/ui/filters/SearchInput';

const replace = jest.fn();
let search = '';
let pathname = '/pipelines';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(search),
}));

beforeEach(() => {
  replace.mockClear();
  search = '';
  pathname = '/pipelines';
});

describe('SearchInput', () => {
  it('renders the supplied placeholder without navigating on mount', () => {
    render(<SearchInput placeholder="Search pipelines..." />);

    expect(screen.getByPlaceholderText('Search pipelines...')).toHaveValue('');
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows the entered text and writes the query without scrolling', async () => {
    const user = userEvent.setup();
    render(<SearchInput placeholder="Search pipelines..." />);

    await user.type(screen.getByRole('textbox'), 'deploy');

    expect(screen.getByRole('textbox')).toHaveValue('deploy');
    expect(replace).toHaveBeenLastCalledWith('/pipelines?q=deploy', { scroll: false });
  });

  it('uses the current page path', async () => {
    pathname = '/webhooks/events';
    const user = userEvent.setup();
    render(<SearchInput placeholder="Search events..." />);

    await user.type(screen.getByRole('textbox'), 'main');

    expect(replace).toHaveBeenLastCalledWith('/webhooks/events?q=main', { scroll: false });
  });

  it('preserves other filters and modal params while resetting pagination', async () => {
    search = 'status=failed&updated=7days&page=9&id=pipeline-1&mode=view';
    const user = userEvent.setup();
    render(<SearchInput placeholder="Search pipelines..." />);

    await user.type(screen.getByRole('textbox'), 'api');

    expect(replace).toHaveBeenLastCalledWith(
      '/pipelines?status=failed&updated=7days&id=pipeline-1&mode=view&q=api',
      { scroll: false },
    );
  });

  it('encodes search text so special characters cannot introduce extra params', async () => {
    const user = userEvent.setup();
    render(<SearchInput placeholder="Search pipelines..." />);

    await user.type(screen.getByRole('textbox'), 'api & repo/main+#1');

    expect(replace).toHaveBeenLastCalledWith(
      '/pipelines?q=api+%26+repo%2Fmain%2B%231', { scroll: false },
    );
  });

  it('replaces an existing query instead of appending another q param', async () => {
    search = 'q=old&status=failed&page=3';
    const user = userEvent.setup();
    render(<SearchInput placeholder="Search pipelines..." />);

    await user.clear(screen.getByRole('textbox'));
    await user.type(screen.getByRole('textbox'), 'new');

    expect(replace).toHaveBeenLastCalledWith('/pipelines?q=new&status=failed', { scroll: false });
  });

  it('removes the query when cleared while preserving other filters', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SearchInput placeholder="Search pipelines..." />);
    await user.type(screen.getByRole('textbox'), 'deploy');
    // Reflect the completed navigation back through useSearchParams.
    search = 'status=failed&q=deploy&page=4';
    rerender(<SearchInput placeholder="Search pipelines..." />);

    await user.clear(screen.getByRole('textbox'));

    expect(screen.getByRole('textbox')).toHaveValue('');
    expect(replace).toHaveBeenLastCalledWith('/pipelines?status=failed', { scroll: false });
  });

  it('returns to the bare pathname when clearing the only filter', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SearchInput placeholder="Search pipelines..." />);
    await user.type(screen.getByRole('textbox'), 'deploy');
    search = 'q=deploy&page=4';
    rerender(<SearchInput placeholder="Search pipelines..." />);

    await user.clear(screen.getByRole('textbox'));

    expect(replace).toHaveBeenLastCalledWith('/pipelines', { scroll: false });
  });

  it('preserves the text when its URL update finishes', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SearchInput placeholder="Search pipelines..." />);
    await user.type(screen.getByRole('textbox'), 'deploy');
    replace.mockClear();
    search = 'q=deploy';

    rerender(<SearchInput placeholder="Search pipelines..." />);

    expect(screen.getByRole('textbox')).toHaveValue('deploy');
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows the URL query when opened from a saved link', () => {
    search = 'q=deploy';
    render(<SearchInput placeholder="Search pipelines..." />);

    expect(screen.getByRole('textbox')).toHaveValue('deploy');
    expect(replace).not.toHaveBeenCalled();
  });

  it('follows a different query after URL navigation', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SearchInput placeholder="Search pipelines..." />);
    await user.type(screen.getByRole('textbox'), 'deploy');
    replace.mockClear();
    search = 'q=release';

    rerender(<SearchInput placeholder="Search pipelines..." />);

    expect(screen.getByRole('textbox')).toHaveValue('release');
    expect(replace).not.toHaveBeenCalled();
  });

  it('clears the visible text when URL navigation removes q', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SearchInput placeholder="Search pipelines..." />);
    await user.type(screen.getByRole('textbox'), 'deploy');
    search = 'q=deploy';
    rerender(<SearchInput placeholder="Search pipelines..." />);
    replace.mockClear();
    search = '';

    rerender(<SearchInput placeholder="Search pipelines..." />);

    expect(screen.getByRole('textbox')).toHaveValue('');
    expect(replace).not.toHaveBeenCalled();
  });

  it.each([
    ['q=first&q=second', 'first'],
    ['q=&q=second', ''],
    ['q=secret+created%26updated', 'secret created&updated'],
  ])('reads the first decoded query from %s', (params, expected) => {
    search = params;
    render(<SearchInput placeholder="Search pipelines..." />);

    expect(screen.getByRole('textbox')).toHaveValue(expected);
    expect(replace).not.toHaveBeenCalled();
  });

  it('collapses duplicate q params when editing a saved search', async () => {
    search = 'q=api&page=2&q=ignored&status=failed';
    const user = userEvent.setup();
    render(<SearchInput placeholder="Search pipelines..." />);

    await user.type(screen.getByRole('textbox'), '2');

    expect(screen.getByRole('textbox')).toHaveValue('api2');
    expect(replace).toHaveBeenLastCalledWith('/pipelines?q=api2&status=failed', { scroll: false });
  });

  it('removes all duplicate q params when clearing a saved search', async () => {
    search = 'q=api&page=2&q=ignored&status=failed';
    const user = userEvent.setup();
    render(<SearchInput placeholder="Search pipelines..." />);

    await user.clear(screen.getByRole('textbox'));

    expect(screen.getByRole('textbox')).toHaveValue('');
    expect(replace).toHaveBeenLastCalledWith('/pipelines?status=failed', { scroll: false });
  });

  it('keeps a local draft when unrelated URL params change', async () => {
    search = 'q=api';
    const user = userEvent.setup();
    const { rerender } = render(<SearchInput placeholder="Search pipelines..." />);
    await user.type(screen.getByRole('textbox'), '2');
    replace.mockClear();
    search = 'q=api&status=failed';

    rerender(<SearchInput placeholder="Search pipelines..." />);

    expect(screen.getByRole('textbox')).toHaveValue('api2');
    expect(replace).not.toHaveBeenCalled();
  });
});
