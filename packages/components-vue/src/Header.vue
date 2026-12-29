<script setup lang="ts">
import { scalarContent } from './slotContent.js';
import { computed, onMounted, onUpdated, onUnmounted, onActivated, onDeactivated, ref, useSlots, useAttrs } from 'vue';
import { classNames } from './classNames.js';
import { bindHeader, type HostMode } from './header-host.js';
export type HeaderNavItem = {
  /** @slot nav-label */
  label?: string | number; href: string };
export type HeaderAccount = {
  name?: string;
  email?: string;
  avatarUrl?: string;
};
export type HeaderProps = {
  brand?: string | number;
  title?: string | number;
  navigation?: HeaderNavItem[];
  navItems?: HeaderNavItem[];
  account?: HeaderAccount;
  sticky?: boolean;
  hostMode?: HostMode;
  class?: string;
};
import { deriveInitials } from './header-initials.js';
defineOptions({ name: 'Header', inheritAttrs: false });
const props = withDefaults(defineProps<HeaderProps>(), {
  brand: undefined,
  title: undefined,
  navigation: undefined,
  navItems: undefined,
  account: undefined,
  sticky: false,
  hostMode: 'auto',
  class: undefined,
});
const slots = useSlots();
defineSlots<{
  brand?: () => unknown;
  title?: () => unknown;
  actions?: () => unknown;
  default?: () => unknown;
  'nav-label'?: (scope: { item: HeaderNavItem }) => unknown;
}>();
const attrs = useAttrs();
const links = computed(() => props.navigation ?? props.navItems ?? []);
const element = ref<HTMLElement>();
let binding: ReturnType<typeof bindHeader>;
function updateHost() {
  binding?.update(props.hostMode, links.value.length > 0 || !!slots.actions || !!slots.default || !!props.account);
}
function activate() {
  if (element.value) binding ??= bindHeader(element.value);
  updateHost();
}
function deactivate() {
  binding?.destroy();
  binding = undefined;
}
onMounted(activate);
onActivated(activate);
onUpdated(updateHost);
onDeactivated(deactivate);
// Vue can use the adjacent page button as an anchor during vnode replacement.
onUnmounted(deactivate);
</script>

<template>
  <header
      ref="element"
      v-bind="{ ...(attrs), class: (
        classNames(
          'st-header',
          props.sticky && 'st-header--sticky',
          props.hostMode === 'preserve' && 'st-header--preserve',
          props.class,
        )
      ) }"

    >
      <div :class="'st-header__leading'">
        <template v-if="props.brand"
          ><a :class="'st-header__logo'" :href="'/'"
            ><slot v-if="$slots['brand']" name="brand" /><template v-else>{{ scalarContent(props.brand) }}</template></a
          ></template
        ><template v-else
          ><template v-if="slots.brand"
            ><a :class="'st-header__logo'" :href="'/'"
              ><slot name="brand" /></a></template
          ><template v-else></template
        ></template>
        <template v-if="$slots.title || props.title"
          ><span :class="'st-header__title'"
            ><slot v-if="$slots['title']" name="title" /><template v-else>{{ scalarContent(props.title) }}</template></span
          ></template
        ><template v-else></template>
      </div>
      <nav :class="'st-header__navigation'">
        <template v-for="link in links" :key="link.href"
          ><a :href="link.href"
            ><slot
              v-if="$slots['nav-label']"
              name="nav-label"
              :item="link"
            /><template v-else>{{ scalarContent(link.label) }}</template></a
          ></template
        >
      </nav>
      <div v-if="$slots.actions" class="st-header__actions"><slot name="actions" /></div>
      <template v-if="props.account"
        ><div :class="'st-header__account'">
          <span :class="'st-header__avatar st-header__avatar--initials'">{{
            deriveInitials(props.account.name)
          }}</span>
          <span :class="'st-header__account-name'">{{
            props.account.name
          }}</span>
          <template v-if="props.account.email"
            ><span :class="'st-header__account-email'">{{
              props.account.email
            }}</span></template
          ><template v-else></template></div></template
      ><template v-else></template>
      <div v-if="$slots.default" class="st-header__content"><slot /></div>
    </header
  >
</template>
