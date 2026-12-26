import { mount } from '@vue/test-utils';
import { h, nextTick, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import Button from './Button.vue';

it('warns when a slot update produces a long label and preserves the whole text', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const label = ref('Save');
  const view = mount(Button, { slots: { default: () => h('span', label.value) } });
  try {
    await nextTick();
    expect(warn).not.toHaveBeenCalled();
    label.value = 'Save all pending changes';
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining(label.value)));
    expect(view.get('button').text()).toBe(label.value);
  } finally {
    view.unmount();
    warn.mockRestore();
  }
});

it('should render and warn in development without a process global', async () => {
  const label = 'Save all pending changes';
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  let view: ReturnType<typeof mount> | undefined;
  try {
    vi.stubGlobal('process', undefined);
    try {
      view = mount(Button, { slots: { default: label } });
    } finally {
      vi.unstubAllGlobals();
    }
    await nextTick();
    expect(view.get('button').text()).toBe(label);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(label));
  } finally {
    view?.unmount();
    warn.mockRestore();
  }
});
