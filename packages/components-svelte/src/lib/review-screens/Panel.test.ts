import { fireEvent, render } from '@testing-library/svelte';
import { expect, test } from 'vitest';
import PanelFixture from './PanelFixture.svelte';

const names = (root: Element) => [...root.querySelectorAll('.panes [role=tab]')].map(tab => tab.textContent?.trim());
const selected = (root: Element) => root.querySelector('.panes [aria-selected=true]')?.textContent?.trim();

test('comments alone show no tab bar', () => {
  const { container } = render(PanelFixture);
  expect(container.querySelector('.panes')).toBeNull();
  expect(container.querySelector('.comments')?.hasAttribute('role')).toBe(false);
  expect(container.textContent).toContain('No open threads.');
});

test('only the contents that the host gives have a tab', () => {
  const { container } = render(PanelFixture, { props: { references: true } });
  expect(names(container)).toEqual(['References', 'Comments']);
  expect(selected(container)).toBe('Comments');
});

test('arrows, Home and End move between tabs and every panel stays in the page', async () => {
  const { container } = render(PanelFixture, { props: { questions: true, references: true } });
  expect(names(container)).toEqual(['Questions', 'References', 'Comments']);
  await new Promise(resolve => setTimeout(resolve)); // the panel's own opening focus
  const press = (key: string) => fireEvent.keyDown(container.querySelector('.panes [aria-selected=true]')!, { key });
  for (const [key, name] of [['ArrowRight', 'Questions'], ['ArrowLeft', 'Comments'], ['Home', 'Questions'],
    ['ArrowRight', 'References'], ['End', 'Comments']]) {
    await press(key);
    expect(selected(container)).toBe(name);
    expect(document.activeElement?.textContent?.trim()).toBe(name);
    expect(container.textContent).toContain('Question content');
    expect(container.textContent).toContain('Reference content');
    expect(container.querySelector('.comments')?.hasAttribute('hidden')).toBe(name !== 'Comments');
  }
});

test('opening a thread returns to the comments', async () => {
  const { container, rerender } = render(PanelFixture, { props: { questions: true } });
  await fireEvent.click(container.querySelector('.panes [role=tab]')!);
  expect(selected(container)).toBe('Questions');
  await rerender({ questions: true, activeThreadId: 'thread-1' });
  expect(selected(container)).toBe('Comments');
});
